// What locks are made of: interrupts that have to wait, a core that sleeps in the meantime, and two cores that want the same lock
#include <hardware/irq.h>
#include <hardware/sync.h>
#include <hardware/timer.h>
#include <hardware/structs/systick.h>
volatile int heard = 0, count = 0;
volatile uint32_t call = 0, turns = 0;   // for the second core: when it sends its event, and how often it takes the lock
volatile bool ready = false;
int bell;

void ring() { heard++; hw_clear_bits(&timer_hw->intr, 1u << bell); }

#if PICO_RP2350
// The lock of the Pico SDK, with one difference: a border between two pages of 4 KB is behind its first instruction
extern "C" void take(volatile uint8_t *lock);
asm(R"(
  .syntax unified
  .section .text.take, "ax", %progbits
  .p2align 12
  .space 4092
  .global take
  .type take, %function
  .thumb_func
take:
  ldaexb r1, [r0]
  movs r2, #1
  cmp r1, #0
  bne take
  strexb r1, r2, [r0]
  cmp r1, #0
  bne take
  dmb
  bx lr
  .previous
)");
volatile uint8_t lock = 0;
void give() { __dmb(); lock = 0; }
#else
spin_lock_t *lock;   // the RP2040 has locks of its own for this
void take(spin_lock_t *l) { spin_lock_unsafe_blocking(l); }
void give() { spin_unlock_unsafe(lock); }
#endif
#if PICO_RP2350
#define LOCK &lock
#else
#define LOCK lock
#endif
/** Counts with the lock. Inside and outside of it is some work, each time another amount. When both cores are inside at the same time, the number at the end is too small. */
void add(int n) {
  uint32_t r = 1 + get_core_num();
  while (n--) {
    r = r * 1664525 + 1013904223;
    take(LOCK); int c = count; for (volatile int i = r >> 28; i > 0; i--); count = c + 1; give();
    for (volatile int i = r >> 24 & 15; i > 0; i--);
  }
}

enum { NOTHING, PRIMASK_ON, BASEPRI_ON };
/** Core 0 sleeps. An interrupt comes after `alarm` microseconds, an event of the other core after `event`. Who wakes it, and does the interrupt wait? */
void nap(const char *name, int mask, bool wfi, uint32_t alarm, uint32_t event, bool tick = false) {
  uint32_t save = save_and_disable_interrupts(), csr = systick_hw->csr, rvr = systick_hw->rvr;
  bool others[NUM_IRQS];   // the other interrupts, USB and its timer, are off for this time
  for (uint n = 0; n < NUM_IRQS; n++) { others[n] = n != TIMER_ALARM_IRQ_NUM(timer_hw, bell) && irq_is_enabled(n); if (others[n]) irq_set_enabled(n, false); }
  systick_hw->csr = 0;
  if (tick) { systick_hw->rvr = clock_get_hz(clk_sys) / 1000 - 1; systick_hw->cvr = 0; systick_hw->csr = 5; while (!(systick_hw->csr & 1 << 16)) tight_loop_contents(); }   // its first round is over
  heard = 0;
  uint32_t from = time_us_32(), now;
  if (alarm) timer_hw->alarm[bell] = from + alarm;
  call = (from + event) | 1;
  if (tick) systick_hw->csr = 7;
#if PICO_RP2350
  if (mask == BASEPRI_ON) { uint32_t level = 0x10; asm volatile("msr basepri, %0" :: "r"(level)); }
#endif
  if (mask != PRIMASK_ON) restore_interrupts(0);
  do { if (wfi) __wfi(); else __wfe(); now = time_us_32(); } while (now - from < 300);   // events from before do not count
  int inside = heard;
  systick_hw->csr = 0;
#if PICO_RP2350
  uint32_t none = 0; asm volatile("msr basepri, %0" :: "r"(none));
#endif
  restore_interrupts(save);
  while (call || (alarm && !heard)) tight_loop_contents();
  systick_hw->rvr = rvr; systick_hw->cvr = 0; systick_hw->csr = csr;
  for (uint n = 0; n < NUM_IRQS; n++) if (others[n]) irq_set_enabled(n, true);
  Serial.printf("%s %lu %d %d\n", name, now - from, inside, heard);
}

/** SysTick with one round in 1000 microseconds: how long is its first round, and a round after a new start in the middle of one? */
void rounds() {
  uint32_t save = save_and_disable_interrupts(), csr = systick_hw->csr, rvr = systick_hw->rvr, t[2];
  systick_hw->csr = 0; systick_hw->rvr = clock_get_hz(clk_sys) / 1000 - 1;
  for (int i = 0; i < 2; i++) {
    systick_hw->cvr = 0; uint32_t from = time_us_32(); systick_hw->csr = 5;   // any number that is written makes it 0, and then it starts with the number in rvr
    while (!(systick_hw->csr & 1 << 16)) tight_loop_contents();
    t[i] = time_us_32() - from; busy_wait_us(500);
  }
  systick_hw->csr = 0; systick_hw->rvr = rvr; systick_hw->cvr = 0; systick_hw->csr = csr;
  restore_interrupts(save);
  Serial.printf("rounds %lu %lu\n", t[0], t[1]);
}

void setup() {
  Serial.begin(115200);
  while (!Serial) delay(10);
  bell = hardware_alarm_claim_unused(true);
  hw_set_bits(&timer_hw->inte, 1u << bell);
  irq_set_exclusive_handler(TIMER_ALARM_IRQ_NUM(timer_hw, bell), ring); irq_set_enabled(TIMER_ALARM_IRQ_NUM(timer_hw, bell), true);
#if !PICO_RP2350
  lock = spin_lock_init(spin_lock_claim_unused(true));
#endif
  ready = true;
  Serial.println("ready");
}
void loop() {
  switch (Serial.read()) {
    case 'e': nap("event", PRIMASK_ON, false, 1000, 3000); break;       // WFE: an interrupt that is held back does not end it
    case 'b': nap("level", BASEPRI_ON, false, 1000, 3000); break;       // the same with BASEPRI, which only the RP2350 has
    case 'i': nap("interrupt", PRIMASK_ON, true, 3000, 1000); break;    // WFI: here it does, and an event does not
    case 's': nap("tick", NOTHING, false, 0, 3000, true); break;        // the timer SysTick wakes its core
    case 'f': rounds(); break;
    case 'o': { uint32_t save = save_and_disable_interrupts(), t = time_us_32(); call = (t + 3000) | 1; __sev(); __wfe(); __sev(); __wfe(); t = time_us_32() - t; restore_interrupts(save); while (call) tight_loop_contents(); Serial.printf("own %lu\n", t); break; }   // SEV is for both cores
#if PICO_RP2350
    case 'x': {   // a lock that was taken leaves an event for the own core, and WFE ends at once. The mutexes of the Pico SDK need that
      uint32_t save = save_and_disable_interrupts(), t = time_us_32(); call = (t + 3000) | 1;
      __sev(); __wfe(); take(LOCK); give(); __wfe(); t = time_us_32() - t; restore_interrupts(save); while (call) tight_loop_contents(); Serial.printf("taken %lu\n", t); break; }
#endif
    case 'l': { count = 0; turns = 50000; add(50000); while (turns) tight_loop_contents(); Serial.printf("count %d\n", count); break; }
  }
}
void setup1() { while (!ready) tight_loop_contents(); }
void loop1() {
  if (call) { while ((int32_t)(time_us_32() - call) < 0) tight_loop_contents(); __sev(); call = 0; }
  if (turns) { add(turns); turns = 0; }
}
