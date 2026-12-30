// Which board this is. All the other files here are the same for every board, so they are compiled only once. They ask this table.
// The facts come from parts/boards. server/boards.mjs writes them into a small C++ file for each board.
#pragma once
#include <cstdint>

namespace sim {

struct Board {
  const char *name, *chip, *model;                  // "XIAO ESP32C3", "ESP32-C3", and the answer of ESP.getChipModel()
  int revision, cores, mhz[8], apb;                 // mhz: the usual speed first, 0 at the end. apb: MHz of the clock for the parts of the chip
  uint32_t flash, heap[4], psram[4], files;         // bytes. heap, psram: all of it, free, least free, the biggest piece. psram is 0 when the board has none, or when it is off. files: the part of the flash memory for files
  uint32_t app; bool ota;                           // app: the most bytes for a program. ota: there are two places for a program, so a new one can come over Wi-Fi
  bool slowFlash;                                   // the program is read through two wires (DIO) and not through four (QIO)
  uint64_t gpio, readOnly, memoryPins, usbPins, high, outputs, open, up;   // a bit for each GPIO. high: before setup(), the ESP32 package leaves these pins with PWM at 100 %. outputs: it has made them outputs at HIGH. open: these pins can be read without pinMode(). 0: not known for this chip. up: they read HIGH then
  int numbers; int8_t gpios[32];                    // 0: a number in the sketch is a GPIO. On some boards it is the number of a pin: so many pins have one, and gpios has the GPIO of each
  uint64_t adc1, adc2, ext0, ext1, wakePins;        // ext0, ext1, wakePins: they end a deep sleep, each in its own way
  bool adc2Never, touchUp, touchWake, ext1Any, ext1Each, usb, fat;   // adc2Never: also without Wi-Fi. ext1Any: one LOW pin is enough. ext1Each: a mode for each pin. usb: Serial is the USB socket. fat: the room for files is for FFat, and not for LittleFS and SPIFFS
  int8_t touch[16], dac[2];                         // pins of T0, T1 ... and of DAC1, DAC2. -1: there is none
  int16_t curve[4][9];                              // millivolts for the numbers 0, 512 ... 4096 of analogRead(), at 0, 2.5, 6 and 11 dB. All 0: the first ESP32, see core.cpp
  int uarts; int8_t rx[3], tx[3]; uint32_t uartClock[2];   // uartClock: up to 250000 baud, and above
  int i2cs; int8_t sda, scl;                        // i2cs: how many I2C buses
  int spis; int8_t spiBus, spi[4], otherSpi[4];     // spis: bus numbers below this one exist. spiBus: the number of SPI. spi: SCK, MISO, MOSI, SS. otherSpi: the usual pins of the other bus
  int8_t slowUart, slowI2c, slowSda, slowScl;       // ports that work only at some pins
  int i2s; bool pdm;                                // i2s: how many ports for sound. pdm: it can make numbers out of the bits of a PDM microphone
  int cans; uint32_t canClock; int canDivider;       // cans: how many CAN controllers. canDivider: the biggest one for the clock
  int pwmChannels, pwmBits; uint32_t pwmClock; int pwmFrequencies; bool fadeHangs;   // pwmFrequencies: so many different ones at the same time. fadeHangs: ledcFade() never comes back on the real board
  int rmt, counters, timers; uint32_t timerHz[2];   // how many there are. timerHz: the lowest and the highest frequency for timerBegin()
  int16_t rgb, rgbName, rgbAt;                      // a light with a chip inside: the GPIO and the number that belong to RGB_BUILTIN, and the GPIO where the light really is. -1: there is none
  const char *analogPins, *touchPins, *ext1Pins, *gpioWakePins;   // for hints: "GPIO 32 to 39" or "D0, D1 or D2"
  const char *numbersInWords;                       // "D0 to D13 are 0 to 13"
  const char *usbName, *usbMaker; uint16_t usbVid, usbPid;   // what the board tells a computer as a USB device
};
extern const Board board;
/** The GPIO for a number that the sketch wrote. The functions for single pins get the GPIO already, see SIM_NUMBERS in Arduino.h. -1, "no pin", stays -1. */
int gpioOf(int number);
/** The other way: what the sketch writes for this GPIO. */
int numberOf(int gpio);

inline bool among(uint64_t pins, int pin) { return pin >= 0 && pin < 64 && (pins >> pin & 1); }

}  // namespace sim
