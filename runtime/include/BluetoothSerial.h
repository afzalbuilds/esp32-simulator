// Classic Bluetooth as a serial port. The other side is the phone in the page.
#pragma once
#include "sdkconfig.h"
#if !SOC_BT_CLASSIC_SUPPORTED
#error This board has only Bluetooth LE. BluetoothSerial needs the first ESP32, for example the ESP32 DevKit V1. Use BLEDevice.h instead.
#endif
#include <functional>
#include "Arduino.h"
#include "esp_bt_defs.h"
#include "esp_bt_main.h"
#include "esp_spp_api.h"
typedef std::function<void(const uint8_t *buffer, size_t size)> BluetoothSerialDataCb;
typedef std::function<void(uint32_t code)> ConfirmRequestCb;
typedef std::function<void()> KeyRequestCb;
typedef std::function<void(boolean success)> AuthCompleteCb;
class BluetoothSerial : public Stream {
 public:
  ~BluetoothSerial() { }
  bool begin(String localName = String(), bool isMaster = false, bool disableBLE = false);
  bool begin(unsigned long) { return begin(); }
  void end();
  int available() override;
  int read() override;
  int peek() override;
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t *data, size_t size) override;
  using Print::write;
  void flush() override;
  void setTimeout(int) { }
  bool hasClient();
  bool connected(int timeout = 0);
  bool isClosed() { return !hasClient(); }
  bool isReady(bool checkMaster = false, int timeout = 0);
  bool disconnect();
  void onData(BluetoothSerialDataCb f);
  esp_err_t register_callback(esp_spp_cb_t f);
  void enableSSP(bool input = false, bool output = false);
  void disableSSP();
  bool setPin(const char *pin, uint8_t length);
  void onConfirmRequest(ConfirmRequestCb f);
  void onKeyRequest(KeyRequestCb) { }
  void onAuthComplete(AuthCompleteCb f);
  void confirmReply(boolean confirm);
  void getBtAddress(uint8_t *mac);
  String getBtAddressString();
  operator bool() const;
  // The board can also look for other devices and call them. That needs a real board.
  bool connect(String name) __attribute__((unavailable("The simulator does not support this yet: BluetoothSerial as master")));
};
