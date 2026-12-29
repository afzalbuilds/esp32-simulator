#pragma once
#include "USBHID.h"
#if CONFIG_IDF_TARGET_ESP32S3 || defined(SIM_CORE)
#define MOUSE_LEFT 0x01
#define MOUSE_RIGHT 0x02
#define MOUSE_MIDDLE 0x04
#define MOUSE_BACKWARD 0x08
#define MOUSE_FORWARD 0x10
#define MOUSE_ALL 0x1F

class USBHIDMouseBase {
 public:
  virtual ~USBHIDMouseBase() = default;
  void begin() { hid_.begin(); }
  void end() { hid_.end(); }
  void press(uint8_t button = MOUSE_LEFT) { buttons(down_ | button); }
  void release(uint8_t button = MOUSE_LEFT) { buttons(down_ & ~button); }
  bool isPressed(uint8_t button = MOUSE_LEFT) { return down_ & button; }
  virtual void click(uint8_t button = MOUSE_LEFT) = 0;
  virtual void buttons(uint8_t now) = 0;

 protected:
  USBHID hid_;
  uint8_t down_ = 0;
};
/** The usual mouse: it says how far it moved. */
class USBHIDRelativeMouse : public USBHIDMouseBase {
 public:
  void move(int8_t x, int8_t y, int8_t wheel = 0, int8_t pan = 0);
  void click(uint8_t button = MOUSE_LEFT) override;
  void buttons(uint8_t now) override;
};
/** Like the pen of a tablet: it says where it is. 0 to 32767 is the whole screen. */
class USBHIDAbsoluteMouse : public USBHIDMouseBase {
 public:
  void move(int16_t x, int16_t y, int8_t wheel = 0, int8_t pan = 0);
  void click(uint8_t button = MOUSE_LEFT) override;
  void buttons(uint8_t now) override;

 private:
  int16_t x_ = 0, y_ = 0;
};
typedef USBHIDRelativeMouse USBHIDMouse;
#endif
