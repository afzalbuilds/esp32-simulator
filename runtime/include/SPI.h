// SPI. The parts of the circuit listen and answer, see server/logic.mjs.
#pragma once
#include "Arduino.h"
#include "esp32-hal-spi.h"

#define SPI_HAS_TRANSACTION

class SPISettings {
 public:
  SPISettings() = default;
  SPISettings(uint32_t clock, uint8_t bitOrder, uint8_t dataMode) : _clock(clock), _bitOrder(bitOrder), _dataMode(dataMode) {}
  uint32_t _clock = 1000000;
  uint8_t _bitOrder = SPI_MSBFIRST, _dataMode = SPI_MODE0;
};

class SPIClass {
 public:
  constexpr explicit SPIClass(uint8_t bus = HSPI) : bus_(bus) {}
  bool begin(int8_t sck = -1, int8_t miso = -1, int8_t mosi = -1, int8_t ss = -1);
  void end();
  void setHwCs(bool use);
  void setSSInvert(bool invert) { invert_ = invert; }
  void setBitOrder(uint8_t order) { settings_._bitOrder = order; }
  void setDataMode(uint8_t mode) { settings_._dataMode = mode; }
  void setFrequency(uint32_t hertz);
  void setClockDivider(uint32_t divider);
  uint32_t getClockDivider() { return 80000000 / settings_._clock; }
  void beginTransaction(SPISettings settings);
  void endTransaction();
  void transfer(void *data, uint32_t size) { exchange(static_cast<uint8_t *>(data), static_cast<uint8_t *>(data), size); }
  uint8_t transfer(uint8_t data) { exchange(&data, &data, 1); return data; }
  uint16_t transfer16(uint16_t data);
  uint32_t transfer32(uint32_t data);
  void transferBytes(const uint8_t *data, uint8_t *out, uint32_t size) { exchange(data, out, size); }
  void transferBits(uint32_t data, uint32_t *out, uint8_t bits);
  void write(uint8_t data) { exchange(&data, nullptr, 1); }
  void write16(uint16_t data);
  void write32(uint32_t data);
  void writeBytes(const uint8_t *data, uint32_t size) { exchange(data, nullptr, size); }
  void writePixels(const void *data, uint32_t size);
  void writePattern(const uint8_t *data, uint8_t size, uint32_t repeat);
  spi_t *bus() { return nullptr; }
  int8_t pinSS() { return ss_; }

  bool simPins(int8_t *sck, int8_t *miso, int8_t *mosi) const { *sck = sck_; *miso = miso_; *mosi = mosi_; return open_; }
  void simUsual(int8_t sck, int8_t miso, int8_t mosi) { usual_[0] = sck; usual_[1] = miso; usual_[2] = mosi; }   // the pins of begin() without pins

 private:
  void exchange(const uint8_t *data, uint8_t *out, size_t size);
  uint8_t bus_;
  int8_t sck_ = -1, miso_ = -1, mosi_ = -1, ss_ = -1, usual_[3] = {-1, -1, -1};
  bool open_ = false, hardware_ = false, invert_ = false;
  uint64_t busy_ = 0;
  SPISettings settings_;
};
extern SPIClass SPI;
