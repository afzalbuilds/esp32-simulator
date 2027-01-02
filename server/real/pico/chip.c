// The chip of the Raspberry Pi Pico series as one WebAssembly file: the RP2040 (Pico) and the RP2350 (Pico 2).
// The chip itself is the open source emulator rp2350js (MIT), changed by prepare.mjs. This file adds what a simulator with a
// real clock needs: a fast core, a run loop that jumps over the time in which both cores sleep, the wires to the parts on the
// table, and a boot ROM of our own for the RP2040.
#ifdef __wasm__
#include "libc.h"
#define EXPORT(name) __attribute__((export_name(#name)))
#else
#include <math.h>
#include <stdarg.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define EXPORT(name)
#endif
#define NOINLINE __attribute__((noinline))
#define LIKELY(x) __builtin_expect(!!(x), 1)
#define UNLIKELY(x) __builtin_expect(!!(x), 0)
#define UNALIGNED __attribute__((aligned(1)))

static void chip_pin(int32_t pin, int32_t level, void* which);
static inline void chip_changed(uint32_t at, int32_t length);
static void chip_flash(uint32_t at, uint32_t length);
static void chip_pio(void);
static int32_t chip_uart(int number, int32_t flags);
_Noreturn static void chip_stop(void);
static uint32_t chip_other_read(uint32_t at);
static void chip_other_write(uint32_t at, uint32_t v);
static bool chip_rest(void* core, bool wfi);
static void chip_wake(void* core);
static void chip_event(void* core);
static void chip_reserve(void* core, uint32_t at);
static inline void chip_stored(void* core, uint32_t at);
// The emulator writes warnings for its own makers and gives up at a wrong address. Here the warnings are silent, and giving up is a crash of the program on the chip.
#pragma push_macro("abort")
#undef abort
#define abort() chip_stop()
#undef fprintf
#define fprintf(...) 0
#include "rp2350js-changed.h"
#pragma pop_macro("abort")
#undef fprintf

/** 0: RP2040, 1: RP2350 */
static int kind;
static RP2040* a; static RP2350* b;
static void* cores[2];
static uint8_t *ram, *flash, *rom; static uint32_t ram_size, rom_size;

// What the two cores need between two runs
#include "decode.h"
#include "locks.h"
typedef struct { Entry *last, *folded; uint32_t late; bool odd; } Side;
static Side sides[2];
static Entry nothing = { .op = SLOW };
/** Set when a core has to stop soon: an interrupt, a new alarm, another clock, the other core woke up. */
static int leave;
static int64_t steps_slow;

// ---- time ----
static SimulationClock* clk;
static double cycle_ns; static int32_t clk_sys;
/** The clock and the PIO blocks have done everything up to this cycle. */
static int64_t synced;
static int64_t deadline; // the cores run up to here

#define CHIP RP2040
#define STATE StateMachine__RP2040
#define NAME(x) x##_2040
#define PIOS 2
#define SM_STEP StateMachine__RP2040_step
#define PIO_PINS RPPIO__RP2040_checkChangedPins
#define PIO_IRQS RPPIO__RP2040_applyIrqNext
#include "pio.h"
#undef CHIP
#undef STATE
#undef NAME
#undef PIOS
#undef SM_STEP
#undef PIO_PINS
#undef PIO_IRQS
#define CHIP RP2350
#define STATE StateMachine
#define NAME(x) x##_2350
#define PIOS 3
#define SM_STEP StateMachine_step
#define PIO_PINS RPPIO_checkChangedPins
#define PIO_IRQS RPPIO_applyIrqNext
#include "pio.h"
#undef CHIP

