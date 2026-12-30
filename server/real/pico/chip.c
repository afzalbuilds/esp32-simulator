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
_Noreturn static void chip_stop(void);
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

// ---- everything that is not RAM or flash ----
static uint32_t last_address;
static NOINLINE uint32_t io_read(int core, uint32_t at, int size) {
  last_address = at;
  sync(kind ? ((CortexM33Core*)cores[core])->cycles : ((CortexM0Core*)cores[core])->cycles); now_core(core);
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
    if (at & (size - 1) || at < 0x4000) chip_stop();
    if (at >> 26 == 4) return; // a write to the flash only empties the cache, which the emulator does not have
    if (size == 4) RP2040_writeUint32(a, at, v); else if (size == 2) RP2040_writeUint16(a, at, v & 0xffff); else RP2040_writeUint8(a, at, v & 255);
  }
  after(core);
}
static inline bool conditionPassed_fast(int k, uint32_t nr, uint32_t zr, uint32_t c, uint32_t v) {
  bool n = nr >> 31, yes; switch (k >> 1) { case 0: yes = !zr; break; case 1: yes = c; break; case 2: yes = n; break; case 3: yes = v; break; case 4: yes = c && zr; break; case 5: yes = n == v; break; case 6: yes = zr && n == v; break; default: return true; }
  return yes != (k & 1);
}
static uint32_t rom_call(CortexM0Core* core, uint32_t which, uint32_t pc);

#define M33 0
#define CORE CortexM0Core
#define REGS(core) (core)->registers
#define RUN run_m0
#include "fast.h"
#undef M33
#undef CORE
#undef REGS
#undef RUN
#define M33 1
#define CORE CortexM33Core
#define REGS(core) (core)->regs->r
#define RUN run_m33
#include "fast.h"

// ---- the wires ----
static void chip_pin(int32_t pin, int32_t level, void* which) { world++; pio_quiet = 0; }

#ifndef ON_CRASH
#define ON_CRASH __builtin_trap()
#endif
_Noreturn static void chip_stop(void) { ON_CRASH; __builtin_unreachable(); }

static uint32_t rom_call(CortexM0Core* core, uint32_t which, uint32_t pc) { chip_stop(); }

static void chip_flash(uint32_t at, uint32_t length) { forget_flash(at, length); }

// ---- running ----
static void run_core(int i, int64_t until) {
  if (kind) {
    CortexM33Core* c = cores[i]; if (c->waiting) { if (c->cycles < until) c->cycles = until; return; }
    if (c->cycles < until) run_m33(c, until);
  } else {
    CortexM0Core* c = cores[i]; if (c->waiting) { if (c->cycles < until) c->cycles = until; return; }
    if (c->cycles < until) run_m0(c, until);
  }
}
static inline int64_t* cycles_of(int i) { return kind ? &((CortexM33Core*)cores[i])->cycles : &((CortexM0Core*)cores[i])->cycles; }
/** With both cores awake they take turns of this many cycles. */
#define TURN 64
EXPORT(run) double run(double until) {
  int64_t end = (int64_t)until;
  while (synced < end) {
    if (kind) { if (b->coreResetPending) RP2350_applyCoreResets(b); if (b->watchdogResetPending) RP2350_watchdogReset(b); }
    int64_t stop = next_alarm(); if (stop > end) stop = end;
    if (pio_active()) { int64_t p = pio_quiet > synced + 32 ? pio_quiet : synced + 32; if (p < stop) stop = p; } // a PIO block may wake a core
    bool s0 = sleeping(0), s1 = sleeping(1);
    if (!s0 && !s1 && stop > synced + TURN) stop = synced + TURN;
    if (stop <= synced) { sync_slow(synced + 1); continue; }
    deadline = stop; leave = 0; other_slept = s1;
    run_core(0, stop);
    // A core that stopped early (it woke the other one, or set an alarm) sets the pace.
    int64_t to = *cycles_of(0); if (to > stop || s0) to = stop; if (to < synced) to = synced;
    leave = 0; other_slept = sleeping(0);
    if (!s1) {
      int64_t before = *cycles_of(1);
      run_core(1, to); if (*cycles_of(1) < to && *cycles_of(1) > before) to = *cycles_of(1);
    } else if (!sleeping(1)) { if (*cycles_of(1) < to) *cycles_of(1) = to; } // it wakes up now
    else if (*cycles_of(1) < to) *cycles_of(1) = to;
    if (s0 && !sleeping(0)) *cycles_of(0) = to; else if (sleeping(0) && *cycles_of(0) < to) *cycles_of(0) = to;
    if (to > synced) sync(to);
  }
  return (double)synced;
}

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
  }
  for (int i = 0; i < 2; i++) sides[i].last = &nothing;
  clock_changed();
}
EXPORT(start) void start(void) { if (kind) RP2350_reset(b, false); else RP2040_reset(a); synced = 0; clock_changed(); }
EXPORT(flash_at) uint8_t* flash_at(void) { return flash; }
EXPORT(rom_at) uint8_t* rom_at(void) { return rom; }
EXPORT(clock_hz) double clock_hz(void) { return clk_sys; }
EXPORT(nanos) double nanos(void) { return clk->nanosCounter; }
