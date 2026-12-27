// As in the Arduino IDE with "Core Debug Level: None": only errors of ESP_LOGE appear.
#pragma once
#include <stdint.h>
typedef enum { ESP_LOG_NONE, ESP_LOG_ERROR, ESP_LOG_WARN, ESP_LOG_INFO, ESP_LOG_DEBUG, ESP_LOG_VERBOSE } esp_log_level_t;
#ifdef __cplusplus
extern "C" {
#endif
void esp_log_level_set(const char *tag, esp_log_level_t level);
void simLog(char level, const char *tag, const char *format, ...) __attribute__((format(printf, 3, 4)));
#ifdef __cplusplus
}
#endif
#define ESP_LOGE(tag, ...) simLog('E', tag, __VA_ARGS__)
#define ESP_LOGW(tag, ...) do { if (0) simLog('W', tag, __VA_ARGS__); } while (0)
#define ESP_LOGI(tag, ...) do { if (0) simLog('I', tag, __VA_ARGS__); } while (0)
#define ESP_LOGD(tag, ...) do { if (0) simLog('D', tag, __VA_ARGS__); } while (0)
#define ESP_LOGV(tag, ...) do { if (0) simLog('V', tag, __VA_ARGS__); } while (0)
