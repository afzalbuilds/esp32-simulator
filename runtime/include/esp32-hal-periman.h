// Which part of the chip uses a pin. Only the ones that the simulator has.
#pragma once
#include "esp32-hal.h"
typedef enum { ESP32_BUS_TYPE_INIT, ESP32_BUS_TYPE_GPIO, ESP32_BUS_TYPE_LEDC, ESP32_BUS_TYPE_RMT_TX, ESP32_BUS_TYPE_RMT_RX, ESP32_BUS_TYPE_MAX } peripheral_bus_type_t;
#ifdef __cplusplus
extern "C"
#endif
peripheral_bus_type_t perimanGetPinBusType(uint8_t pin);