static bool dirty; static void look_around(void);
static inline int pio_active(void) { return kind ? b->pioActiveSmCount : a->pioActiveSmCount; }
static void chip_pio(void) { if (kind) pio_open_2350(b); else pio_open_2040(a); }
/** The cycle at which the next alarm of the chip is due. */
static inline int64_t next_alarm(void) {
  if (!clk->nextAlarm) return synced + (1 << 30);
  double left = (clk->nextAlarm->nanos - clk->nanosCounter) / cycle_ns;
  return left <= 0 ? synced : left > 1e9 ? synced + (1 << 30) : synced + (int64_t)ceil(left);
}
static NOINLINE void sync_slow(int64_t to) {
  while (synced < to) {
    int64_t stop = next_alarm(); if (stop > to) stop = to;
    double ns = clk->nanosCounter + (stop > synced ? (double)(stop - synced) * cycle_ns : cycle_ns * 1e-3); // rounding: never stand still
    synced = stop;
    if (kind) b->xipChargeCores = false;
    if (pio_active() && stop >= pio_quiet) { double before = clk->nanosCounter; clk->nanosCounter = ns; if (kind) pio_run_2350(b, stop); else pio_run_2040(a, stop); clk->nanosCounter = before; }
    SimulationClock_tick(clk, ns - clk->nanosCounter);
  }
}
/** Brings the clock, the timers and the PIO blocks to this cycle, before the program looks at one of them. */
static inline void sync(int64_t to) {
  if (to <= synced) return;
  double ns = clk->nanosCounter + (double)(to - synced) * cycle_ns;
  if ((to < pio_quiet || !pio_active()) && (!clk->nextAlarm || ns < clk->nextAlarm->nanos)) { clk->nanosCounter = ns; synced = to; } else sync_slow(to);
}
static inline bool sleeping(int core) { return kind ? ((CortexM33Core*)cores[core])->waiting : ((CortexM0Core*)cores[core])->waiting; }
static inline void now_core(int core) { if (kind) b->currentCore = core; else a->currentCore = core; }
static bool other_slept;
static void clock_changed(void) {
  clk_sys = kind ? b->clkSys : a->clkSys; cycle_ns = 1e9 / clk_sys; leave = 1;
}
/** After every work of the emulator: does the running core have to stop for something? */
static inline void after(int core) {
  bool irq = kind ? ((CortexM33Core*)cores[core])->interruptsUpdated : ((CortexM0Core*)cores[core])->interruptsUpdated;
  if (irq || (other_slept && !sleeping(!core)) || (kind ? b->clkSys : a->clkSys) != clk_sys || next_alarm() < deadline
      || (kind && (b->coreResetPending || b->watchdogResetPending))) leave = 1;
  if ((kind ? b->clkSys : a->clkSys) != clk_sys) clock_changed();
}
static void after_slow(int core) { after(core); }

uint32_t program_at(int core);

// ---- everything that is not RAM or flash ----
static uint32_t last_address;
#ifndef IGNORED_WRITE
#define IGNORED_WRITE return
#endif
static NOINLINE uint32_t io_read(int core, uint32_t at, int size) {
  bool look = false;
  last_address = at; if (UNLIKELY(dirty) && (at == 0xd0000004 || at == 0xd0000008)) look = true;
  sync(kind ? ((CortexM33Core*)cores[core])->cycles : ((CortexM0Core*)cores[core])->cycles); now_core(core); if (look) look_around(); // the program reads its pins
  uint32_t v;
  if (kind) {
    CortexM33Core* c = cores[core];
    v = size == 4 ? CortexM33Core_readUint32Unaligned(c, at) : size == 2 ? CortexM33Core_readUint16Unaligned(c, at) : RP2350_readUint8(b, at);
  } else {
    if (at & (size - 1)) chip_stop();
    v = size == 4 ? RP2040_readUint32(a, at) : size == 2 ? RP2040_readUint16(a, at) : RP2040_readUint8(a, at);
  }
  after(core);
  return v;
}
static NOINLINE void io_write(int core, uint32_t at, uint32_t v, int size) {
  last_address = at;
  sync(kind ? ((CortexM33Core*)cores[core])->cycles : ((CortexM0Core*)cores[core])->cycles); now_core(core);
  if (kind) {
    CortexM33Core* c = cores[core];
    if (size == 4) CortexM33Core_writeUint32Unaligned(c, at, v); else if (size == 2) CortexM33Core_writeUint16Unaligned(c, at, v); else RP2350_writeUint8(b, at, v & 255);
  } else {
    if (at & (size - 1)) chip_stop();
    if (at < 0x4000 || at >> 26 == 4) IGNORED_WRITE; // the real chip ignores a write to its ROM too (its USB code does that). One to the flash only empties the cache, which the emulator does not have
    if (size == 4) RP2040_writeUint32(a, at, v); else if (size == 2) RP2040_writeUint16(a, at, v & 0xffff); else RP2040_writeUint8(a, at, v & 255);
  }
  after(core);
}
static inline bool conditionPassed_fast(int k, uint32_t nr, uint32_t zr, uint32_t c, uint32_t v) {
  bool n = nr >> 31, yes; switch (k >> 1) { case 0: yes = !zr; break; case 1: yes = c; break; case 2: yes = n; break; case 3: yes = v; break; case 4: yes = c && zr; break; case 5: yes = n == v; break; case 6: yes = zr && n == v; break; default: return true; }
  return yes != (k & 1);
}
/** The second core sleeps in the boot ROM until the program starts it through the FIFO. An event alone wakes it for nothing: it would look and sleep again. */
static bool waits_in_rom(int core) {
  if (program_at(core) >= 0x8000) return false;
  int now = kind ? b->currentCore : a->currentCore; now_core(core);
  bool empty = !((kind ? RP2350_readUint32(b, 0xd0000050) : RP2040_readUint32(a, 0xd0000050)) & 1);
  now_core(now); return empty;
}
static uint32_t rom_call(CortexM0Core* core, uint32_t which, uint32_t pc);
static uint32_t saw(int core, uint32_t pc, uint32_t* r);

