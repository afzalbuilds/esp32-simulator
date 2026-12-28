// The serial port inside of the USB socket. The newer chips have no extra chip for USB, so here Serial is the socket itself.
// It has no pins and no speed: the number in Serial.begin(115200) changes nothing.
#pragma once
#include "Stream.h"

class HWCDC : public Stream {
 public:
  void begin(unsigned long = 0);
  void end();
  size_t setRxBufferSize(size_t size) { return size; }
  size_t setTxBufferSize(size_t size) { return size; }
  void setTxTimeoutMs(uint32_t) {}
  uint32_t baudRate() { return 115200; }
  int available() override;
  int read() override;
  int peek() override;
  size_t read(uint8_t *out, size_t size);
  size_t read(char *out, size_t size) { return read(reinterpret_cast<uint8_t *>(out), size); }
  void flush() override;
  int availableForWrite() override { return 256; }
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t *data, size_t size) override;
  using Print::write;
  void setDebugOutput(bool) {}
  static bool isPlugged() { return true; }     // the computer and its Serial Monitor are always there
  static bool isConnected() { return true; }
  operator bool() const { return on_; }
  template <class... Any> void onEvent(Any...) __attribute__((unavailable("The simulator does not support this yet: events of the USB port")));

 private:
  bool on_ = false;
  int waiting_ = -1;   // one letter for peek()
};
