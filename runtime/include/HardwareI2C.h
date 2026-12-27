#pragma once
#include <functional>
#include "Stream.h"
class HardwareI2C : public Stream {
 public:
  virtual bool begin() = 0;
  virtual bool begin(uint8_t address) = 0;
  virtual bool end() = 0;
  virtual bool setClock(uint32_t hertz) = 0;
  virtual void beginTransmission(uint8_t address) = 0;
  virtual uint8_t endTransmission(bool stop) = 0;
  virtual uint8_t endTransmission() = 0;
  virtual size_t requestFrom(uint8_t address, size_t size, bool stop) = 0;
  virtual size_t requestFrom(uint8_t address, size_t size) = 0;
  virtual void onReceive(const std::function<void(int)> &) = 0;
  virtual void onRequest(const std::function<void()> &) = 0;
};
