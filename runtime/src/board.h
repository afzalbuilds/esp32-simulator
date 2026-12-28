// Which board this is. All the other files here are the same for every board, so they are compiled only once. They ask this table.
// The facts come from parts/boards. server/boards.mjs writes them into a small C++ file for each board.
#pragma once
#include <cstdint>

namespace sim {

struct Board {
  const char *name, *chip, *model;                  // "XIAO ESP32C3", "ESP32-C3", and the answer of ESP.getChipModel()
  int revision, cores, mhz[8];                      // mhz: the usual speed first, 0 at the end
  uint32_t flash, heap[4];                          // bytes. heap: all of it, free, least free, the biggest piece
  uint64_t gpio, readOnly, memoryPins, usbPins;     // a bit for each GPIO
  uint64_t adc1, adc2, ext0, ext1, wakePins;        // ext0, ext1, wakePins: they end a deep sleep, each in its own way
  bool adc2Never, touchUp, touchWake, ext1Any, ext1Each, usb;   // adc2Never: also without Wi-Fi. ext1Any: one LOW pin is enough. ext1Each: a mode for each pin. usb: Serial is the USB socket
  int8_t touch[16], dac[2];                         // pins of T0, T1 ... and of DAC1, DAC2. -1: there is none
  int uarts; int8_t rx[3], tx[3];
  int i2cs; int8_t sda, scl;                        // i2cs: how many I2C buses
  int spis; int8_t spiBus, spi[4], otherSpi[4];     // spis: bus numbers below this one exist. spiBus: the number of SPI. spi: SCK, MISO, MOSI, SS. otherSpi: the usual pins of the other bus
  int8_t slowUart, slowI2c, slowSda, slowScl;       // ports that work only at some pins
  int pwmChannels, pwmBits; uint32_t pwmClock;
  int rmt, counters, timers;                        // how many there are
  int16_t rgb, rgbName, rgbAt;                      // a light with a chip inside: the GPIO and the number that belong to RGB_BUILTIN, and the GPIO where the light really is. -1: there is none
  const char *analogPins, *touchPins, *ext1Pins, *gpioWakePins;   // for hints: "GPIO 32 to 39" or "D0, D1 or D2"
};
extern const Board board;

inline bool among(uint64_t pins, int pin) { return pin >= 0 && pin < 64 && (pins >> pin & 1); }

}  // namespace sim
