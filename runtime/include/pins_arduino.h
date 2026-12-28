// The names of pins that a sketch can use, for example SDA, D4 or BOOT_PIN (the button BOOT). Each board has its own: see parts/boards and server/boards.mjs.
#pragma once
#include <stdint.h>
#ifdef SIM_PIN_NAMES
static const uint8_t SIM_PIN_NAMES;
#define BOOT_PIN BOOT_PIN   // so #ifdef BOOT_PIN works, too
#endif
#ifdef SIM_LED   // some boards have no LED for the sketch
#define LED_BUILTIN SIM_LED
#define BUILTIN_LED LED_BUILTIN
#endif
