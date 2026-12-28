// The names of pins that a sketch can use, for example SDA, D4 or BOOT_PIN (the button BOOT). Each board has its own: see parts/boards and server/boards.mjs.
#pragma once
#include <stdint.h>
#ifdef SIM_PIN_NAMES
static const uint8_t SIM_PIN_NAMES;
#define BOOT_PIN BOOT_PIN   // so #ifdef BOOT_PIN works, too
#endif
#ifdef SIM_RGB   // a light with a chip inside, for every color. Its name is not the number of a GPIO, so pinMode() and digitalWrite() know that this light is meant
#define RGB_BUILTIN (SOC_GPIO_PIN_COUNT + SIM_RGB)
#define LED_BUILTIN RGB_BUILTIN
#define BUILTIN_LED LED_BUILTIN
#endif
#ifdef SIM_LED   // some boards have no LED for the sketch
#define LED_BUILTIN SIM_LED
#define BUILTIN_LED LED_BUILTIN
#endif
