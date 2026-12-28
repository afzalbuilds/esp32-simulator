// Names and numbers of the Wi-Fi driver. Only a small part of the driver itself is simulated, see esp_wifi.h.
#pragma once
#include <stdbool.h>
#include <stdint.h>
#include "esp_event_base.h"
#include "esp_interface.h"

typedef enum { WIFI_MODE_NULL = 0, WIFI_MODE_STA, WIFI_MODE_AP, WIFI_MODE_APSTA, WIFI_MODE_MAX } wifi_mode_t;
typedef enum { WIFI_IF_STA = ESP_IF_WIFI_STA, WIFI_IF_AP = ESP_IF_WIFI_AP, WIFI_IF_MAX } wifi_interface_t;
typedef enum { WIFI_COUNTRY_POLICY_AUTO, WIFI_COUNTRY_POLICY_MANUAL } wifi_country_policy_t;
typedef struct { char cc[3]; uint8_t schan, nchan; int8_t max_tx_power; wifi_country_policy_t policy; } wifi_country_t;
typedef enum {
  WIFI_AUTH_OPEN = 0, WIFI_AUTH_WEP, WIFI_AUTH_WPA_PSK, WIFI_AUTH_WPA2_PSK, WIFI_AUTH_WPA_WPA2_PSK, WIFI_AUTH_ENTERPRISE, WIFI_AUTH_WPA2_ENTERPRISE = WIFI_AUTH_ENTERPRISE,
  WIFI_AUTH_WPA3_PSK, WIFI_AUTH_WPA2_WPA3_PSK, WIFI_AUTH_WAPI_PSK, WIFI_AUTH_OWE, WIFI_AUTH_MAX
} wifi_auth_mode_t;
typedef enum {
  WIFI_REASON_UNSPECIFIED = 1, WIFI_REASON_AUTH_EXPIRE = 2, WIFI_REASON_AUTH_LEAVE = 3, WIFI_REASON_ASSOC_EXPIRE = 4, WIFI_REASON_ASSOC_TOOMANY = 5, WIFI_REASON_NOT_AUTHED = 6,
  WIFI_REASON_NOT_ASSOCED = 7, WIFI_REASON_ASSOC_LEAVE = 8, WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT = 15, WIFI_REASON_STA_LEAVING = 36, WIFI_REASON_BEACON_TIMEOUT = 200, WIFI_REASON_NO_AP_FOUND = 201,
  WIFI_REASON_AUTH_FAIL = 202, WIFI_REASON_ASSOC_FAIL = 203, WIFI_REASON_HANDSHAKE_TIMEOUT = 204, WIFI_REASON_CONNECTION_FAIL = 205, WIFI_REASON_AP_TSF_RESET = 206, WIFI_REASON_ROAMING = 207
} wifi_err_reason_t;
typedef enum { WIFI_SECOND_CHAN_NONE = 0, WIFI_SECOND_CHAN_ABOVE, WIFI_SECOND_CHAN_BELOW } wifi_second_chan_t;
typedef enum { WIFI_CIPHER_TYPE_NONE = 0, WIFI_CIPHER_TYPE_WEP40, WIFI_CIPHER_TYPE_WEP104, WIFI_CIPHER_TYPE_TKIP, WIFI_CIPHER_TYPE_CCMP, WIFI_CIPHER_TYPE_TKIP_CCMP, WIFI_CIPHER_TYPE_UNKNOWN } wifi_cipher_type_t;
typedef enum { WIFI_BW_HT20 = 1, WIFI_BW_HT40 = 2 } wifi_bandwidth_t;
typedef enum { WIFI_PS_NONE, WIFI_PS_MIN_MODEM, WIFI_PS_MAX_MODEM } wifi_ps_type_t;
typedef enum { WIFI_STORAGE_FLASH, WIFI_STORAGE_RAM } wifi_storage_t;
typedef enum { WIFI_FAST_SCAN = 0, WIFI_ALL_CHANNEL_SCAN } wifi_scan_method_t;
typedef enum { WIFI_CONNECT_AP_BY_SIGNAL = 0, WIFI_CONNECT_AP_BY_SECURITY } wifi_sort_method_t;
typedef enum { WIFI_PHY_RATE_1M_L = 0, WIFI_PHY_RATE_2M_L, WIFI_PHY_RATE_5M_L, WIFI_PHY_RATE_11M_L, WIFI_PHY_RATE_LORA_250K = 41, WIFI_PHY_RATE_LORA_500K = 42 } wifi_phy_rate_t;
#define WIFI_PROTOCOL_11B 0x1
#define WIFI_PROTOCOL_11G 0x2
#define WIFI_PROTOCOL_11N 0x4
#define WIFI_PROTOCOL_LR 0x8

typedef struct { int8_t rssi; wifi_auth_mode_t authmode; uint8_t rssi_5g_adjustment; } wifi_scan_threshold_t;
typedef struct { bool capable, required; } wifi_pmf_config_t;
typedef struct { uint8_t ssid[32], password[64]; uint8_t ssid_len, channel; wifi_auth_mode_t authmode; uint8_t ssid_hidden, max_connection; uint16_t beacon_interval; wifi_cipher_type_t pairwise_cipher; bool ftm_responder; } wifi_ap_config_t;
typedef struct { uint8_t ssid[32], password[64]; wifi_scan_method_t scan_method; bool bssid_set; uint8_t bssid[6]; uint8_t channel; uint16_t listen_interval; wifi_sort_method_t sort_method; wifi_scan_threshold_t threshold; wifi_pmf_config_t pmf_cfg; } wifi_sta_config_t;
typedef union { wifi_ap_config_t ap; wifi_sta_config_t sta; } wifi_config_t;
typedef struct { uint8_t bssid[6], ssid[33], primary; wifi_second_chan_t second; int8_t rssi; wifi_auth_mode_t authmode; wifi_cipher_type_t pairwise_cipher, group_cipher; wifi_country_t country; } wifi_ap_record_t;
typedef struct { uint8_t mac[6]; int8_t rssi; } wifi_sta_info_t;
typedef struct { wifi_sta_info_t sta[10]; int num; } wifi_sta_list_t;
typedef struct { signed rssi; unsigned channel; uint32_t timestamp; unsigned sig_len; } wifi_pkt_rx_ctrl_t;

typedef struct { uint32_t status; uint8_t number, scan_id; } wifi_event_sta_scan_done_t;
typedef struct { uint8_t ssid[32], ssid_len, bssid[6], channel; wifi_auth_mode_t authmode; uint16_t aid; } wifi_event_sta_connected_t;
typedef struct { uint8_t ssid[32], ssid_len, bssid[6], reason; int8_t rssi; } wifi_event_sta_disconnected_t;
typedef struct { wifi_auth_mode_t old_mode, new_mode; } wifi_event_sta_authmode_change_t;
typedef struct { uint8_t mac[6], aid; bool is_mesh_child; } wifi_event_ap_staconnected_t;
typedef struct { uint8_t mac[6], aid; bool is_mesh_child; uint16_t reason; } wifi_event_ap_stadisconnected_t;
typedef struct { int rssi; uint8_t mac[6]; } wifi_event_ap_probe_req_rx_t;