#define M33 0
#define CORE CortexM0Core
#define REGS(core) (core)->registers
#define RUN run_m0
#include "fast.h"
#undef M33
#undef CORE
#undef REGS
#undef RUN
/** How long an instruction of the FPU waits for the results that it needs: `now` is the cycle in which it starts. */
static inline int64_t fp_wait(CortexM33Core* core, int64_t now, bool arithmetic, int x, int y) {
  int64_t ready = arithmetic ? core->fpBusyUntil : 0, p = core->fpReady[x], q = core->fpReady[y];
  if (p > ready) ready = p;
  if (q > ready) ready = q;
  return ready > now ? ready - now : 0;
}
#define M33 1
#define CORE CortexM33Core
#define REGS(core) (core)->regs->r
#define RUN run_m33
#include "fast.h"

#include "host.h"

// ---- crashes ----
#ifndef ON_CRASH
#define ON_CRASH __builtin_trap()
#endif
static int running, why; // why: 1 is BKPT, the end of panic(), abort() and all hard faults
_Noreturn static void chip_stop(void) {
#ifndef NO_HOST
  uint32_t* r = kind ? ((CortexM33Core*)cores[running])->regs->r : ((CortexM0Core*)cores[running])->registers;
  host_event(19, NOW, running | why << 8, r[15], last_address, r[14], r, 64);
#endif
  ON_CRASH; __builtin_unreachable();
}

/** Addresses of the RP2040 that the emulator does not know: the flash without its cache, the registers of the cache, and the cache as 16 KB of RAM. Behind all others there is nothing. */
static uint32_t cache_on = 3, cache_ram[4096];
static uint32_t chip_other_read(uint32_t at) {
  switch (at >> 24) {
    case 0x11: case 0x12: case 0x13: return *(uint32_t*)(flash + (at & 0xfffffc));
    case 0x14: return (at & 0xfff) == 0 ? cache_on : (at & 0xfff) == 8 ? 3 : 0; // CTRL. STAT: the cache is flushed, nothing waits
    case 0x15: if ((at & 0xffffff) < sizeof cache_ram) return cache_ram[(at & 0xffffff) / 4];
  }
  chip_stop();
}
static void chip_other_write(uint32_t at, uint32_t v) {
  if (at >> 24 == 0x14) { if ((at & 0xfff) == 0) cache_on = (at >> 12 & 3) == 0 ? v : (at >> 12 & 3) == 1 ? cache_on ^ v : (at >> 12 & 3) == 2 ? cache_on | v : cache_on & ~v; }
  else if (at >> 24 == 0x15 && (at & 0xffffff) < sizeof cache_ram) cache_ram[(at & 0xffffff) / 4] = v;
  else if (at >> 24 < 0x11 || at >> 24 > 0x13) chip_stop();
}
static void stopped_by(void* none, int32_t number) {
  if (!kind && (uint32_t)((CortexM0Core*)cores[running])->registers[15] < 0x4000) return; // a function of our own boot ROM: see rom2040.h
  why = 1; chip_stop();
}

