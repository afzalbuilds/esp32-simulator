// I2S in the PDM format: one clock, and one line where many ones mean a high voltage. Small microphones on boards work this way.
#pragma once
#include "driver/i2s_common.h"

#define SIM_I2S_PDM_SLOTS(bits, words) .data_bit_width = bits, .slot_bit_width = I2S_SLOT_BIT_WIDTH_AUTO, .slot_mode = words
// ---------- receiving ----------
#define SIM_I2S_PDM_RX(bits, words, format) { SIM_I2S_PDM_SLOTS(bits, words), .slot_mask = (words) == I2S_SLOT_MODE_MONO ? I2S_PDM_SLOT_LEFT : I2S_PDM_SLOT_BOTH, .data_fmt = format }
#define I2S_PDM_RX_SLOT_PCM_FMT_DEFAULT_CONFIG(bits, words) SIM_I2S_PDM_RX(bits, words, I2S_PDM_DATA_FMT_PCM)
#define I2S_PDM_RX_SLOT_RAW_FMT_DEFAULT_CONFIG(bits, words) SIM_I2S_PDM_RX(bits, words, I2S_PDM_DATA_FMT_RAW)
#if SOC_I2S_SUPPORTS_PDM2PCM
#define I2S_PDM_RX_SLOT_DEFAULT_CONFIG(bits, words) I2S_PDM_RX_SLOT_PCM_FMT_DEFAULT_CONFIG(bits, words)
#else
#define I2S_PDM_RX_SLOT_DEFAULT_CONFIG(bits, words) I2S_PDM_RX_SLOT_RAW_FMT_DEFAULT_CONFIG(bits, words)
#endif
#define I2S_PDM_RX_CLK_DEFAULT_CONFIG(rate) { .sample_rate_hz = rate, .clk_src = I2S_CLK_SRC_DEFAULT, .mclk_multiple = I2S_MCLK_MULTIPLE_256, .dn_sample_mode = I2S_PDM_DSR_8S, .bclk_div = 8 }

typedef struct { i2s_data_bit_width_t data_bit_width; i2s_slot_bit_width_t slot_bit_width; i2s_slot_mode_t slot_mode; i2s_pdm_slot_mask_t slot_mask; i2s_pdm_data_fmt_t data_fmt; } i2s_pdm_rx_slot_config_t;
typedef struct { uint32_t sample_rate_hz; i2s_clock_src_t clk_src; i2s_mclk_multiple_t mclk_multiple; i2s_pdm_dsr_t dn_sample_mode; uint32_t bclk_div; } i2s_pdm_rx_clk_config_t;
typedef struct { gpio_num_t clk; union { gpio_num_t din; gpio_num_t dins[SOC_I2S_PDM_MAX_RX_LINES]; }; struct { uint32_t clk_inv : 1; } invert_flags; } i2s_pdm_rx_gpio_config_t;
typedef struct { i2s_pdm_rx_clk_config_t clk_cfg; i2s_pdm_rx_slot_config_t slot_cfg; i2s_pdm_rx_gpio_config_t gpio_cfg; } i2s_pdm_rx_config_t;
static inline esp_err_t i2s_channel_init_pdm_rx_mode(i2s_chan_handle_t channel, const i2s_pdm_rx_config_t *c) {
  if (!channel || !c) return ESP_ERR_INVALID_ARG;
  const i2s_pdm_rx_slot_config_t *s = &c->slot_cfg;
  const simI2sFormat f = {c->clk_cfg.sample_rate_hz, s->data_bit_width, 16, s->slot_mode, (s->slot_mask & I2S_PDM_SLOT_LEFT ? 1 : 0) | (s->slot_mask & I2S_PDM_SLOT_RIGHT ? 2 : 0), true, s->data_fmt == I2S_PDM_DATA_FMT_RAW, false, false, c->gpio_cfg.clk, -1, -1, c->gpio_cfg.din, -1};
  return simI2sInit(channel, &f, false);
}

