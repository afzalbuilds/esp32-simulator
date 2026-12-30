// Words for the CAN controller of the chip. Espressif calls it TWAI. The names and what they do are those of the ESP-IDF.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "sdkconfig.h"

#define TWAI_EXTD_ID_MASK 0x1FFFFFFF
#define TWAI_STD_ID_MASK 0x7FF
#define TWAI_FRAME_MAX_DLC 8
#define TWAI_FRAME_EXTD_ID_LEN_BYTES 4
#define TWAI_FRAME_STD_ID_LEN_BYTES 2
#define TWAI_ERR_PASS_THRESH 128
#define TWAI_BRP_MIN SOC_TWAI_BRP_MIN
#define TWAI_BRP_MAX SOC_TWAI_BRP_MAX

#define TWAI_MSG_FLAG_NONE 0x00
#define TWAI_MSG_FLAG_EXTD 0x01
#define TWAI_MSG_FLAG_RTR 0x02
#define TWAI_MSG_FLAG_SS 0x04
#define TWAI_MSG_FLAG_SELF 0x08
#define TWAI_MSG_FLAG_DLC_NON_COMP 0x10

typedef enum { TWAI_CLK_SRC_APB = 4, TWAI_CLK_SRC_XTAL = 10,
#if SOC_TWAI_CLK_SUPPORT_XTAL
  TWAI_CLK_SRC_DEFAULT = TWAI_CLK_SRC_XTAL
#else
  TWAI_CLK_SRC_DEFAULT = TWAI_CLK_SRC_APB
#endif
} twai_clock_source_t;

typedef enum { TWAI_MODE_NORMAL, TWAI_MODE_NO_ACK, TWAI_MODE_LISTEN_ONLY } twai_mode_t;   // NO_ACK: nobody has to confirm. LISTEN_ONLY: it only hears

/** One frame. extd: the ID has 29 bits and not 11. rtr: it asks for data. ss: only one try. self: the sender gets it, too. */
typedef struct {
  union {
    struct { uint32_t extd : 1, rtr : 1, ss : 1, self : 1, dlc_non_comp : 1, reserved : 27; };
    uint32_t flags;
  };
  uint32_t identifier;
  uint8_t data_length_code;
  uint8_t data[8];
} twai_message_t;

/** The speed: one bit has 1 + tseg_1 + tseg_2 steps. quanta_resolution_hz: steps in a second. If it is 0, brp divides the clock of the chip. */
typedef struct { twai_clock_source_t clk_src; uint32_t quanta_resolution_hz, brp; uint8_t prop_seg, tseg_1, tseg_2, sjw, ssp_offset; bool triple_sampling; } twai_timing_config_t;
typedef twai_timing_config_t twai_timing_advanced_config_t;

/** Which frames come through. A 1 in the mask: this bit can have any value. */
typedef struct { uint32_t acceptance_code, acceptance_mask; bool single_filter; } twai_filter_config_t;

#ifdef __cplusplus
#define SIM_TWAI_SPEED(hz, one, two, jump) {.clk_src = TWAI_CLK_SRC_DEFAULT, .quanta_resolution_hz = hz, .brp = 0, .prop_seg = 0, .tseg_1 = one, .tseg_2 = two, .sjw = jump, .ssp_offset = 0, .triple_sampling = false}
#else
#define SIM_TWAI_SPEED(hz, one, two, jump) {.clk_src = TWAI_CLK_SRC_DEFAULT, .quanta_resolution_hz = hz, .tseg_1 = one, .tseg_2 = two, .sjw = jump}
#endif
#if SOC_TWAI_BRP_MAX > 256   // the first ESP32 cannot be so slow
#define TWAI_TIMING_CONFIG_1KBITS() SIM_TWAI_SPEED(20000, 15, 4, 3)
#define TWAI_TIMING_CONFIG_5KBITS() SIM_TWAI_SPEED(100000, 15, 4, 3)
#define TWAI_TIMING_CONFIG_10KBITS() SIM_TWAI_SPEED(200000, 15, 4, 3)
#define TWAI_TIMING_CONFIG_12_5KBITS() SIM_TWAI_SPEED(312500, 16, 8, 3)
#define TWAI_TIMING_CONFIG_16KBITS() SIM_TWAI_SPEED(400000, 16, 8, 3)
#define TWAI_TIMING_CONFIG_20KBITS() SIM_TWAI_SPEED(400000, 15, 4, 3)
#endif
#if SOC_TWAI_CLK_SUPPORT_XTAL
#define TWAI_TIMING_CONFIG_25KBITS() SIM_TWAI_SPEED(500000, 15, 4, 3)
#else
#define TWAI_TIMING_CONFIG_25KBITS() SIM_TWAI_SPEED(625000, 16, 8, 3)
#endif
#define TWAI_TIMING_CONFIG_50KBITS() SIM_TWAI_SPEED(1000000, 15, 4, 3)
#define TWAI_TIMING_CONFIG_100KBITS() SIM_TWAI_SPEED(2000000, 15, 4, 3)
#define TWAI_TIMING_CONFIG_125KBITS() SIM_TWAI_SPEED(2000000, 11, 4, 3)
#define TWAI_TIMING_CONFIG_250KBITS() SIM_TWAI_SPEED(4000000, 11, 4, 2)
#if SOC_TWAI_CLK_SUPPORT_XTAL
#define TWAI_TIMING_CONFIG_500KBITS() SIM_TWAI_SPEED(10000000, 15, 4, 3)
#define TWAI_TIMING_CONFIG_800KBITS() SIM_TWAI_SPEED(20000000, 16, 8, 3)
#define TWAI_TIMING_CONFIG_1MBITS() SIM_TWAI_SPEED(20000000, 15, 4, 3)
#else
#define TWAI_TIMING_CONFIG_500KBITS() SIM_TWAI_SPEED(8000000, 11, 4, 2)
#define TWAI_TIMING_CONFIG_800KBITS() SIM_TWAI_SPEED(8000000, 6, 3, 1)
#define TWAI_TIMING_CONFIG_1MBITS() SIM_TWAI_SPEED(8000000, 5, 2, 1)
#endif
#define TWAI_FILTER_CONFIG_ACCEPT_ALL() {.acceptance_code = 0, .acceptance_mask = 0xFFFFFFFF, .single_filter = true}
