// Sound over I2S, the older driver. Many tutorials use it. The ESP32 package 3.x still has it, package 4.0 does not. ESP_I2S.h is the newer and easier way.
// The names and what they do are those of the ESP-IDF. The work is in runtime/src/i2s_old.cpp.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "driver/gpio.h"
#include "driver/i2s_types.h"
#include "esp_err.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/semphr.h"

#define I2S_PIN_NO_CHANGE (-1)   // for a pin that is not used

typedef enum { I2S_BITS_PER_SAMPLE_8BIT = 8, I2S_BITS_PER_SAMPLE_16BIT = 16, I2S_BITS_PER_SAMPLE_24BIT = 24, I2S_BITS_PER_SAMPLE_32BIT = 32 } i2s_bits_per_sample_t;
typedef enum { I2S_BITS_PER_CHAN_DEFAULT = 0, I2S_BITS_PER_CHAN_8BIT = 8, I2S_BITS_PER_CHAN_16BIT = 16, I2S_BITS_PER_CHAN_24BIT = 24, I2S_BITS_PER_CHAN_32BIT = 32 } i2s_bits_per_chan_t;   // DEFAULT: as wide as the numbers
typedef enum { I2S_CHANNEL_MONO = 1, I2S_CHANNEL_STEREO = 2,
#if SOC_I2S_SUPPORTS_TDM
  I2S_TDM_ACTIVE_CH0 = 1 << 16, I2S_TDM_ACTIVE_CH1 = 1 << 17, I2S_TDM_ACTIVE_CH2 = 1 << 18, I2S_TDM_ACTIVE_CH3 = 1 << 19, I2S_TDM_ACTIVE_CH4 = 1 << 20, I2S_TDM_ACTIVE_CH5 = 1 << 21, I2S_TDM_ACTIVE_CH6 = 1 << 22, I2S_TDM_ACTIVE_CH7 = 1 << 23,
  I2S_TDM_ACTIVE_CH8 = 1 << 24, I2S_TDM_ACTIVE_CH9 = 1 << 25, I2S_TDM_ACTIVE_CH10 = 1 << 26, I2S_TDM_ACTIVE_CH11 = 1 << 27, I2S_TDM_ACTIVE_CH12 = 1 << 28, I2S_TDM_ACTIVE_CH13 = 1 << 29, I2S_TDM_ACTIVE_CH14 = 1 << 30,
#endif
} i2s_channel_t;
/** STAND_I2S is the format of Philips. Amplifiers and microphones with I2S use it. */
typedef enum { I2S_COMM_FORMAT_STAND_I2S = 1, I2S_COMM_FORMAT_STAND_MSB = 2, I2S_COMM_FORMAT_STAND_PCM_SHORT = 4, I2S_COMM_FORMAT_STAND_PCM_LONG = 12, I2S_COMM_FORMAT_STAND_MAX,
  I2S_COMM_FORMAT_I2S = 1, I2S_COMM_FORMAT_I2S_MSB = 1, I2S_COMM_FORMAT_I2S_LSB = 2, I2S_COMM_FORMAT_PCM = 4, I2S_COMM_FORMAT_PCM_SHORT = 4, I2S_COMM_FORMAT_PCM_LONG = 8 } i2s_comm_format_t;   // the second row: names of older versions
/** RIGHT_LEFT: the sketch has two numbers for each step. The ALL words also have two and use one of them. The ONLY words have one. */
typedef enum { I2S_CHANNEL_FMT_RIGHT_LEFT, I2S_CHANNEL_FMT_ALL_RIGHT, I2S_CHANNEL_FMT_ALL_LEFT, I2S_CHANNEL_FMT_ONLY_RIGHT, I2S_CHANNEL_FMT_ONLY_LEFT,
#if SOC_I2S_SUPPORTS_TDM
  I2S_CHANNEL_FMT_MULTIPLE,
#endif
} i2s_channel_fmt_t;
typedef enum { I2S_MODE_MASTER = 1, I2S_MODE_SLAVE = 2, I2S_MODE_TX = 4, I2S_MODE_RX = 8,
#if SOC_I2S_SUPPORTS_DAC
  I2S_MODE_DAC_BUILT_IN = 16,
#endif
#if SOC_I2S_SUPPORTS_ADC
  I2S_MODE_ADC_BUILT_IN = 32,
#endif
  I2S_MODE_PDM = 64 } i2s_mode_t;

