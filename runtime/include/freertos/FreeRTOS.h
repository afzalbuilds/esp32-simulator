// Tasks, queues, semaphores, event groups and timers. Every task is a thread of your computer, so they really run
// at the same time. Priorities are stored, but they change nothing here: see docs/LIMITS.md.
#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "esp_attr.h"
#include "esp_heap_caps.h"
#include "sdkconfig.h"

typedef int BaseType_t;
typedef unsigned int UBaseType_t;
typedef uint32_t TickType_t;
typedef uint8_t StackType_t;
typedef uint32_t configSTACK_DEPTH_TYPE;
typedef uint32_t EventBits_t;
typedef void (*TaskFunction_t)(void *);
typedef struct tskTaskControlBlock *TaskHandle_t;
typedef struct QueueDefinition *QueueHandle_t;
typedef QueueHandle_t SemaphoreHandle_t;
typedef QueueHandle_t QueueSetHandle_t;
typedef QueueHandle_t QueueSetMemberHandle_t;
typedef struct EventGroupDef_t *EventGroupHandle_t;
typedef struct tmrTimerControl *TimerHandle_t;
typedef struct StreamBufferDef_t *StreamBufferHandle_t;
typedef StreamBufferHandle_t MessageBufferHandle_t;
typedef void (*TimerCallbackFunction_t)(TimerHandle_t timer);
typedef struct { uint8_t unused[8]; } StaticTask_t;
typedef struct { uint8_t unused[8]; } StaticQueue_t;
typedef StaticQueue_t StaticSemaphore_t;
typedef struct { uint8_t unused[8]; } StaticEventGroup_t;
typedef struct { uint8_t unused[8]; } StaticTimer_t;

#define pdFALSE 0
#define pdTRUE 1
#define pdFAIL 0
#define pdPASS 1
#define errQUEUE_EMPTY 0
#define errQUEUE_FULL 0
#define errCOULD_NOT_ALLOCATE_REQUIRED_MEMORY (-1)
#define configTICK_RATE_HZ 1000
#define configMAX_PRIORITIES 25
#define configMINIMAL_STACK_SIZE 768
#define configMAX_TASK_NAME_LEN 16
#define configNUM_CORES SOC_CPU_CORES_NUM
#define portNUM_PROCESSORS SOC_CPU_CORES_NUM
#define tskIDLE_PRIORITY 0
#define tskNO_AFFINITY 0x7FFFFFFF
#define portTICK_PERIOD_MS 1
#define portTICK_RATE_MS 1
#define portMAX_DELAY 0xffffffffUL
#define pdMS_TO_TICKS(ms) ((TickType_t)(ms))
#define pdTICKS_TO_MS(ticks) ((TickType_t)(ticks))
#define configASSERT(x) do { if (!(x)) simAssert(__FILE__, __LINE__, #x); } while (0)

// A critical section. While one task is in it, no interrupt and no other critical section runs.
typedef struct { uint32_t owner, count; } portMUX_TYPE;
#define portMUX_INITIALIZER_UNLOCKED { 0xB33FFFFF, 0 }
#define portMUX_INITIALIZE(mux) do { (mux)->owner = 0xB33FFFFF; (mux)->count = 0; } while (0)
#define spinlock_initialize(mux) portMUX_INITIALIZE(mux)
#define vPortCPUInitializeMutex(mux) portMUX_INITIALIZE(mux)
#define portENTER_CRITICAL(mux) simEnterCritical(mux)
#define portEXIT_CRITICAL(mux) simExitCritical(mux)
#define portENTER_CRITICAL_ISR(mux) simEnterCritical(mux)
#define portEXIT_CRITICAL_ISR(mux) simExitCritical(mux)
#define portENTER_CRITICAL_SAFE(mux) simEnterCritical(mux)
#define portEXIT_CRITICAL_SAFE(mux) simExitCritical(mux)
#define taskENTER_CRITICAL(mux) simEnterCritical(mux)
#define taskEXIT_CRITICAL(mux) simExitCritical(mux)
#define taskENTER_CRITICAL_ISR(mux) simEnterCritical(mux)
#define taskEXIT_CRITICAL_ISR(mux) simExitCritical(mux)
#define taskDISABLE_INTERRUPTS() simEnterCritical(NULL)
#define taskENABLE_INTERRUPTS() simExitCritical(NULL)
#define portDISABLE_INTERRUPTS() simEnterCritical(NULL)
#define portENABLE_INTERRUPTS() simExitCritical(NULL)
#define portYIELD() vPortYield()
#define taskYIELD() vPortYield()
#define portYIELD_FROM_ISR(...) do {} while (0)
#define portEND_SWITCHING_ISR(...) do {} while (0)

#ifdef __cplusplus
extern "C" {
#endif
void simEnterCritical(portMUX_TYPE *mux);
void simExitCritical(portMUX_TYPE *mux);
void simAssert(const char *file, int line, const char *what) __attribute__((noreturn));
void vPortYield(void);
BaseType_t xPortGetCoreID(void);
BaseType_t xPortInIsrContext(void);
size_t xPortGetFreeHeapSize(void);
size_t xPortGetMinimumEverFreeHeapSize(void);
void *pvPortMalloc(size_t size);
void vPortFree(void *memory);
#ifdef __cplusplus
}
#endif
#include "freertos/task.h"
