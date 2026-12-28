// I2S in the standard format: a clock (BCLK), a line that says left or right (WS), and the data.
#pragma once
#include "driver/i2s_common.h"

// The two older chips and the newer ones have a few different settings
#if SOC_I2S_HW_VERSION_2
#define SIM_I2S_USUAL_SIDES(words) I2S_STD_SLOT_BOTH
#define SIM_I2S_ORDER(bits) .left_align = true, .big_endian = false, .bit_order_lsb = false
#define SIM_I2S_OUTSIDE_CLOCK .ext_clk_freq_hz = 0,
#else
#define SIM_I2S_USUAL_SIDES(words) ((words) == I2S_SLOT_MODE_MONO ? I2S_STD_SLOT_LEFT : I2S_STD_SLOT_BOTH)
#define SIM_I2S_ORDER(bits) .msb_right = (bits) <= I2S_DATA_BIT_WIDTH_16BIT
#define SIM_I2S_OUTSIDE_CLOCK
#endif
#define SIM_I2S_SLOTS(bits, words, width, high, late) { .data_bit_width = bits, .slot_bit_width = I2S_SLOT_BIT_WIDTH_AUTO, .slot_mode = words, .slot_mask = SIM_I2S_USUAL_SIDES(words), .ws_width = width, .ws_pol = high, .bit_shift = late, SIM_I2S_ORDER(bits) }
#define I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(bits, words) SIM_I2S_SLOTS(bits, words, bits, false, true)
#define I2S_STD_PHILIP_SLOT_DEFAULT_CONFIG(bits, words) I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(bits, words)
#define I2S_STD_MSB_SLOT_DEFAULT_CONFIG(bits, words) SIM_I2S_SLOTS(bits, words, bits, false, false)
#define I2S_STD_PCM_SLOT_DEFAULT_CONFIG(bits, words) SIM_I2S_SLOTS(bits, words, 1, true, true)
#define I2S_STD_CLK_DEFAULT_CONFIG(rate) { .sample_rate_hz = rate, .clk_src = I2S_CLK_SRC_DEFAULT, SIM_I2S_OUTSIDE_CLOCK .mclk_multiple = I2S_MCLK_MULTIPLE_256, .bclk_div = 8 }

typedef struct {
  i2s_data_bit_width_t data_bit_width; i2s_slot_bit_width_t slot_bit_width; i2s_slot_mode_t slot_mode; i2s_std_slot_mask_t slot_mask;
  uint32_t ws_width; bool ws_pol, bit_shift;
#if SOC_I2S_HW_VERSION_2
  bool left_align, big_endian, bit_order_lsb;
#else
  bool msb_right;
#endif
} i2s_std_slot_config_t;
typedef struct {
  uint32_t sample_rate_hz; i2s_clock_src_t clk_src;
#if SOC_I2S_HW_VERSION_2
  uint32_t ext_clk_freq_hz;
#endif
  i2s_mclk_multiple_t mclk_multiple; uint32_t bclk_div;
} i2s_std_clk_config_t;
typedef struct { gpio_num_t mclk, bclk, ws, dout, din; struct { uint32_t mclk_inv : 1, bclk_inv : 1, ws_inv : 1; } invert_flags; } i2s_std_gpio_config_t;
typedef struct { i2s_std_clk_config_t clk_cfg; i2s_std_slot_config_t slot_cfg; i2s_std_gpio_config_t gpio_cfg; } i2s_std_config_t;

static inline void simI2sSlot(simI2sFormat *f, const i2s_std_slot_config_t *s) {
  f->bits = s->data_bit_width; f->slot = (int)s->slot_bit_width > f->bits ? (int)s->slot_bit_width : f->bits; f->words = s->slot_mode; f->sides = s->slot_mask;
  f->late = s->bit_shift; f->first = s->ws_pol; f->width = (int)s->ws_width; f->pdm = f->raw = f->old = false;
#if SOC_I2S_HW_VERSION_2
  f->end = !s->left_align; f->big = s->big_endian; f->reversed = s->bit_order_lsb;
#endif
}
static inline void simI2sClock(simI2sFormat *f, const i2s_std_clk_config_t *c) { f->rate = c->sample_rate_hz; f->multiple = (int)c->mclk_multiple; }
static inline void simI2sPins(simI2sFormat *f, const i2s_std_gpio_config_t *g) { f->clk = g->bclk; f->ws = g->ws; f->out = g->dout; f->in = g->din; f->mclk = g->mclk; f->inverted = g->invert_flags.ws_inv != 0; }
static inline esp_err_t i2s_channel_init_std_mode(i2s_chan_handle_t channel, const i2s_std_config_t *c) {
  if (!channel || !c) return ESP_ERR_INVALID_ARG;
  simI2sFormat f = simI2sNow(channel);
  simI2sClock(&f, &c->clk_cfg); simI2sSlot(&f, &c->slot_cfg); simI2sPins(&f, &c->gpio_cfg);
  return simI2sInit(channel, &f, false);
}
static inline esp_err_t i2s_channel_reconfig_std_clock(i2s_chan_handle_t channel, const i2s_std_clk_config_t *c) { if (!channel || !c) return ESP_ERR_INVALID_ARG; simI2sFormat f = simI2sNow(channel); simI2sClock(&f, c); return simI2sInit(channel, &f, true); }
static inline esp_err_t i2s_channel_reconfig_std_slot(i2s_chan_handle_t channel, const i2s_std_slot_config_t *c) { if (!channel || !c) return ESP_ERR_INVALID_ARG; simI2sFormat f = simI2sNow(channel); simI2sSlot(&f, c); return simI2sInit(channel, &f, true); }
static inline esp_err_t i2s_channel_reconfig_std_gpio(i2s_chan_handle_t channel, const i2s_std_gpio_config_t *c) { if (!channel || !c) return ESP_ERR_INVALID_ARG; simI2sFormat f = simI2sNow(channel); simI2sPins(&f, c); return simI2sInit(channel, &f, true); }