// ---- the flash memory ----
static uint32_t flash_from = 0xffffffff, flash_to;
static void chip_flash(uint32_t at, uint32_t length) {
  forget_flash(at, length); if (at < flash_from) flash_from = at; if (at + length > flash_to) flash_to = at + length;
}
#include "rom2040.h"

// ---- running ----
static inline int64_t* cycles_of(int i) { return kind ? &((CortexM33Core*)cores[i])->cycles : &((CortexM0Core*)cores[i])->cycles; }
/** A slow computer gets a chip that waits after each piece of work, so that its clock stays right. 1: as fast as the real one. */
static int slower = 1;
static void run_core(int i, int64_t until) {
  int64_t* cy = cycles_of(i); if (*cy >= until) return;
  reserved_look(i);
  if (sleeping(i)) { *cy = until; return; }
  int64_t from = *cy; running = i; if (slower > 1) until = from + (until - from + slower - 1) / slower;
  if (kind) run_m33(cores[i], until); else run_m0(cores[i], until);
  *cy += (*cy - from) * (slower - 1);
  reserved_keep(i);
}
/** What rp2350js leaves as it was when the RP2040 starts again. An old alarm came before the new program was ready for it, and that was a crash. */
static void clear_rp2040(void) {
  for (int i = 0; i < 2; i++) {
    CortexM0Core* c = a->core[i];
    c->VTOR = c->SHPR2 = c->SHPR3 = 0; c->N = c->C = c->Z = c->V = c->PM = c->nPRIV = false; c->SPSEL = StackPointerBank_SPmain; c->bankedSP = 0xfffffffc;
    c->currentMode = ExecutionModeM0_Mode_Thread; c->IPSR = c->interruptNMIMask = c->enabledInterrupts = 0; c->waiting = c->eventRegistered = false;
    c->interruptPriorities[0] = -1; c->interruptPriorities[1] = c->interruptPriorities[2] = c->interruptPriorities[3] = 0;
    RPSIOCore__RP2040* s = a->sio->sioCore[i]; s->ROE = s->WOF = false; s->divDividend = s->divDivisor = s->divQuotient = s->divRemainder = s->divCSR = 0;
  }
  a->sio->gpioValue = a->sio->gpioOutputEnable = a->sio->qspiGpioValue = a->sio->qspiGpioOutputEnable = a->sio->spinLock = 0; FIFO_reset(a->sio->rxFIFO); FIFO_reset(a->sio->txFIFO);
  for (int n = 0; n < 30; n++) { GPIOPin__RP2040* p = a->gpio[n]; p->ctrl = 31; p->padValue = 54; p->irqEnableMask = p->irqEnableMask1 = p->irqForceMask = p->irqForceMask1 = p->irqStatus = p->dormantEnableMask = p->dormantForceMask = 0; p->lastValue = GPIOPin__RP2040_value_get(p); }
  a->ppb->systickIntEnable = a->ppb->systickCountFlag = a->ppb->systickClkSource = false; a->ppb->systickReload = 0; Timer32_enable_set(a->ppb->systickTimer, false); RPPPB_reset(a->ppb); // its alarm stays on: only the timer has a switch in a program
}
/** A timer starts at 0 again, without its alarms. So does millis(). */
#define CLEAR_TIMER(T, t) do { t->intRaw = t->intEnable = t->intForce = 0; t->paused = false; t->latchedTimeHigh = 0; t->tickOffset = -floor(IClock_getNanos(t->clock) / 1000); for (int i = 0; i < 4; i++) { T##_disarmAlarm(t, t->alarms[i]); t->alarms[i]->target = 0; } T##_checkInterrupts(t); } while (0)
/** The whole chip starts again: the watchdog, or the program wanted it. */
static void restart(void) {
  chip_pio(); flush_buses(); tell(8, 0, 0, 0, 0, 0, 0);
  if (kind) { if (b->watchdogResetPending) RP2350_watchdogReset(b); else RP2350_reset(b, false); CLEAR_TIMER(RPTimer, b->timer0); CLEAR_TIMER(RPTimer, b->timer1); }
  else {
    clear_rp2040(); RP2040_reset(a); RPWatchdog__RP2040_resetAfterTrigger(a->watchdog); CLEAR_TIMER(RPTimer__RP2040, a->timer0);
    for (int i = 0; i < 2; i++) { CortexM0Core* c = a->core[i]; c->pendingInterrupts = 0; c->pendingNMI = c->pendingPendSV = c->pendingSVCall = c->pendingSystick = c->interruptsUpdated = false; } // the blocks may have said something while they stopped
  }
  reset_wanted = false; usb_open = false; ON(usb_again)(); memset(looks, 0, sizeof looks); world++; pio_at = synced; pio_quiet = 0;
  for (int i = 0; i < 2; i++) { sides[i] = (Side){ .last = &nothing }; *cycles_of(i) = synced; wires[i].outs = wires[i].wanted = 0; buses[i].outs = 0; ports[i].free = 0; ports[i].put = ports[i].get = 0; }
  outs = levels = ups = downs = pwms = 0; for (int n = 0; n < PINS; n++) { chip_pin(n, kind ? GPIOPin_value_get(b->gpio[n]) : GPIOPin__RP2040_value_get(a->gpio[n]), kind ? (void*)b->gpio[n] : (void*)a->gpio[n]); see(n); }
  ON(button)(true);
}
/** With both cores awake they take turns of this many cycles. */
#define TURN 64
static void run_to(int64_t end) {
  while (synced < end) {
    if (UNLIKELY(kind && b->coreResetPending)) { RP2350_applyCoreResets(b); for (int i = 0; i < 2; i++) if (*cycles_of(i) < synced) *cycles_of(i) = synced; }
    if (UNLIKELY(reset_wanted || (kind && b->watchdogResetPending))) restart();
    if (UNLIKELY((kind ? b->clkSys : a->clkSys) != clk_sys)) { clock_changed(); return; }
    int64_t stop = next_alarm(); if (stop > end) stop = end;
    if (pio_active()) { int64_t p = pio_quiet > synced + 32 ? pio_quiet : synced + 32; if (p < stop) stop = p; } // a PIO block may wake a core
    reserved_look(0); reserved_look(1);
    bool s0 = sleeping(0), s1 = sleeping(1);
    if (((!s0 && !s1) || (kind && ((s0 && RESERVED(0)) || (s1 && RESERVED(1))))) && stop > synced + TURN) stop = synced + TURN; // a write of the other core can end a sleep with LDREX and WFE
    if (slower > 1 && stop > synced + 256 * slower) stop = synced + 256 * slower;
    if (stop <= synced) { sync_slow(synced + 1); continue; }
    deadline = stop; leave = 0; other_slept = s1;
    run_core(0, stop);
    // A core that stopped early (it woke the other one, or set an alarm) sets the pace.
    int64_t to = *cycles_of(0); if (to > stop || s0) to = stop; if (to < synced) to = synced;
    leave = 0; other_slept = sleeping(0);
    if (!s1) {
      int64_t before = *cycles_of(1);
      run_core(1, to); if (*cycles_of(1) < to && *cycles_of(1) > before) to = *cycles_of(1);
    } else if (*cycles_of(1) < to) *cycles_of(1) = to; // it sleeps, or it wakes up now
    if (s0 || (sleeping(0) && *cycles_of(0) < to)) *cycles_of(0) = to; // also back: core 1 woke it up before the time that it wanted to sleep
    if (to > synced) sync(to);
  }
}

