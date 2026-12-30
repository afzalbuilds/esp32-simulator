// The keys that switch a computer off, or wake it.
#pragma once
#include "USBHID.h"
#if CONFIG_IDF_TARGET_ESP32S3 || defined(SIM_CORE)
#define SYSTEM_CONTROL_NONE 0
#define SYSTEM_CONTROL_POWER_OFF 1
#define SYSTEM_CONTROL_STANDBY 2
#define SYSTEM_CONTROL_WAKE_HOST 3

class USBHIDSystemControl {
 public:
  void begin() { hid_.begin(); }
  void end() { hid_.end(); }
  size_t press(uint8_t key) { return key > SYSTEM_CONTROL_WAKE_HOST ? 0 : hid_.SendReport(HID_REPORT_ID_SYSTEM_CONTROL, &key, 1); }
  size_t release() { return press(SYSTEM_CONTROL_NONE); }

 private:
  USBHID hid_;
};
#endif
