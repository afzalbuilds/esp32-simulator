// Everything that people use a computer with is a "HID": it sends short reports, for example which keys are down now.
#pragma once
#include "USB.h"
#if CONFIG_IDF_TARGET_ESP32S3 || defined(SIM_CORE)
enum { HID_REPORT_ID_NONE, HID_REPORT_ID_KEYBOARD, HID_REPORT_ID_MOUSE, HID_REPORT_ID_GAMEPAD, HID_REPORT_ID_CONSUMER_CONTROL, HID_REPORT_ID_SYSTEM_CONTROL, HID_REPORT_ID_VENDOR };

class USBHID {
 public:
  void begin() { start(ARDUINO_USB_MODE); }
  void end() { on_ = false; }
  bool ready();
  /** Waits until the computer has taken the report, but not longer than twice this time. */
  bool SendReport(uint8_t id, const void *data, size_t size, uint32_t timeout_ms = 100);

 private:
  void start(bool otherMode);
  bool on_ = false;
};
#endif