// ---- for the worker ----
/** which: 0 is the RP2040, 1 the RP2350. The worker puts the program into the flash memory, and the ROM of the RP2350 into rom_at(). Then it calls start(). */
EXPORT(create) void create(int which) {
  kind = which;
  if (kind) {
    RP2350Options o = { .coreArch = "arm" }; b = RP2350_new(&o);
    cores[0] = b->core[0].obj; cores[1] = b->core[1].obj; clk = b->clock;
    ram = b->sram; flash = b->flash; rom = (uint8_t*)b->bootrom; ram_size = 520 * 1024; rom_size = 32 * 1024;
  } else {
    RP2040Options o = { 0 }; a = RP2040_new(&o);
    cores[0] = a->core[0]; cores[1] = a->core[1]; clk = a->clock;
    ram = a->sram; flash = a->flash; rom = (uint8_t*)a->bootrom; ram_size = 264 * 1024; rom_size = 16 * 1024;
#ifndef WITH_ROMS
    rom_make();
#endif
  }
  for (int i = 0; i < 2; i++) { sides[i].last = &nothing; if (kind) ((CortexM33Core*)cores[i])->onBreak_fn = stopped_by; else ((CortexM0Core*)cores[i])->onBreak_fn = stopped_by; }
  clock_changed();
}
EXPORT(start) void start(void) {
  connect_all(); synced = 0; restart(); flash_from = 0xffffffff; flash_to = 0;
  ON(adc)(4, 876); ON(adc)(3, 2068); // the temperature sensor: 27 degrees. GPIO 29 measures a third of the 5 volts from USB
}
/** Runs until this time of the clock, in units of 1/240 microsecond. Returns the time that it is. */
EXPORT(run) double run(double until) {
  double ns = until / 0.24;
  while (clk->nanosCounter < ns) run_to(synced + (int64_t)ceil((ns - clk->nanosCounter) / cycle_ns));
  end_of_slice();
  return NOW;
}
/** The button RUN, or the voltage was too low. */
EXPORT(reset) void reset(void) { reset_wanted = true; }
EXPORT(memory_at) uint8_t* memory_at(void) { return ram; }
EXPORT(change) void change(int n) { news(n); }
EXPORT(slow_down) void slow_down(int n) { slower = n < 1 ? 1 : n; }
EXPORT(all_changes) void all_changes(int n, int on) { if (on) exact |= pin_bit(n); else exact &= ~pin_bit(n); }
EXPORT(watch) void watch(uint32_t pc, int what) { if (watch_count < WATCHES) { pc &= ~1u; watched[watch_count] = pc; watch_what[watch_count++] = what; watch_bits[pc >> 6 & 7] |= 1u << (pc >> 1 & 31); } }
EXPORT(serial_in) void serial_in(int i, int n) {
  Port* p = &ports[i]; for (int k = 0; k < n; k++) { int next = (p->put + 1) % (int)sizeof p->in; if (next == p->get) break; p->in[p->put] = mail[k]; p->put = next; }
  if (!p->feeding && p->put != p->get) { p->feeding = true; IAlarm_schedule(p->alarm, 1000); }
}
EXPORT(usb_in) void usb_in(int n) { for (int k = 0; k < n; k++) { int next = (typed_put + 1) % (int)sizeof typed; if (next == typed_get) break; typed[typed_put] = mail[k]; typed_put = next; } }
EXPORT(inbox_at) void* inbox_at(void) { return inbox; }
EXPORT(reply_at) void* reply_at(void) { return reply; }
EXPORT(mail_at) void* mail_at(void) { return mail; }
EXPORT(flash_at) uint8_t* flash_at(void) { return flash; }
EXPORT(rom_at) uint8_t* rom_at(void) { return rom; }
EXPORT(flash_news) uint32_t flash_news(void) { uint32_t n = flash_from; flash_from = 0xffffffff; return n; }
EXPORT(flash_end) uint32_t flash_end(void) { uint32_t n = flash_to; flash_to = 0; return n; }
EXPORT(clock_hz) double clock_hz(void) { return clk_sys; }
EXPORT(program_at) uint32_t program_at(int core) { return kind ? ((CortexM33Core*)cores[core])->regs->r[15] : ((CortexM0Core*)cores[core])->registers[15]; }
EXPORT(is_masked) int is_masked(int core) { return kind ? !!((CortexM33Core*)cores[core])->regs->primask : ((CortexM0Core*)cores[core])->PM; }
/** Is this core inside of an exception, not of a usual interrupt? */
EXPORT(exception) int exception(int core) { int n = kind ? ((CortexM33Core*)cores[core])->regs->xpsr & 511 : ((CortexM0Core*)cores[core])->IPSR; return n > 1 && n < 11; }
EXPORT(is_asleep) int is_asleep(int core) { return sleeping(core); }
