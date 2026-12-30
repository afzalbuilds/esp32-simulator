// The USB port of the ESP32-S3 as a device of its own: the computer sees a keyboard or a mouse, and not only a serial port.
#pragma once
#include "Arduino.h"
#ifndef ARDUINO_USB_MODE
#define ARDUINO_USB_MODE 1
#endif
#include "esp_event.h"
#if CONFIG_IDF_TARGET_ESP32S3 || defined(SIM_CORE)   // the core of the simulator is built once for all boards
typedef void (*esp_event_handler_t)(void *arg, esp_event_base_t base, int32_t id, void *data);
extern esp_event_base_t ARDUINO_USB_EVENTS;
typedef enum { ARDUINO_USB_ANY_EVENT = -1, ARDUINO_USB_STARTED_EVENT = 0, ARDUINO_USB_STOPPED_EVENT, ARDUINO_USB_SUSPEND_EVENT, ARDUINO_USB_RESUME_EVENT, ARDUINO_USB_MAX_EVENT } arduino_usb_event_t;
typedef union { struct { bool remote_wakeup_en; } suspend; } arduino_usb_event_data_t;

class ESPUSB {
 public:
  ESPUSB();
  /** With the setting "USB-OTG (TinyUSB)", the USB port works already before setup(), because Serial goes through it, too. */
  bool begin() { return start(ARDUINO_USB_MODE); }
  operator bool() const;
  void onEvent(esp_event_handler_t callback) { onEvent(ARDUINO_USB_ANY_EVENT, callback); }
  void onEvent(arduino_usb_event_t event, esp_event_handler_t callback);
  bool VID(uint16_t v) { return keep(vid_, v); }
  uint16_t VID() const { return vid_; }
  bool PID(uint16_t v) { return keep(pid_, v); }
  uint16_t PID() const { return pid_; }
  bool firmwareVersion(uint16_t v) { return keep(firmware_, v); }
  uint16_t firmwareVersion() const { return firmware_; }
  bool usbVersion(uint16_t v) { return keep(version_, v); }
  uint16_t usbVersion() const { return version_; }
  bool usbPower(uint16_t mA) { return keep(power_, mA); }
  uint16_t usbPower() const { return power_; }
  bool productName(const char *name) { return keep(product_, String(name)); }
  const char *productName() const { return product_.c_str(); }
  bool manufacturerName(const char *name) { return keep(maker_, String(name)); }
  const char *manufacturerName() const { return maker_.c_str(); }
  bool serialNumber(const char *name) { return keep(serial_, String(name)); }
  const char *serialNumber() const { return serial_.c_str(); }

 private:
  bool start(bool otherMode);
  template <class T> bool keep(T &here, const T &value);   // only before begin()
  uint16_t vid_, pid_, firmware_ = 0x100, version_ = 0x200, power_ = 500;
  String product_, maker_, serial_ = "0";
};
extern ESPUSB USB;
#endif
