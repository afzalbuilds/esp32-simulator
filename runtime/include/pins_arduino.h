// The names of pins that a sketch can use, for example SDA or D4. Each board has its own: see parts/boards and server/boards.mjs.
#pragma once
#include <stdint.h>
#ifdef SIM_PIN_NAMES
static const uint8_t SIM_PIN_NAMES;
#endif
#ifdef SIM_LED   // some boards have no LED for the sketch
#define LED_BUILTIN SIM_LED
#define BUILTIN_LED LED_BUILTIN
#endif
