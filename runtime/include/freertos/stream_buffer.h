#pragma once
#include "freertos/FreeRTOS.h"
#ifdef __cplusplus
extern "C" {
#endif
StreamBufferHandle_t simStreamCreate(size_t size, size_t trigger, bool messages);
#define xStreamBufferCreate(size, trigger) simStreamCreate((size), (trigger), false)
#define xMessageBufferCreate(size) simStreamCreate((size), 1, true)
size_t xStreamBufferSend(StreamBufferHandle_t buffer, const void *data, size_t size, TickType_t ticks);
size_t xStreamBufferReceive(StreamBufferHandle_t buffer, void *data, size_t size, TickType_t ticks);
size_t xStreamBufferBytesAvailable(StreamBufferHandle_t buffer);
size_t xStreamBufferSpacesAvailable(StreamBufferHandle_t buffer);
BaseType_t xStreamBufferReset(StreamBufferHandle_t buffer);
void vStreamBufferDelete(StreamBufferHandle_t buffer);
#define xStreamBufferIsEmpty(buffer) (xStreamBufferBytesAvailable(buffer) == 0)
#define xStreamBufferSendFromISR(buffer, data, size, woken) xStreamBufferSend((buffer), (data), (size), 0)
#define xStreamBufferReceiveFromISR(buffer, data, size, woken) xStreamBufferReceive((buffer), (data), (size), 0)
#define xMessageBufferSend(buffer, data, size, ticks) xStreamBufferSend((buffer), (data), (size), (ticks))
#define xMessageBufferReceive(buffer, data, size, ticks) xStreamBufferReceive((buffer), (data), (size), (ticks))
#define xMessageBufferSendFromISR(buffer, data, size, woken) xStreamBufferSend((buffer), (data), (size), 0)
#define xMessageBufferReceiveFromISR(buffer, data, size, woken) xStreamBufferReceive((buffer), (data), (size), 0)
#define vMessageBufferDelete(buffer) vStreamBufferDelete(buffer)
#ifdef __cplusplus
}
#endif
