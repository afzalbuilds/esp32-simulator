// Names for sound over I2S. They have the same meaning as in the ESP-IDF.
#pragma once
#include "soc/soc_caps.h"

typedef enum { I2S_SLOT_MODE_MONO = 1, I2S_SLOT_MODE_STEREO = 2 } i2s_slot_mode_t;   // mono: the sketch has one number for both sides, not two
typedef enum { I2S_DIR_RX = 1, I2S_DIR_TX = 2 } i2s_dir_t;
typedef enum { I2S_ROLE_MASTER, I2S_ROLE_SLAVE } i2s_role_t;   // master: the board makes the clock
typedef enum { I2S_DATA_BIT_WIDTH_8BIT = 8, I2S_DATA_BIT_WIDTH_16BIT = 16, I2S_DATA_BIT_WIDTH_24BIT = 24, I2S_DATA_BIT_WIDTH_32BIT = 32 } i2s_data_bit_width_t;
typedef enum { I2S_SLOT_BIT_WIDTH_AUTO = 0, I2S_SLOT_BIT_WIDTH_8BIT = 8, I2S_SLOT_BIT_WIDTH_16BIT = 16, I2S_SLOT_BIT_WIDTH_24BIT = 24, I2S_SLOT_BIT_WIDTH_32BIT = 32 } i2s_slot_bit_width_t;   // AUTO: as wide as the data
typedef enum { I2S_STD_SLOT_LEFT = 1, I2S_STD_SLOT_RIGHT = 2, I2S_STD_SLOT_BOTH = 3 } i2s_std_slot_mask_t;
typedef enum { I2S_PDM_SLOT_RIGHT = 1, I2S_PDM_SLOT_LEFT = 2, I2S_PDM_SLOT_BOTH = 3 } i2s_pdm_slot_mask_t;   // the other way around than above
typedef enum { I2S_PDM_DATA_FMT_PCM = 0, I2S_PDM_DATA_FMT_RAW = 1 } i2s_pdm_data_fmt_t;
typedef enum { I2S_PDM_DSR_8S = 0, I2S_PDM_DSR_16S, I2S_PDM_DSR_MAX } i2s_pdm_dsr_t;
typedef enum { I2S_PDM_SIG_SCALING_DIV_2 = 0, I2S_PDM_SIG_SCALING_MUL_1, I2S_PDM_SIG_SCALING_MUL_2, I2S_PDM_SIG_SCALING_MUL_4 } i2s_pdm_sig_scale_t;
#if SOC_I2S_HW_VERSION_2
typedef enum { I2S_PDM_TX_ONE_LINE_CODEC, I2S_PDM_TX_ONE_LINE_DAC, I2S_PDM_TX_TWO_LINE_DAC } i2s_pdm_tx_line_mode_t;
#endif
// The clocks have other numbers on the real chips, and there are more of them on some
typedef enum { I2S_CLK_SRC_DEFAULT = 0, I2S_CLK_SRC_PLL_160M = 0,
#if SOC_I2S_SUPPORTS_APLL
  I2S_CLK_SRC_APLL = 1,
#endif
#if SOC_I2S_SUPPORTS_XTAL
  I2S_CLK_SRC_XTAL = 2, I2S_CLK_SRC_EXTERNAL = -1,
#endif
} soc_periph_i2s_clk_src_t;
typedef soc_periph_i2s_clk_src_t i2s_clock_src_t;
