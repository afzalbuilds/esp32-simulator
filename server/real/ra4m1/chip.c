// The chip of the Arduino Uno R4 and Nano R4 as one WebAssembly file: a Renesas RA4M1 (R7FA4M1AB) with a Cortex-M4F at 48 MHz.
// The registers are as in the hardware manual of the maker (R01UH0887) and in the register description of the Arduino package.
// core.h, slow.h and nvic.h are the processor. The other files are the parts around it. The worker (server/real/ra4m1.mjs) runs it.
#ifdef __wasm__
#include "../pico/libc.h"
#define EXPORT(name) __attribute__((export_name(#name)))
#define IMPORT(name) __attribute__((import_module("env"), import_name(#name)))
#else
#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define EXPORT(name) __attribute__((unused)) static
#define IMPORT(name)
#endif
#define NOINLINE __attribute__((noinline))
#define LIKELY(x) __builtin_expect(!!(x), 1)
#define UNLIKELY(x) __builtin_expect(!!(x), 0)
#define UNALIGNED __attribute__((aligned(1)))
#define NEVER ((int64_t)1 << 62)

// Something that happens later: every part of the chip has its own alarms. They count in cycles of the processor.
enum { A_SYSTICK, A_GPT, A_AGT = A_GPT + 8, A_SCI = A_AGT + 2, A_SCI_IN = A_SCI + 4, A_IIC = A_SCI_IN + 4, A_SPI = A_IIC + 2, A_ADC = A_SPI + 2, A_RTC, A_WDT, A_IWDT, A_DMA, A_USB, A_HOST, ALARMS };
static int64_t alarms[ALARMS], next_alarm; static void set_alarm(int which, int64_t at);
static bool zero_stops; // a division by zero is a fault
#define IO_WAIT 9
#ifdef CORE_ONLY
static bool one_step;
#endif

static uint32_t rare(uint32_t pc);
static void leave_exception(uint32_t how);
static void call_supervisor(void);
static inline float tidy(float x);
#include "core.h"
#include "slow.h"
#include "nvic.h"

static void set_alarm(int which, int64_t at) { alarms[which] = at; if (at < next_alarm) { next_alarm = at; attention = true; } }

#ifdef CORE_ONLY
static uint32_t io_read(uint32_t at, int size) { set_fault(BUS_ERROR, m.r[15], at); return 0; }
static void io_write(uint32_t at, uint32_t value, int size) { set_fault(BUS_ERROR, m.r[15], at); }
static uint32_t watched_call(uint32_t pc) { return 0; }
static bool is_watched(uint32_t pc) { return false; }
static bool still_wanted(int line) { return false; }
#else
#include "bus.h"
#include "ports.h"
#include "timers.h"
#include "serial.h"
#include "analog.h"
#include "usb.h"

