// Only waiting is simulated. Creating tasks is not: see docs/LIMITS.md.
#pragma once
#include <cstdint>
typedef void *TaskHandle_t;
typedef uint32_t TickType_t;
#define portTICK_PERIOD_MS 1
#define portMAX_DELAY 0xffffffffUL
#define pdMS_TO_TICKS(ms) (ms)
void vTaskDelay(TickType_t ticks);
TickType_t xTaskGetTickCount(void);
