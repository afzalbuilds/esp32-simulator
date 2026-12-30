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
#define IO_WAIT 3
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
#endif
