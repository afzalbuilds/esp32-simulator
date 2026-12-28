// The time from the internet, with more questions than configTime() answers.
#pragma once
#include <stdint.h>
#include <sys/time.h>
#include <time.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef enum { SNTP_SYNC_STATUS_RESET, SNTP_SYNC_STATUS_COMPLETED, SNTP_SYNC_STATUS_IN_PROGRESS } sntp_sync_status_t;
typedef enum { SNTP_SYNC_MODE_IMMED, SNTP_SYNC_MODE_SMOOTH } sntp_sync_mode_t;
typedef enum { ESP_SNTP_OPMODE_POLL, ESP_SNTP_OPMODE_LISTENONLY } esp_sntp_operatingmode_t;
#define SNTP_OPMODE_POLL ESP_SNTP_OPMODE_POLL
typedef void (*sntp_sync_time_cb_t)(struct timeval *tv);
void sntp_set_time_sync_notification_cb(sntp_sync_time_cb_t callback);
void sntp_set_sync_interval(uint32_t ms);
uint32_t sntp_get_sync_interval(void);
sntp_sync_status_t sntp_get_sync_status(void);
bool sntp_restart(void);
void esp_sntp_init(void);
void esp_sntp_stop(void);
bool esp_sntp_enabled(void);
// The servers do not matter here: the time always comes from the clock of the computer.
static inline void sntp_set_sync_mode(sntp_sync_mode_t mode) { (void)mode; }
static inline void esp_sntp_setoperatingmode(esp_sntp_operatingmode_t mode) { (void)mode; }
static inline void esp_sntp_setservername(uint8_t index, const char *server) { (void)index; (void)server; }
static inline void esp_sntp_servermode_dhcp(bool on) { (void)on; }
#define sntp_init esp_sntp_init
#define sntp_stop esp_sntp_stop
#define sntp_enabled esp_sntp_enabled
#define sntp_setoperatingmode esp_sntp_setoperatingmode
#define sntp_setservername esp_sntp_setservername
#define sntp_servermode_dhcp esp_sntp_servermode_dhcp
#ifdef __cplusplus
}
#endif
