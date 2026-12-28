// The display and its pins, for the library TFT_eSPI
#define ILI9341_DRIVER
#if CONFIG_IDF_TARGET_ESP32
#define TFT_MOSI 23
#define TFT_SCLK 18
#else   // a XIAO. Without the MISO pin, the library switches its own clock off there, and without the other lines it crashes on a real board
#define TFT_MOSI D10
#define TFT_SCLK D8
#define TFT_MISO D9
#endif
#if CONFIG_IDF_TARGET_ESP32S3
#define USE_FSPI_PORT
#elif CONFIG_IDF_TARGET_ESP32C3
#include <soc/soc.h>
#undef REG_SPI_BASE
#define REG_SPI_BASE(i) DR_REG_SPI2_BASE
#endif
#define TFT_CS 5
#define TFT_DC 2
#define TFT_RST 4
#define LOAD_GLCD
#define LOAD_FONT2
#define LOAD_FONT4
#define LOAD_FONT7
#define LOAD_GFXFF
#define SPI_FREQUENCY 40000000
