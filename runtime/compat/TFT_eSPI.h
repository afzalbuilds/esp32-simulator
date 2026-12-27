// TFT_eSPI writes directly into the registers of the chip. For chips that it does not know, it has a driver that uses SPI.h.
// The simulator uses this driver and gives it the pins of the setup.
#ifdef __cplusplus
#include <Arduino.h>
#include <SPI.h>
#undef ESP32
#undef ARDUINO_ARCH_ESP32
#undef ARDUINO_ESP32_DEV
#undef CONFIG_IDF_TARGET_ESP32
#ifndef DISABLE_ALL_LIBRARY_WARNINGS
#define DISABLE_ALL_LIBRARY_WARNINGS
#endif
#include <TFT_eSPI.h>
#if !__has_include(<tft_setup.h>) && TFT_CS == PIN_D8 && TFT_DC == PIN_D3 && TFT_RST == PIN_D4   // the file User_Setup.h is still as it was
#error TFT_eSPI must know your display and its pins. Add a file with the name tft_setup.h to the sketch. An example is in docs/USE.md, in the part about libraries.
#endif
#ifdef SIM_LIBRARY_TFT_eSPI
#ifndef TFT_SCLK
#define TFT_SCLK 18
#endif
#ifndef TFT_MOSI
#define TFT_MOSI 23
#endif
inline SPIClass &simTftPort() {
#ifdef USE_HSPI_PORT
  static SPIClass port(HSPI);
#else
  SPIClass &port = SPI;
#endif
  port.simUsual(TFT_SCLK, TFT_MISO, TFT_MOSI);
  return port;
}
#define TFT_SPI_PORT simTftPort()
// The library keeps the addresses of its letters as numbers with 32 bits. On a computer they have 64. All letters are in the
// program itself, so the upper half is always the same and can be added again.
inline const void *simFlash(uintptr_t a) { static const char here = 0; return reinterpret_cast<const void *>(a >> 32 ? a : a | reinterpret_cast<uintptr_t>(&here) >> 32 << 32); }
#undef pgm_read_byte
#undef pgm_read_word
#undef pgm_read_dword
#define pgm_read_byte(a) (*static_cast<const uint8_t *>(simFlash((uintptr_t)(a))))
#define pgm_read_word(a) (*static_cast<const uint16_t *>(simFlash((uintptr_t)(a))))
#define pgm_read_dword(a) (*static_cast<const uintptr_t *>(simFlash((uintptr_t)(a))))   // this library only reads addresses with it
#else   // the sketch and the other libraries are on an ESP32 again
#define ESP32 1
#define ARDUINO_ARCH_ESP32 1
#define ARDUINO_ESP32_DEV 1
#define CONFIG_IDF_TARGET_ESP32 1
#endif
#endif
