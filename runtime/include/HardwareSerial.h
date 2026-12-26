#pragma once
#include "Stream.h"

#define SERIAL_8N1 0x800001c

class HardwareSerial : public Stream {
 public:
  void begin(unsigned long baud, uint32_t config = SERIAL_8N1, int8_t rx = -1, int8_t tx = -1);
  void end();
  void updateBaudRate(unsigned long baud);
  uint32_t baudRate() { return baud_; }
  int available() override;
  int read() override;
  int peek() override;
  size_t read(uint8_t *out, size_t size);
  void flush() override;
  int availableForWrite() override { return 128; }
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t *data, size_t size) override;
  using Print::write;
  void setDebugOutput(bool) {}
  operator bool() const { return baud_ != 0; }

 private:
  uint32_t baud_ = 0;
};
extern HardwareSerial Serial;
