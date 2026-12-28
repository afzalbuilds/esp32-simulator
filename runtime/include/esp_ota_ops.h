#pragma once
#include "esp_partition.h"
inline const esp_partition_t *esp_ota_get_running_partition() { static const esp_partition_t p = {ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_APP_OTA_0, 0x10000, 0x140000, 4096, "app0", false, false}; return &p; }
inline const esp_partition_t *esp_ota_get_boot_partition() { return esp_ota_get_running_partition(); }
inline const esp_partition_t *esp_ota_get_next_update_partition(const esp_partition_t *) { static const esp_partition_t p = {ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_APP_OTA_1, 0x150000, 0x140000, 4096, "app1", false, false}; return &p; }
