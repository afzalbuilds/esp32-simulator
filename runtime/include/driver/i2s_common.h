// Sound over I2S, as the ESP-IDF has it since version 5. ESP_I2S.h is the easier way to the same thing. The older driver is in driver/i2s.h.
#pragma once
#include "driver/gpio.h"
#include "driver/i2s_types.h"
#include "esp_err.h"

#define I2S_GPIO_UNUSED GPIO_NUM_NC
#define I2S_CHANNEL_DEFAULT_CONFIG(port, port_role) { .id = port, .role = port_role, .dma_desc_num = 6, .dma_frame_num = 240, .auto_clear_after_cb = false, .auto_clear_before_cb = false, .allow_pd = false, .intr_priority = 0 }

/** The buffers of a channel. The chip goes around in them, whether the sketch is fast enough or not. auto_clear: silence, when the sketch is too slow. Else the old sound comes again. */
typedef struct {
  i2s_port_t id; i2s_role_t role; uint32_t dma_desc_num, dma_frame_num;
  union { bool auto_clear, auto_clear_after_cb; };
  bool auto_clear_before_cb, allow_pd; int intr_priority;
} i2s_chan_config_t;
typedef struct { i2s_isr_callback_t on_recv, on_recv_q_ovf, on_sent, on_send_q_ovf; } i2s_event_callbacks_t;
typedef struct {
  i2s_port_t id; i2s_role_t role; i2s_dir_t dir; i2s_comm_mode_t mode; bool is_enabled; i2s_chan_handle_t pair_chan;
  uint32_t total_dma_buf_size; i2s_clock_src_t clk_src; uint32_t sclk_hz, mclk_hz, bclk_hz; const void *mode_cfg;
} i2s_chan_info_t;

/** What the headers for the two formats tell the driver of the simulator. It is the same for all chips, their own structures are not. */
typedef struct {
  uint32_t rate; int bits, slot, words, sides;   // slot: bits on the wire for each side. words: numbers of the sketch for each step, 1 or 2. sides: 1 left, 2 right, 3 both
  bool pdm, raw, late, first; int clk, ws, out, in, mclk;   // late: the data come one clock after WS (Philips). first: WS begins with HIGH. Pins that are not used: -1
  int width, multiple; bool old;   // width: clocks until WS changes, 0 is after one side. multiple: MCLK is so many times the rate, 0 is any. old: from driver/i2s.h
  bool inverted, end, big, reversed;   // inverted: the pin gives the opposite of WS. end: a number is at the end of a longer side. big, reversed: its bytes or its bits are in the other order
} simI2sFormat;

#ifdef __cplusplus
extern "C" {
#endif
esp_err_t i2s_new_channel(const i2s_chan_config_t *config, i2s_chan_handle_t *tx, i2s_chan_handle_t *rx);
esp_err_t i2s_del_channel(i2s_chan_handle_t channel);
esp_err_t i2s_channel_get_info(i2s_chan_handle_t channel, i2s_chan_info_t *info);
esp_err_t i2s_channel_enable(i2s_chan_handle_t channel);
esp_err_t i2s_channel_disable(i2s_chan_handle_t channel);
esp_err_t i2s_channel_write(i2s_chan_handle_t channel, const void *data, size_t size, size_t *written, uint32_t timeout_ms);
esp_err_t i2s_channel_read(i2s_chan_handle_t channel, void *data, size_t size, size_t *read, uint32_t timeout_ms);
esp_err_t i2s_channel_preload_data(i2s_chan_handle_t channel, const void *data, size_t size, size_t *loaded);
esp_err_t i2s_channel_register_event_callback(i2s_chan_handle_t channel, const i2s_event_callbacks_t *callbacks, void *user);
esp_err_t simI2sInit(i2s_chan_handle_t channel, const simI2sFormat *format, bool again);   // again: only the clock, the format or the pins change
simI2sFormat simI2sNow(i2s_chan_handle_t channel);
esp_err_t simI2sOpen(const i2s_chan_config_t *config, i2s_chan_handle_t *tx, i2s_chan_handle_t *rx, bool old);   // i2s_new_channel() for both drivers
void simI2sWires(i2s_chan_handle_t channel, const simI2sFormat *pins);   // the older driver can change the pins of a running channel
int simI2sBytes(i2s_chan_handle_t channel);                              // the size of one buffer
void simI2sEmpty(i2s_chan_handle_t channel);                             // silence in all buffers
bool simI2sLate(i2s_chan_handle_t channel);                              // all buffers are finished, and the sketch did not take one of them
#ifdef __cplusplus
}
#endif