// ---- who answers at an address ----
#ifdef LOG_UNKNOWN
static void unknown(uint32_t at, uint32_t x, int size) { static uint8_t told[0x10000]; uint32_t k = (at & 0xfffff) >> 4; if (told[k]++ < 3) host_unknown(at, x, size); }
#else
#define unknown(at, x, size)
#endif
static uint32_t io_read(uint32_t at, int size) {
  if (at >= 0xe0000000u) return own_read(at, size);
  if (at - 0x40100000u < sizeof eeprom) { at &= 0x1fff; return size == 4 ? *(uint32_t UNALIGNED*)(eeprom + at) : size == 2 ? *(uint16_t UNALIGNED*)(eeprom + at) : eeprom[at]; }
  if (at - 0x407ec000u < 0x4000) return flash_reads(at, size);
  if (at - 0x01000000u < 0x2000 || at - 0x407fb000u < 0x1000) return at == 0x407fb19cu ? 0x01001c00 : 0;     // facts about the chip that the maker wrote into it
  if (at - 0x40000000u >= sizeof io) { set_fault(BUS_ERROR, m.r[15], at); return 0; }
  switch (at >> 8 & 0xfff) {
    case 0x400: case 0x401: return port_read(at, size);
    case 0x408: case 0x409: case 0x40a: return pfs_read(at, size);
    case 0x840: case 0x841: return agt_read(at, size);
    case 0x780: case 0x781: case 0x782: case 0x783: case 0x784: case 0x785: case 0x786: case 0x787: return gpt_read(at, size);
    case 0x700: case 0x701: return sci_read(at, size);
    case 0x530: case 0x531: return iic_read(at, size);
    case 0x720: case 0x721: return spi_read(at, size);
    case 0x440: return rtc_read(at, size);
    case 0x900: case 0x901: return usb_read(at, size);
    case 0x442: if (at == 0x40044204) return 0; break;
    case 0x1e0: if (at == 0x4001e03c) return 0x2d; break;      // OSCSF: all clocks are ready
    case 0x1e4: if (at == 0x4001e4b1) return IO8(at) | 0x10; break;     // VBTSR: the registers with an own battery can be read
    case 0x904: case 0x5c0: case 0x5c2: case 0x5e0: case 0x00d: case 0x060: case 0x061: case 0x062: case 0x063: case 0x050: case 0x052: case 0x054: case 0x410: case 0x470: case 0x1e3: case 0x1c0: case 0x1c1: case 0x40d: case 0x800: break;
    default: unknown(at, 0, -size);
  }
  return io_get(at, size);
}
static void io_write(uint32_t at, uint32_t x, int size) {
  if (at >= 0xe0000000u) { own_write(at, x, size); return; }
  if (at - 0x407ec000u < 0x4000) { flash_writes(at, x, size); return; }
  // A write to the program memory does nothing. Two libraries for this board do it (Servo before its timer is open, RTC without its carry interrupt), and they work on the real one.
  if (at < FLASH_BYTES) return;
  if (at - 0x40000000u >= sizeof io) { set_fault(BUS_ERROR, m.r[15], at); return; }
  switch (at >> 8 & 0xfff) {
    case 0x400: case 0x401: port_write(at, x, size); return;
    case 0x408: case 0x409: case 0x40a: pfs_write(at, x, size); return;
    case 0x840: case 0x841: agt_write(at, x, size); return;
    case 0x780: case 0x781: case 0x782: case 0x783: case 0x784: case 0x785: case 0x786: case 0x787: gpt_write(at, x, size); return;
    case 0x700: case 0x701: sci_write(at, x, size); return;
    case 0x530: case 0x531: iic_write(at, x, size); return;
    case 0x720: case 0x721: spi_write(at, x, size); return;
    case 0x440: rtc_write(at, x, size); return;
    case 0x442: wdt_write(at, x, size); return;
    case 0x5c0: adc_write(at, x, size); return;
    case 0x5e0: dac_write(at, x, size); return;
    case 0x900: case 0x901: usb_write(at, x, size); return;
    case 0x060: case 0x061: case 0x062: case 0x063: case 0x050: case 0x052: case 0x054: case 0x410: bus_write_reg(at, x, size); return;
    case 0x40d: if (at == 0x40040d03 && IO8(at) & 0x80 && x & 0x40) x &= ~0x40u; break;   // PWPR: the first write takes the lock away, the second one opens the registers
    case 0x1e0: if (at == 0x4001e0a0 || at == 0x4001e0aa) x &= ~0x10u; io_put(at, x, size); if (at >> 2 == 0x4001e020 >> 2) clocks_changed(); return;
    case 0x1c1: if (at == 0x4001c104) return; break;            // the flash cache is empty at once
    case 0x904: case 0x5c2: case 0x00d: case 0x470: case 0x1e3: case 0x1e4: case 0x1c0: case 0x800: break;
    default: unknown(at, x, size);
  }
  io_put(at, x, size);
}

