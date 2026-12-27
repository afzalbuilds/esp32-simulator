#pragma once
#include "freertos/FreeRTOS.h"
#ifdef __cplusplus
extern "C" {
#endif
TimerHandle_t xTimerCreate(const char *name, TickType_t period, UBaseType_t again, void *id, TimerCallbackFunction_t callback);
#define xTimerCreateStatic(name, period, again, id, callback, memory) xTimerCreate((name), (period), (again), (id), (callback))
BaseType_t xTimerStart(TimerHandle_t timer, TickType_t ticks);
BaseType_t xTimerStop(TimerHandle_t timer, TickType_t ticks);
BaseType_t xTimerReset(TimerHandle_t timer, TickType_t ticks);
BaseType_t xTimerChangePeriod(TimerHandle_t timer, TickType_t period, TickType_t ticks);
BaseType_t xTimerDelete(TimerHandle_t timer, TickType_t ticks);
BaseType_t xTimerIsTimerActive(TimerHandle_t timer);
void *pvTimerGetTimerID(TimerHandle_t timer);
void vTimerSetTimerID(TimerHandle_t timer, void *id);
const char *pcTimerGetName(TimerHandle_t timer);
TickType_t xTimerGetPeriod(TimerHandle_t timer);
#define xTimerStartFromISR(timer, woken) xTimerStart((timer), 0)
#define xTimerStopFromISR(timer, woken) xTimerStop((timer), 0)
#define xTimerResetFromISR(timer, woken) xTimerReset((timer), 0)
#define xTimerChangePeriodFromISR(timer, period, woken) xTimerChangePeriod((timer), (period), 0)
#ifdef __cplusplus
}
#endif
