// Names that sketches use together with Bluetooth. The classes are in BLEDevice.h and BluetoothSerial.h.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "esp_err.h"
#define ESP_BD_ADDR_LEN 6
typedef uint8_t esp_bd_addr_t[ESP_BD_ADDR_LEN];
typedef enum { ESP_BT_STATUS_SUCCESS, ESP_BT_STATUS_FAIL } esp_bt_status_t;
typedef enum { BLE_ADDR_TYPE_PUBLIC, BLE_ADDR_TYPE_RANDOM, BLE_ADDR_TYPE_RPA_PUBLIC, BLE_ADDR_TYPE_RPA_RANDOM } esp_ble_addr_type_t;
typedef enum { ESP_PWR_LVL_N12, ESP_PWR_LVL_N9, ESP_PWR_LVL_N6, ESP_PWR_LVL_N3, ESP_PWR_LVL_N0, ESP_PWR_LVL_P3, ESP_PWR_LVL_P6, ESP_PWR_LVL_P9 } esp_power_level_t;
typedef enum { ESP_BLE_PWR_TYPE_ADV = 9, ESP_BLE_PWR_TYPE_SCAN, ESP_BLE_PWR_TYPE_DEFAULT } esp_ble_power_type_t;
typedef uint16_t esp_gatt_char_prop_t;
typedef uint16_t esp_gatt_perm_t;
#define ESP_GATT_PERM_READ (1 << 0)
#define ESP_GATT_PERM_READ_ENCRYPTED (1 << 1)
#define ESP_GATT_PERM_READ_ENC_MITM (1 << 2)
#define ESP_GATT_PERM_WRITE (1 << 4)
#define ESP_GATT_PERM_WRITE_ENCRYPTED (1 << 5)
#define ESP_GATT_PERM_WRITE_ENC_MITM (1 << 6)
#ifdef __cplusplus
extern "C" {
#endif
const uint8_t *esp_bt_dev_get_address(void);
esp_err_t esp_bt_dev_set_device_name(const char *name);
/** For BluetoothSerial::register_callback(). */
typedef enum { ESP_SPP_INIT_EVT = 0, ESP_SPP_UNINIT_EVT = 1, ESP_SPP_OPEN_EVT = 26, ESP_SPP_CLOSE_EVT = 27, ESP_SPP_START_EVT = 28, ESP_SPP_DATA_IND_EVT = 30, ESP_SPP_WRITE_EVT = 33, ESP_SPP_SRV_OPEN_EVT = 34 } esp_spp_cb_event_t;
typedef union {
  struct { int status; uint32_t handle, fd; esp_bd_addr_t rem_bda; } open;
  struct { int status; uint32_t handle, new_listen_handle; int fd; esp_bd_addr_t rem_bda; } srv_open;
  struct { int status; uint32_t port_status, handle; bool async; } close;
  struct { int status; uint32_t handle; uint16_t len; uint8_t *data; } data_ind;
  struct { int status; uint32_t handle; int len; bool cong; } write;
} esp_spp_cb_param_t;
typedef void (*esp_spp_cb_t)(esp_spp_cb_event_t event, esp_spp_cb_param_t *param);
#ifdef __cplusplus
}
#endif
