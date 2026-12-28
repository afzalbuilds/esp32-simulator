// Serial is the Serial Monitor. Serial1 and Serial2 go to the pins, where another device can be connected.
// On a board whose USB socket belongs to the chip itself, Serial is that socket, see HWCDC.h. Then Serial0 goes to pins, too.
#pragma once
#include <functional>
#include <memory>
#include "sdkconfig.h"
#include "Stream.h"

#define SERIAL_5N1 0x8000010
#define SERIAL_6N1 0x8000014
#define SERIAL_7N1 0x8000018
#define SERIAL_8N1 0x800001c
#define SERIAL_7E1 0x800001a
#define SERIAL_8E1 0x800001e
#define SERIAL_7O1 0x800001b
#define SERIAL_8O1 0x800001f
#define SERIAL_8N2 0x800003c
#define SERIAL_8E2 0x800003e
#define SERIAL_8O2 0x800003f

typedef std::function<void(void)> OnReceiveCb;

class HardwareSerial : public Stream {
 public:
  explicit HardwareSerial(uint8_t number = 0);
  ~HardwareSerial() override;
  HardwareSerial(const HardwareSerial &) = delete;
  HardwareSerial &operator=(const HardwareSerial &) = delete;
  void begin(unsigned long baud, uint32_t config = SERIAL_8N1, int8_t rx = -1, int8_t tx = -1, bool invert = false, unsigned long timeoutMs = 20000UL, uint8_t rxFifo = 112);
  void end(bool = true);
  void updateBaudRate(unsigned long baud);
  uint32_t baudRate() { return baud_; }
  bool setPins(int8_t rx, int8_t tx, int8_t cts = -1, int8_t rts = -1);
  size_t setRxBufferSize(size_t size);
  size_t setTxBufferSize(size_t size) { return size; }
  bool setRxFIFOFull(uint8_t) { return true; }
  bool setRxTimeout(uint8_t) { return true; }
  void onReceive(OnReceiveCb f, bool onlyOnTimeout = false);
  void onReceiveError(std::function<void(int)>) {}
  int available() override;
  int read() override;
  int peek() override;
  size_t read(uint8_t *out, size_t size);
  size_t read(char *out, size_t size) { return read(reinterpret_cast<uint8_t *>(out), size); }
  size_t readBytes(uint8_t *out, size_t size) override { return Stream::readBytes(reinterpret_cast<char *>(out), size); }
  using Stream::readBytes;
  void flush() override;
  void flush(bool) { flush(); }
  int availableForWrite() override { return 128; }
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t *data, size_t size) override;
  using Print::write;
  void setDebugOutput(bool) {}
  operator bool() const { return baud_ != 0; }

  void simReceived(const std::string &data);   // from the wire, called by the simulator
  void simTick();

 private:
  struct State;
  bool monitor() const;   // does this port go to the Serial Monitor, and not to pins?
  std::unique_ptr<State> s_;
  uint8_t number_;
  uint32_t baud_ = 0;
};
extern HardwareSerial Serial0, Serial1;
#if SOC_UART_NUM > 2
extern HardwareSerial Serial2;
#endif
#if ARDUINO_USB_CDC_ON_BOOT
#include "HWCDC.h"
extern HWCDC HWCDCSerial;
#define Serial HWCDCSerial
#else
#define Serial Serial0
#endif