typedef struct {
  i2s_mode_t mode; uint32_t sample_rate; i2s_bits_per_sample_t bits_per_sample; i2s_channel_fmt_t channel_format; i2s_comm_format_t communication_format; int intr_alloc_flags;
  union { int dma_desc_num, dma_buf_count; };   // so many buffers: 2 to 128
  union { int dma_frame_num, dma_buf_len; };    // so many steps in each: 8 to 1024
  bool use_apll, tx_desc_auto_clear; int fixed_mclk; i2s_mclk_multiple_t mclk_multiple; i2s_bits_per_chan_t bits_per_chan;
#if SOC_I2S_SUPPORTS_TDM
  i2s_channel_t chan_mask; uint32_t total_chan; bool left_align, big_edin, bit_order_msb, skip_msk;
#endif
} i2s_driver_config_t;
typedef i2s_driver_config_t i2s_config_t;
typedef struct { int mck_io_num, bck_io_num, ws_io_num, data_out_num, data_in_num; } i2s_pin_config_t;

typedef enum { I2S_EVENT_DMA_ERROR, I2S_EVENT_TX_DONE, I2S_EVENT_RX_DONE, I2S_EVENT_TX_Q_OVF, I2S_EVENT_RX_Q_OVF, I2S_EVENT_MAX } i2s_event_type_t;
typedef struct { i2s_event_type_t type; size_t size; } i2s_event_t;
typedef void *i2s_isr_handle_t;
#if SOC_I2S_SUPPORTS_PDM_TX
#define I2S_PDM_DEFAULT_UPSAMPLE_CONFIG(rate) { .sample_rate = rate, .fp = 960, .fs = (rate) / 100 }
typedef struct { int sample_rate, fp, fs; } i2s_pdm_tx_upsample_cfg_t;
#endif
#if SOC_I2S_SUPPORTS_DAC
typedef enum { I2S_DAC_CHANNEL_DISABLE = 0, I2S_DAC_CHANNEL_RIGHT_EN = 1, I2S_DAC_CHANNEL_LEFT_EN = 2, I2S_DAC_CHANNEL_BOTH_EN = 3, I2S_DAC_CHANNEL_MAX } i2s_dac_mode_t;
#endif

/** The settings again. The structure of the sketch is not the same on every chip, this one is. */
typedef struct { int mode, bits, sides, format, count, length, multiple, slot; uint32_t rate; bool clear, start, big, reversed; } simI2sOld;

#ifdef __cplusplus
extern "C" {
#endif
esp_err_t simI2sInstall(i2s_port_t port, const simI2sOld *settings, int places, void *queue);
esp_err_t i2s_driver_uninstall(i2s_port_t port);
esp_err_t i2s_set_pin(i2s_port_t port, const i2s_pin_config_t *pins);
esp_err_t i2s_write(i2s_port_t port, const void *data, size_t size, size_t *written, TickType_t wait);   // when the time is over, it returns ESP_OK with fewer bytes
esp_err_t i2s_write_expand(i2s_port_t port, const void *data, size_t size, size_t from_bits, size_t to_bits, size_t *written, TickType_t wait);
esp_err_t i2s_read(i2s_port_t port, void *data, size_t size, size_t *read, TickType_t wait);
esp_err_t i2s_set_sample_rates(i2s_port_t port, uint32_t rate);
esp_err_t i2s_set_clk(i2s_port_t port, uint32_t rate, uint32_t bits, i2s_channel_t channels);
float i2s_get_clk(i2s_port_t port);
esp_err_t i2s_start(i2s_port_t port);
esp_err_t i2s_stop(i2s_port_t port);
esp_err_t i2s_zero_dma_buffer(i2s_port_t port);
#if SOC_I2S_SUPPORTS_PDM_RX
esp_err_t i2s_set_pdm_rx_down_sample(i2s_port_t port, i2s_pdm_dsr_t down);
#endif
#if SOC_I2S_SUPPORTS_PDM_TX
esp_err_t i2s_set_pdm_tx_up_sample(i2s_port_t port, const i2s_pdm_tx_upsample_cfg_t *up);
#endif
#if SOC_I2S_SUPPORTS_DAC
esp_err_t i2s_set_dac_mode(i2s_dac_mode_t mode);
#endif
#ifdef __cplusplus
}
#endif
/** Starts the port at once. queue: the place for a queue with i2s_event_t in it, or NULL. */
static inline esp_err_t i2s_driver_install(i2s_port_t port, const i2s_config_t *c, int places, void *queue) {
  if (!c) return ESP_ERR_INVALID_ARG;
  simI2sOld s = {(int)c->mode, (int)c->bits_per_sample, (int)c->channel_format, (int)c->communication_format, c->dma_buf_count, c->dma_buf_len, (int)c->mclk_multiple, (int)c->bits_per_chan, c->sample_rate, c->tx_desc_auto_clear, false, false, false};
#if SOC_I2S_SUPPORTS_TDM
  s.start = c->left_align; s.big = c->big_edin; s.reversed = c->bit_order_msb;   // whatever its name says: the last bit goes first then
#endif
  return simI2sInstall(port, &s, places, queue);
}
