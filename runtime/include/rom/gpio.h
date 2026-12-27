#pragma once
#include <stdint.h>
#ifdef __cplusplus
extern "C"
#endif
void esp_rom_gpio_pad_select_gpio(uint32_t pin);
#define gpio_pad_select_gpio esp_rom_gpio_pad_select_gpio
