#pragma once
#include "esp32-hal.h"
#if CONFIG_IDF_TARGET_ESP32
#define FSPI 1
#define HSPI 2
#define VSPI 3
#else   // the newer chips have other numbers and no VSPI
#define FSPI 0
#define HSPI 1
#endif
#define SPI_LSBFIRST 0
#define SPI_MSBFIRST 1
#define SPI_MODE0 0
#define SPI_MODE1 1
#define SPI_MODE2 2
#define SPI_MODE3 3
// In the simulator the divider is just the number by which 80 MHz are divided. Compared with 8 MHz as on an Arduino Uno.
#define SPI_CLOCK_DIV2 10
#define SPI_CLOCK_DIV4 20
#define SPI_CLOCK_DIV8 40
#define SPI_CLOCK_DIV16 80
#define SPI_CLOCK_DIV32 160
#define SPI_CLOCK_DIV64 320
#define SPI_CLOCK_DIV128 640
typedef struct spi_struct_t spi_t;
