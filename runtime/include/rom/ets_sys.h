#pragma once
#include <stdint.h>
#include <stdio.h>
#define ets_printf printf
#ifdef __cplusplus
extern "C" {
#endif
void ets_delay_us(uint32_t us);
void esp_rom_delay_us(uint32_t us);
uint32_t ets_get_cpu_frequency(void);
#ifdef __cplusplus
}
#endif
