#pragma once
#include "freertos/queue.h"
#ifdef __cplusplus
extern "C" {
#endif
SemaphoreHandle_t simSemaphoreCreate(int kind, UBaseType_t most, UBaseType_t first);   // 0 = counting, 1 = mutex, 2 = recursive mutex
BaseType_t xSemaphoreTake(SemaphoreHandle_t semaphore, TickType_t ticks);
BaseType_t xSemaphoreGive(SemaphoreHandle_t semaphore);
TaskHandle_t xSemaphoreGetMutexHolder(SemaphoreHandle_t semaphore);
#define xSemaphoreCreateBinary() simSemaphoreCreate(0, 1, 0)
#define xSemaphoreCreateCounting(most, first) simSemaphoreCreate(0, (most), (first))
#define xSemaphoreCreateMutex() simSemaphoreCreate(1, 1, 1)
#define xSemaphoreCreateRecursiveMutex() simSemaphoreCreate(2, 1, 1)
#define xSemaphoreCreateBinaryStatic(memory) simSemaphoreCreate(0, 1, 0)
#define xSemaphoreCreateMutexStatic(memory) simSemaphoreCreate(1, 1, 1)
#define xSemaphoreCreateRecursiveMutexStatic(memory) simSemaphoreCreate(2, 1, 1)
#define xSemaphoreCreateCountingStatic(most, first, memory) simSemaphoreCreate(0, (most), (first))
#define vSemaphoreCreateBinary(s) do { (s) = simSemaphoreCreate(0, 1, 1); } while (0)
#define xSemaphoreTakeRecursive(s, ticks) xSemaphoreTake((s), (ticks))
#define xSemaphoreGiveRecursive(s) xSemaphoreGive(s)
#define xSemaphoreGiveFromISR(s, woken) xSemaphoreGive(s)
#define xSemaphoreTakeFromISR(s, woken) xSemaphoreTake((s), 0)
#define uxSemaphoreGetCount(s) uxQueueMessagesWaiting(s)
#define vSemaphoreDelete(s) vQueueDelete(s)
#ifdef __cplusplus
}
#endif