// ---------- sending ----------
#define SIM_I2S_PDM_FILTERS(high) .sd_prescale = 0, .sd_scale = I2S_PDM_SIG_SCALING_MUL_1, .hp_scale = high, .lp_scale = I2S_PDM_SIG_SCALING_MUL_1, .sinc_scale = I2S_PDM_SIG_SCALING_MUL_1
#if SOC_I2S_HW_VERSION_2
#define SIM_I2S_PDM_TX(bits, words, format) { SIM_I2S_PDM_SLOTS(bits, words), .data_fmt = format, SIM_I2S_PDM_FILTERS(I2S_PDM_SIG_SCALING_DIV_2), .line_mode = I2S_PDM_TX_ONE_LINE_CODEC, .hp_en = (format) == I2S_PDM_DATA_FMT_PCM, .hp_cut_off_freq_hz = 35.5, .sd_dither = 0, .sd_dither2 = 1 }
#else
#define SIM_I2S_PDM_TX(bits, words, format) { SIM_I2S_PDM_SLOTS(bits, words), .slot_mask = I2S_PDM_SLOT_BOTH, .data_fmt = format, SIM_I2S_PDM_FILTERS(I2S_PDM_SIG_SCALING_MUL_1) }
#endif
#define I2S_PDM_TX_SLOT_PCM_FMT_DEFAULT_CONFIG(bits, words) SIM_I2S_PDM_TX(bits, words, I2S_PDM_DATA_FMT_PCM)
#define I2S_PDM_TX_SLOT_RAW_FMT_DEFAULT_CONFIG(bits, words) SIM_I2S_PDM_TX(bits, words, I2S_PDM_DATA_FMT_RAW)
#define I2S_PDM_TX_SLOT_DEFAULT_CONFIG(bits, words) I2S_PDM_TX_SLOT_PCM_FMT_DEFAULT_CONFIG(bits, words)
#define I2S_PDM_TX_CLK_DEFAULT_CONFIG(rate) { .sample_rate_hz = rate, .clk_src = I2S_CLK_SRC_DEFAULT, .mclk_multiple = I2S_MCLK_MULTIPLE_256, .up_sample_fp = 960, .up_sample_fs = 480, .bclk_div = 8 }

typedef struct {
  i2s_data_bit_width_t data_bit_width; i2s_slot_bit_width_t slot_bit_width; i2s_slot_mode_t slot_mode;
#if !SOC_I2S_HW_VERSION_2
  i2s_pdm_slot_mask_t slot_mask;
#endif
  i2s_pdm_data_fmt_t data_fmt; uint32_t sd_prescale; i2s_pdm_sig_scale_t sd_scale, hp_scale, lp_scale, sinc_scale;
#if SOC_I2S_HW_VERSION_2
  i2s_pdm_tx_line_mode_t line_mode; bool hp_en; float hp_cut_off_freq_hz; uint32_t sd_dither, sd_dither2;
#endif
} i2s_pdm_tx_slot_config_t;
typedef struct { uint32_t sample_rate_hz; i2s_clock_src_t clk_src; i2s_mclk_multiple_t mclk_multiple; uint32_t up_sample_fp, up_sample_fs, bclk_div; } i2s_pdm_tx_clk_config_t;
typedef struct {
  gpio_num_t clk, dout;
#if SOC_I2S_PDM_MAX_TX_LINES > 1
  gpio_num_t dout2;
#endif
  struct { uint32_t clk_inv : 1; } invert_flags;
} i2s_pdm_tx_gpio_config_t;
typedef struct { i2s_pdm_tx_clk_config_t clk_cfg; i2s_pdm_tx_slot_config_t slot_cfg; i2s_pdm_tx_gpio_config_t gpio_cfg; } i2s_pdm_tx_config_t;
static inline esp_err_t i2s_channel_init_pdm_tx_mode(i2s_chan_handle_t channel, const i2s_pdm_tx_config_t *c) {
  if (!channel || !c) return ESP_ERR_INVALID_ARG;
  const i2s_pdm_tx_slot_config_t *s = &c->slot_cfg;
  const simI2sFormat f = {c->clk_cfg.sample_rate_hz, s->data_bit_width, 16, s->slot_mode, 3, true, s->data_fmt == I2S_PDM_DATA_FMT_RAW, false, false, c->gpio_cfg.clk, -1, c->gpio_cfg.dout, -1, -1};
  return simI2sInit(channel, &f, false);
}
