/** Functions of the firmware where the chip stops for a moment, because it cannot see in another way what the program wants. The numbers are those of saw()
 *  in host.h. 32 and more: functions of the driver of the wireless chip, see wifi.mjs. 0: only the place is of interest. */
export const WATCHED = { i2c_read_blocking_until: 1, i2c_read_blocking: 1, i2c_read_burst_blocking: 1, i2c_read_timeout_per_char_us: 1, _Z6_probeihhi: 2, _ZN9SerialUSB5writeEPKhj: 3, __wrap_cyw43_arch_gpio_put: 4, cyw43_arch_gpio_put: 4,
  cyw43_ll_bus_init: 32, cyw43_ll_deinit: 33, cyw43_ll_bus_sleep: 34, cyw43_ll_process_packets: 35, cyw43_ll_ioctl: 36, cyw43_ll_send_ethernet: 37, cyw43_ll_wifi_on: 38, cyw43_ll_wifi_pm: 39, cyw43_ll_wifi_get_pm: 40, cyw43_ll_wifi_scan: 41, cyw43_ll_wifi_join: 42,
  cyw43_ll_wifi_set_wpa_auth: 43, cyw43_ll_wifi_rejoin: 44, cyw43_ll_wifi_get_bssid: 45, cyw43_ll_wifi_ap_init: 46, cyw43_ll_wifi_ap_set_up: 47, cyw43_ll_wifi_ap_get_stas: 48, cyw43_ll_gpio_set: 49, cyw43_ll_gpio_get: 50, cyw43_ll_wifi_get_mac: 51,
  cyw43_ll_wifi_update_multicast_filter: 52, cyw43_ll_has_work: 53, cyw43_ll_bt_has_work: 54, cyw43_btbus_init: 55,
  cyw43_state: 0, cyw43_spi_gpio_setup: 0, cyw43_spi_reset: 0, cyw43_cb_process_async_event: 0, __wrap_cyw43_cb_process_ethernet: 0, tcp_listen_pcbs: 0, netif_list: 0, ip6_input: 0 };
