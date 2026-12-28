// The newer driver of the ESP-IDF
#pragma once
#include <Arduino.h>
#include "driver/i2s_std.h"

i2s_chan_handle_t tx, rx;
void soundOff() {
  if (tx) { i2s_channel_disable(tx); i2s_channel_disable(rx); i2s_del_channel(tx); i2s_del_channel(rx); }
  tx = rx = nullptr;
}
bool soundOn(int rate, int bits, int words, int sides) {
  i2s_chan_config_t channel = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  channel.auto_clear = true;
  if (i2s_new_channel(&channel, &tx, &rx) != ESP_OK) return false;
  i2s_std_config_t c = {
    .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG((uint32_t)rate),
    .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG((i2s_data_bit_width_t)bits, (i2s_slot_mode_t)words),
    .gpio_cfg = { .mclk = I2S_GPIO_UNUSED, .bclk = GPIO_NUM_4, .ws = GPIO_NUM_5, .dout = GPIO_NUM_18, .din = GPIO_NUM_19, .invert_flags = {} }
  };
  c.slot_cfg.slot_mask = (i2s_std_slot_mask_t)sides;
  if (bits == 24) c.clk_cfg.mclk_multiple = I2S_MCLK_MULTIPLE_384;
  return i2s_channel_init_std_mode(tx, &c) == ESP_OK && i2s_channel_init_std_mode(rx, &c) == ESP_OK && i2s_channel_enable(tx) == ESP_OK && i2s_channel_enable(rx) == ESP_OK;
}
size_t soundOut(const uint8_t *data, size_t size) { size_t n = 0; i2s_channel_write(tx, data, size, &n, 500); return n; }
size_t soundIn(uint8_t *data, size_t size) { size_t n = 0; i2s_channel_read(rx, data, size, &n, 0); return n; }
