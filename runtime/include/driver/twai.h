// The CAN bus, as nearly all sketches for the ESP32 use it. Espressif calls it TWAI.
// The names and what they do are those of the ESP-IDF. The work is in runtime/src/twai.cpp, and the bus itself in server/can.mjs.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "driver/gpio.h"
#include "esp_err.h"
#include "esp_intr_alloc.h"
#include "freertos/FreeRTOS.h"
#include "hal/twai_types.h"

/** News of the controller. The sketch chooses which of them twai_read_alerts() tells. */
#define TWAI_ALERT_TX_IDLE 0x00000001            // nothing more to send
#define TWAI_ALERT_TX_SUCCESS 0x00000002         // sent, and another device has confirmed it
#define TWAI_ALERT_RX_DATA 0x00000004            // a frame came
#define TWAI_ALERT_BELOW_ERR_WARN 0x00000008     // both error counters are below 96 again
#define TWAI_ALERT_ERR_ACTIVE 0x00000010         // both error counters are below 128 again
#define TWAI_ALERT_RECOVERY_IN_PROGRESS 0x00000020
#define TWAI_ALERT_BUS_RECOVERED 0x00000040
#define TWAI_ALERT_ARB_LOST 0x00000080           // a more important frame went first
#define TWAI_ALERT_ABOVE_ERR_WARN 0x00000100     // an error counter has reached 96
#define TWAI_ALERT_BUS_ERROR 0x00000200          // a frame went wrong
#define TWAI_ALERT_TX_FAILED 0x00000400          // a frame with only one try got lost
#define TWAI_ALERT_RX_QUEUE_FULL 0x00000800      // a frame came, but the sketch did not read the others
#define TWAI_ALERT_ERR_PASS 0x00001000           // an error counter has reached 128
#define TWAI_ALERT_BUS_OFF 0x00002000            // too many errors: the controller has left the bus
#define TWAI_ALERT_RX_FIFO_OVERRUN 0x00004000
#define TWAI_ALERT_TX_RETRIED 0x00008000
#define TWAI_ALERT_PERIPH_RESET 0x00010000
#define TWAI_ALERT_ALL 0x0001FFFF
#define TWAI_ALERT_NONE 0x00000000
#define TWAI_ALERT_AND_LOG 0x00020000

#define TWAI_IO_UNUSED ((gpio_num_t)-1)

typedef struct twai_obj_t *twai_handle_t;
typedef enum { TWAI_STATE_STOPPED, TWAI_STATE_RUNNING, TWAI_STATE_BUS_OFF, TWAI_STATE_RECOVERING } twai_state_t;
typedef struct {
  int controller_id;
  twai_mode_t mode;
  gpio_num_t tx_io, rx_io, clkout_io, bus_off_io;
  uint32_t tx_queue_len, rx_queue_len, alerts_enabled, clkout_divider;
  int intr_flags;
  struct { uint32_t sleep_allow_pd; } general_flags;
} twai_general_config_t;
typedef struct {
  twai_state_t state;
  uint32_t msgs_to_tx, msgs_to_rx, tx_error_counter, rx_error_counter, tx_failed_count, rx_missed_count, rx_overrun_count, arb_lost_count, bus_error_count;
} twai_status_info_t;

#define TWAI_GENERAL_CONFIG_DEFAULT_V2(controller, tx, rx, how) {.controller_id = controller, .mode = how, .tx_io = tx, .rx_io = rx, .clkout_io = TWAI_IO_UNUSED, .bus_off_io = TWAI_IO_UNUSED, \
  .tx_queue_len = 5, .rx_queue_len = 5, .alerts_enabled = TWAI_ALERT_NONE, .clkout_divider = 0, .intr_flags = ESP_INTR_FLAG_LEVEL1, .general_flags = {0}}
#define TWAI_GENERAL_CONFIG_DEFAULT(tx, rx, how) TWAI_GENERAL_CONFIG_DEFAULT_V2(0, tx, rx, how)

#ifdef __cplusplus
extern "C" {
#endif
esp_err_t twai_driver_install(const twai_general_config_t *general, const twai_timing_config_t *timing, const twai_filter_config_t *filter);
esp_err_t twai_driver_uninstall(void);
esp_err_t twai_start(void);
esp_err_t twai_stop(void);
esp_err_t twai_transmit(const twai_message_t *message, TickType_t ticks);
esp_err_t twai_receive(twai_message_t *message, TickType_t ticks);
esp_err_t twai_read_alerts(uint32_t *alerts, TickType_t ticks);
esp_err_t twai_reconfigure_alerts(uint32_t alerts, uint32_t *before);
esp_err_t twai_initiate_recovery(void);
esp_err_t twai_get_status_info(twai_status_info_t *info);
esp_err_t twai_clear_transmit_queue(void);
esp_err_t twai_clear_receive_queue(void);
// The same for a chip with two controllers (ESP32-C6)
esp_err_t twai_driver_install_v2(const twai_general_config_t *general, const twai_timing_config_t *timing, const twai_filter_config_t *filter, twai_handle_t *handle);
esp_err_t twai_driver_uninstall_v2(twai_handle_t handle);
esp_err_t twai_start_v2(twai_handle_t handle);
esp_err_t twai_stop_v2(twai_handle_t handle);
esp_err_t twai_transmit_v2(twai_handle_t handle, const twai_message_t *message, TickType_t ticks);
esp_err_t twai_receive_v2(twai_handle_t handle, twai_message_t *message, TickType_t ticks);
esp_err_t twai_read_alerts_v2(twai_handle_t handle, uint32_t *alerts, TickType_t ticks);
esp_err_t twai_reconfigure_alerts_v2(twai_handle_t handle, uint32_t alerts, uint32_t *before);
esp_err_t twai_initiate_recovery_v2(twai_handle_t handle);
esp_err_t twai_get_status_info_v2(twai_handle_t handle, twai_status_info_t *info);
esp_err_t twai_clear_transmit_queue_v2(twai_handle_t handle);
esp_err_t twai_clear_receive_queue_v2(twai_handle_t handle);
#ifdef __cplusplus
}
#endif
