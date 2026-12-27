// Where a variable or a function lives on the board. Only the memory that survives deep sleep makes a difference here.
#pragma once
#define IRAM_ATTR
#define DRAM_ATTR
#define ARDUINO_ISR_ATTR
#define ICACHE_RAM_ATTR
#define ICACHE_FLASH_ATTR
#define DMA_ATTR
#define EXT_RAM_ATTR
#define EXT_RAM_BSS_ATTR
#define COEX_IRAM_ATTR
#define WORD_ALIGNED_ATTR __attribute__((aligned(4)))
#define FORCE_INLINE_ATTR static inline __attribute__((always_inline))
#define NOINLINE_ATTR __attribute__((noinline))
#define DRAM_STR(text) (text)

// RTC_DATA_ATTR survives deep sleep, RTC_NOINIT_ATTR also survives a restart. See src/sleep.cpp.
#if defined(__APPLE__)
#define RTC_DATA_ATTR __attribute__((section("__DATA,__rtc_data"), used))
#define RTC_NOINIT_ATTR __attribute__((section("__DATA,__rtc_keep"), used))
#elif defined(_WIN32)
#define RTC_DATA_ATTR __attribute__((section(".rtcd$m"), used))
#define RTC_NOINIT_ATTR __attribute__((section(".rtck$m"), used))
#else
#define RTC_DATA_ATTR __attribute__((section("rtc_data"), used))
#define RTC_NOINIT_ATTR __attribute__((section("rtc_keep"), used))
#endif
#define RTC_FAST_ATTR RTC_DATA_ATTR
#define RTC_SLOW_ATTR RTC_DATA_ATTR
#define RTC_RODATA_ATTR
#define RTC_IRAM_ATTR
#define __NOINIT_ATTR RTC_NOINIT_ATTR
