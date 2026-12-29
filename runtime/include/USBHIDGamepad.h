#pragma once
#include "USBHID.h"
#if CONFIG_IDF_TARGET_ESP32S3 || defined(SIM_CORE)
enum { BUTTON_A, BUTTON_B, BUTTON_C, BUTTON_X, BUTTON_Y, BUTTON_Z, BUTTON_TL, BUTTON_TR, BUTTON_TL2, BUTTON_TR2, BUTTON_SELECT, BUTTON_START, BUTTON_MODE, BUTTON_THUMBL, BUTTON_THUMBR };
#define BUTTON_SOUTH BUTTON_A
#define BUTTON_EAST BUTTON_B
#define BUTTON_NORTH BUTTON_X
#define BUTTON_WEST BUTTON_Y
enum { HAT_CENTER, HAT_UP, HAT_UP_RIGHT, HAT_RIGHT, HAT_DOWN_RIGHT, HAT_DOWN, HAT_DOWN_LEFT, HAT_LEFT, HAT_UP_LEFT };

class USBHIDGamepad {
 public:
  void begin() { hid_.begin(); }
  void end() { hid_.end(); }
  bool leftStick(int8_t x, int8_t y) { now_.x = x; now_.y = y; return tell(); }
  bool rightStick(int8_t z, int8_t rz) { now_.z = z; now_.rz = rz; return tell(); }
  bool leftTrigger(int8_t rx) { now_.rx = rx; return tell(); }
  bool rightTrigger(int8_t ry) { now_.ry = ry; return tell(); }
  bool hat(uint8_t hat) { if (hat > HAT_UP_LEFT) return false; now_.hat = hat; return tell(); }
  bool pressButton(uint8_t button) { if (button > 31) return false; now_.buttons |= 1u << button; return tell(); }
  bool releaseButton(uint8_t button) { if (button > 31) return false; now_.buttons &= ~(1u << button); return tell(); }
  bool send(int8_t x, int8_t y, int8_t z, int8_t rz, int8_t rx, int8_t ry, uint8_t hat, uint32_t buttons) { if (hat > HAT_UP_LEFT) return false; now_ = {x, y, z, rz, rx, ry, hat, buttons}; return tell(); }

 private:
  struct __attribute__((packed)) Report { int8_t x, y, z, rz, rx, ry; uint8_t hat; uint32_t buttons; } now_ = {};
  bool tell() { return hid_.SendReport(HID_REPORT_ID_GAMEPAD, &now_, sizeof(now_)); }
  USBHID hid_;
};
#endif
