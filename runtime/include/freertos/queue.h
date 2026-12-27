#pragma once
#include "freertos/FreeRTOS.h"
#ifdef __cplusplus
extern "C" {
#endif
QueueHandle_t xQueueCreate(UBaseType_t length, UBaseType_t itemSize);
#define xQueueCreateStatic(length, itemSize, memory, queue) xQueueCreate((length), (itemSize))
void vQueueDelete(QueueHandle_t queue);
BaseType_t simQueueSend(QueueHandle_t queue, const void *item, TickType_t ticks, int place);   // 0 = back, 1 = front, 2 = overwrite
BaseType_t simQueueReceive(QueueHandle_t queue, void *item, TickType_t ticks, bool keep);
BaseType_t xQueueReset(QueueHandle_t queue);
UBaseType_t uxQueueMessagesWaiting(QueueHandle_t queue);
UBaseType_t uxQueueSpacesAvailable(QueueHandle_t queue);
#define uxQueueMessagesWaitingFromISR(queue) uxQueueMessagesWaiting(queue)
#define xQueueIsQueueFullFromISR(queue) (uxQueueSpacesAvailable(queue) == 0)
#define xQueueIsQueueEmptyFromISR(queue) (uxQueueMessagesWaiting(queue) == 0)
#define xQueueSend(queue, item, ticks) simQueueSend((queue), (item), (ticks), 0)
#define xQueueSendToBack(queue, item, ticks) simQueueSend((queue), (item), (ticks), 0)
#define xQueueSendToFront(queue, item, ticks) simQueueSend((queue), (item), (ticks), 1)
#define xQueueOverwrite(queue, item) simQueueSend((queue), (item), 0, 2)
#define xQueueSendFromISR(queue, item, woken) simQueueSend((queue), (item), 0, 0)
#define xQueueSendToBackFromISR(queue, item, woken) simQueueSend((queue), (item), 0, 0)
#define xQueueSendToFrontFromISR(queue, item, woken) simQueueSend((queue), (item), 0, 1)
#define xQueueOverwriteFromISR(queue, item, woken) simQueueSend((queue), (item), 0, 2)
#define xQueueReceive(queue, item, ticks) simQueueReceive((queue), (item), (ticks), false)
#define xQueueReceiveFromISR(queue, item, woken) simQueueReceive((queue), (item), 0, false)
#define xQueuePeek(queue, item, ticks) simQueueReceive((queue), (item), (ticks), true)
#define xQueuePeekFromISR(queue, item) simQueueReceive((queue), (item), 0, true)
QueueSetHandle_t xQueueCreateSet(UBaseType_t length);
BaseType_t xQueueAddToSet(QueueSetMemberHandle_t member, QueueSetHandle_t set);
QueueSetMemberHandle_t xQueueSelectFromSet(QueueSetHandle_t set, TickType_t ticks);
#ifdef __cplusplus
}
#endif
