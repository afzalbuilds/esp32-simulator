// I2C. The parts of the circuit answer, see server/logic.mjs.
#pragma once
#include <string>
#include "Arduino.h"
#include "HardwareI2C.h"

#define WIRE_HAS_BUFFER_SIZE 1
#define WIRE_HAS_END 1
#define I2C_BUFFER_LENGTH 128

class TwoWire : public HardwareI2C {
 public:
  explicit TwoWire(uint8_t number) : number_(number) {}
  bool begin() override { return begin(-1, -1, 0); }
  bool begin(uint8_t address) override { return begin(address, -1, -1, 0); }
  bool begin(int sda, int scl, uint32_t hertz = 0);
  bool begin(uint8_t address, int sda, int scl, uint32_t hertz);
  bool end() override;
  bool setPins(int sda, int scl);
  bool setClock(uint32_t hertz) override;
  uint32_t getClock() { return hertz_; }
  uint8_t getBusNum() { return number_; }
  size_t setBufferSize(size_t size) { size_ = size < 32 ? 32 : size; return size_; }
  void setTimeOut(uint16_t ms) { timeOut_ = ms; }
  uint16_t getTimeOut() { return timeOut_; }
  void beginTransmission(uint8_t address) override;
  uint8_t endTransmission(bool stop) override;
  uint8_t endTransmission() override { return endTransmission(true); }
  size_t requestFrom(uint8_t address, size_t size, bool stop) override;
  size_t requestFrom(uint8_t address, size_t size) override { return requestFrom(address, size, true); }
  template <typename A, typename S> size_t requestFrom(A address, S size) { return requestFrom(static_cast<uint8_t>(address), static_cast<size_t>(size), true); }
  template <typename A, typename S, typename T> size_t requestFrom(A address, S size, T stop) { return requestFrom(static_cast<uint8_t>(address), static_cast<size_t>(size), static_cast<bool>(stop)); }
  void onReceive(const std::function<void(int)> &) override;
  void onRequest(const std::function<void()> &) override;
  size_t slaveWrite(const uint8_t *, size_t) { return 0; }
  size_t write(uint8_t b) override;
  size_t write(const uint8_t *data, size_t size) override;
  using Print::write;
  int available() override { return static_cast<int>(in_.size() - at_); }
  int read() override { return at_ < in_.size() ? static_cast<uint8_t>(in_[at_++]) : -1; }
  int peek() override { return at_ < in_.size() ? static_cast<uint8_t>(in_[at_]) : -1; }
  void flush() override { in_.clear(); out_.clear(); at_ = 0; }

 private:
  bool ready(const char *what);
  uint8_t talk(uint8_t address, bool write, size_t count);
  uint8_t number_;
  int sda_ = -1, scl_ = -1;
  uint32_t hertz_ = 100000;
  uint16_t timeOut_ = 50;
  size_t size_ = I2C_BUFFER_LENGTH, at_ = 0;
  bool open_ = false, waiting_ = false;
  uint8_t address_ = 0;
  std::string out_, in_;
};
extern TwoWire Wire;
#if SOC_I2C_NUM > 1
extern TwoWire Wire1;
#endif