// ---- places in the program that the worker wants to know ----
static struct { uint32_t pc; int what; } places[16]; static int place_count;       // what: 1 the program reads r2 bytes from an I2C chip, 2 the worker decides
EXPORT(watch) void watch(uint32_t pc, int what) { if (place_count < 16) { places[place_count].pc = pc & ~1u; places[place_count++].what = what; } }
static bool is_watched(uint32_t pc) { for (int i = 0; i < place_count; i++) if (places[i].pc == pc) return true; return false; }
static uint32_t watched_call(uint32_t pc) {
  for (int i = 0; i < place_count; i++) if (places[i].pc == pc) { if (places[i].what == 1) { read_wanted = m.r[2]; return 0; } return host_watched(now_t(), pc) ? m.r[14] : 0; }
  return 0;
}

// ---- start and run ----
static void restart_registers(void) {
  memset(io, 0, sizeof io);
  IO32(0x4001e020) = 0x44044444; IO8(0x4001e026) = 1; IO8(0x4001e032) = 1; IO8(0x4001e480) = 1; IO16(0x4001e00c) = 0x4000; IO32(0x4001e01c) = 0xffbfffbe; IO32(0x40047000) = IO32(0x40047004) = IO32(0x40047008) = 0xffffffff;
  for (int i = 0; i < 4; i++) { Sci* s = sci + i; S(SSR) = 0x84; S(BRR) = S(MDDR) = S(TDR) = 0xff; S(SCMR) = 0xf2; if (s->unit < 2) S16(SFCR) = 0xf800; s->full = s->busy = false; s->out_count = s->in_count = s->state = 0; s->queue.in = s->queue.out = 0; }
  for (int n = 0; n < 2; n++) { I(n, ICCR1) = 0x1f; I(n, ICMR1) = 8; I(n, ICMR2) = 6; I(n, ICFER) = 0x72; I(n, ICSER) = 9; I(n, ICBRL) = I(n, ICBRH) = 0xff; iic[n].state = 0; iic[n].held = iic[n].full = iic[n].stop = false; iic_does[n] = 0; P(n, 3) = 0x20; P(n, 10) = 0xff; P16(n, 0x10) = 0x070d; memset(spi + n, 0, sizeof *spi); }
  for (int n = 0; n < 8; n++) { memset(gpt + n, 0, sizeof *gpt); IO32(GPT(n, GTST)) = 0x8000; IO32(GPT(n, GTUDDTYC)) = 1; for (int r = CCRA; r <= GTPBR; r += 4) IO32(GPT(n, r)) = 0xffffffff; }
  for (int n = 0; n < 2; n++) { memset(agt + n, 0, sizeof *agt); agt[n].reload = agt[n].left = 0xffff; }
  for (int i = 0; i < 16; i++) IO8(ADC(0xe0) + i) = 0x0d;
  IO16(0x40044202) = 0x33f3; IO8(0x40044206) = 0x80; IO8(0x4005e004) = 0x1f; dac_told = -1; wdt_step = 0; rtc_on = false; IO8(0x40040d03) = 0x80;
  pending = enabled = active = 0; memset(priority, 0, sizeof priority); vtor = 0x4000; group_bits = shcsr = cfsr = hfsr = mmfar = bfar = cpacr = demcr = dwt_ctrl = scr = 0; ccr = 0x200; syst_load = syst_ctrl = 0; syst_zero = 0; syst_flag = false; zero_stops = false;
  locked_up = reset_wanted = false; fault = 0; read_wanted = 0; cyccnt_off = m.cycles;
  for (int i = 0; i < ALARMS; i++) alarms[i] = NEVER; next_alarm = NEVER;
  clocks_changed(); icu_relink(); usb_restart();
}
/** why: 0 the power came on, 1 the program or the watchdog wants it, 2 the button. */
EXPORT(restart) void restart(int why) {
  int64_t now = m.cycles; uint16_t watchdog = IO16(0x4001e0c0) & 2; static bool begun; if (!begun) { begun = true; pins_begin(); memset(flash_pages, 0, sizeof flash_pages); }
  if (why == 0) { memset(ram, 0, sizeof ram); forget_ram(0, sizeof ram); }
  // The calendar goes on through every restart, only a start without power stops it. The package counts on that: RTC.begin() leaves a running calendar alone.
  uint8_t calendar[0x80]; bool ticking = why && rtc_on; if (why) memcpy(calendar, &IO8(RTC(0)), sizeof calendar);
  memset(&m, 0, sizeof m); m.cycles = now; m.zr = 1; restart_registers();
  if (why) { memcpy(&IO8(RTC(0)), calendar, sizeof calendar); IO8(RTC(0x22)) &= ~7; rtc_on = ticking; rtc_plan(); }   // without its interrupts (not checked on a real chip)
  if (why == 0) IO8(0x4001e410) = 1; else if (why == 1) IO16(0x4001e0c0) = watchdog ? 2 : 4;
  for (int p = 0; p < PINS; p++) if (told[p >> 4] >> (p & 15) & 1) pin_update(p);
  m.control = 0; m.r[14] = 0xffffffff; m.r[13] = *(uint32_t*)(flash + 0x4000); m.r[15] = *(uint32_t*)(flash + 0x4004) & ~1u;
}
static NOINLINE void fire(void) {
  int64_t now = m.cycles;
  for (int i = 0; i < ALARMS; i++) if (alarms[i] <= now) {
    switch (i) {
      case A_SYSTICK: syst_fire(); break;
      case A_GPT ... A_GPT + 7: gpt_fire(i - A_GPT); break;
      case A_AGT: case A_AGT + 1: agt_fire(i - A_AGT); break;
      case A_SCI ... A_SCI + 3: sci_fire(i - A_SCI); break;
      case A_SCI_IN ... A_SCI_IN + 3: sci_listen(i - A_SCI_IN); break;
      case A_IIC: case A_IIC + 1: iic_fire(i - A_IIC); break;
      case A_SPI: case A_SPI + 1: spi_fire(i - A_SPI); break;
      case A_ADC: adc_fire(); break;
      case A_RTC: rtc_fire(); break;
      case A_WDT: wdt_fire(); break;
      case A_DMA: flash_fire(); break;
      case A_USB: usb_fire(); break;
      case A_HOST: alarms[A_HOST] = NEVER; host_alarm(now_t()); break;
    }
  }
  next_alarm = NEVER; for (int i = 0; i < ALARMS; i++) if (alarms[i] < next_alarm) next_alarm = alarms[i];
}
EXPORT(alarm) void host_plan(double t) { set_alarm(A_HOST, (int64_t)((t + TICKS - 1) / TICKS)); }
/** Runs until this time (240 MHz). Returns the time that it reached. */
EXPORT(run) double run(double until_t) {
  int64_t until = (int64_t)(until_t / TICKS);
  while (m.cycles < until) {
    attention = false;
    while (next_alarm <= m.cycles) fire();
    if (reset_wanted) return -now_t();        // the worker starts the chip again
    if (locked_up) { m.cycles = next_alarm < until ? next_alarm : until; continue; }
    if (fault) take_fault();
    if (pending) take_exceptions();
    int64_t limit = next_alarm < until ? next_alarm : until;
    if (m.asleep) { if (m.cycles < limit) m.cycles = limit; continue; }
    attention = false;
    run_core(limit);
  }
  return now_t();
}
enum { AT_FLASH, AT_EEPROM, AT_LETTER, AT_RAM, AT_REGISTERS };
EXPORT(place) void* place(int which) { return which == AT_FLASH ? (void*)flash : which == AT_EEPROM ? (void*)eeprom : which == AT_LETTER ? (void*)letter : which == AT_RAM ? (void*)ram : (void*)m.r; }
/** Something that the worker wants to know: 0 the faults until now, 1 where, 2 which address, 3 the caller, 4 which fault, 5 it stands still, 6 the EEPROM changed (then it forgets that) */
EXPORT(state) uint32_t state(int which) {
  switch (which) { case 0: return faults_seen; case 1: return seen_pc; case 2: return seen_at; case 3: return seen_lr; case 4: return seen_what; case 5: return locked_up; case 6: { bool x = eeprom_changed; eeprom_changed = false; return x; } case 7: return m.r[13]; }
  return 0;
}
EXPORT(now) double now(void) { return now_t(); }
EXPORT(volts_of_board) void volts_of_board(int millivolts) { supply = millivolts; }
#endif
