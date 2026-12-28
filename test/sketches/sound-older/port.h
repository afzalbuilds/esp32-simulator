// The older driver of the ESP-IDF
#pragma once
#include <Arduino.h>
#include "driver/i2s.h"

bool isOn = false;
void soundOff() { if (isOn) i2s_driver_uninstall(I2S_NUM_0); isOn = false; }
bool soundOn(int rate, int bits, int words, int sides) {
  i2s_config_t c = {};
  c.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_TX | I2S_MODE_RX);
  c.sample_rate = rate;
  c.bits_per_sample = (i2s_bits_per_sample_t)bits;
  c.channel_format = words == 1 ? (sides == 2 ? I2S_CHANNEL_FMT_ONLY_RIGHT : I2S_CHANNEL_FMT_ONLY_LEFT) : sides == 3 ? I2S_CHANNEL_FMT_RIGHT_LEFT : sides == 2 ? I2S_CHANNEL_FMT_ALL_RIGHT : I2S_CHANNEL_FMT_ALL_LEFT;
  c.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  c.dma_buf_count = 6;
  c.dma_buf_len = 240;
  c.tx_desc_auto_clear = true;
  if (bits == 24) c.mclk_multiple = I2S_MCLK_MULTIPLE_384;
  isOn = i2s_driver_install(I2S_NUM_0, &c, 0, NULL) == ESP_OK;
  const i2s_pin_config_t pins = { .mck_io_num = I2S_PIN_NO_CHANGE, .bck_io_num = 4, .ws_io_num = 5, .data_out_num = 18, .data_in_num = 19 };
  return isOn && i2s_set_pin(I2S_NUM_0, &pins) == ESP_OK;
}
size_t soundOut(const uint8_t *data, size_t size) { size_t n = 0; i2s_write(I2S_NUM_0, data, size, &n, 500); return n; }
size_t soundIn(uint8_t *data, size_t size) { size_t n = 0; i2s_read(I2S_NUM_0, data, size, &n, 0); return n; }
