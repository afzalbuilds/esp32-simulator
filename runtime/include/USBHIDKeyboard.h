#pragma once
#include "Print.h"
#include "USBHID.h"
#if CONFIG_IDF_TARGET_ESP32S3 || defined(SIM_CORE)
// The modifiers are 0x80 to 0x87. Every other key without a letter is its number in the USB standard, plus 0x88.
#define KEY_LEFT_CTRL 0x80
#define KEY_LEFT_SHIFT 0x81
#define KEY_LEFT_ALT 0x82
#define KEY_LEFT_GUI 0x83
#define KEY_RIGHT_CTRL 0x84
#define KEY_RIGHT_SHIFT 0x85
#define KEY_RIGHT_ALT 0x86
#define KEY_RIGHT_GUI 0x87
#define KEY_SPACE 0x20
#define KEY_RETURN 0xB0
#define KEY_ESC 0xB1
#define KEY_BACKSPACE 0xB2
#define KEY_TAB 0xB3
#define KEY_CAPS_LOCK 0xC1
#define KEY_F1 0xC2
#define KEY_F2 0xC3
#define KEY_F3 0xC4
#define KEY_F4 0xC5
#define KEY_F5 0xC6
#define KEY_F6 0xC7
#define KEY_F7 0xC8
#define KEY_F8 0xC9
#define KEY_F9 0xCA
#define KEY_F10 0xCB
#define KEY_F11 0xCC
#define KEY_F12 0xCD
#define KEY_PRINT_SCREEN 0xCE
#define KEY_SCROLL_LOCK 0xCF
#define KEY_PAUSE 0xD0
#define KEY_INSERT 0xD1
#define KEY_HOME 0xD2
#define KEY_PAGE_UP 0xD3
#define KEY_DELETE 0xD4
#define KEY_END 0xD5
#define KEY_PAGE_DOWN 0xD6
#define KEY_RIGHT_ARROW 0xD7
#define KEY_LEFT_ARROW 0xD8
#define KEY_DOWN_ARROW 0xD9
#define KEY_UP_ARROW 0xDA
#define KEY_NUM_LOCK 0xDB
#define KEY_KP_SLASH 0xDC
#define KEY_KP_ASTERISK 0xDD
#define KEY_KP_MINUS 0xDE
#define KEY_KP_PLUS 0xDF
#define KEY_KP_ENTER 0xE0
#define KEY_KP_1 0xE1
#define KEY_KP_2 0xE2
#define KEY_KP_3 0xE3
#define KEY_KP_4 0xE4
#define KEY_KP_5 0xE5
#define KEY_KP_6 0xE6
#define KEY_KP_7 0xE7
#define KEY_KP_8 0xE8
#define KEY_KP_9 0xE9
#define KEY_KP_0 0xEA
#define KEY_KP_DOT 0xEB
#define KEY_MENU 0xED
#define KEY_F13 0xF0
#define KEY_F14 0xF1
#define KEY_F15 0xF2
#define KEY_F16 0xF3
#define KEY_F17 0xF4
#define KEY_F18 0xF5
#define KEY_F19 0xF6
#define KEY_F20 0xF7
#define KEY_F21 0xF8
#define KEY_F22 0xF9
#define KEY_F23 0xFA
#define KEY_F24 0xFB
#define LED_NUMLOCK 0x01
#define LED_CAPSLOCK 0x02
#define LED_SCROLLLOCK 0x04
#define LED_COMPOSE 0x08
#define LED_KANA 0x10

extern esp_event_base_t ARDUINO_USB_HID_KEYBOARD_EVENTS;
typedef enum { ARDUINO_USB_HID_KEYBOARD_ANY_EVENT = -1, ARDUINO_USB_HID_KEYBOARD_LED_EVENT = 0, ARDUINO_USB_HID_KEYBOARD_MAX_EVENT } arduino_usb_hid_keyboard_event_t;
typedef union {
  struct { uint8_t numlock : 1, capslock : 1, scrolllock : 1, compose : 1, kana : 1, reserved : 3; };
  uint8_t leds;
} arduino_usb_hid_keyboard_event_data_t;
/** For each letter its key. 0x80: with Shift, 0x40: with the right Alt, 0: this keyboard does not have it. Only the American keyboard is here. */
extern const uint8_t KeyboardLayout_en_US[128];
typedef struct { uint8_t modifiers, reserved, keys[6]; } KeyReport;

class USBHIDKeyboard : public Print {
 public:
  void begin(const uint8_t *layout = KeyboardLayout_en_US) { map_ = layout; hid_.begin(); }
  void end() { hid_.end(); }
  size_t write(uint8_t letter) override;
  size_t write(const uint8_t *text, size_t size) override;
  using Print::write;
  size_t press(uint8_t key) { return change(key, true); }
  size_t release(uint8_t key) { return change(key, false); }
  void releaseAll();
  size_t pressRaw(uint8_t key);
  size_t releaseRaw(uint8_t key);
  void sendReport(KeyReport *report);
  void setShiftKeyReports(bool on) { shiftAlone_ = on; }
  void onEvent(esp_event_handler_t callback) { onEvent(ARDUINO_USB_HID_KEYBOARD_ANY_EVENT, callback); }
  void onEvent(arduino_usb_hid_keyboard_event_t event, esp_event_handler_t callback);

 private:
  size_t change(uint8_t key, bool down);
  USBHID hid_;
  KeyReport now_ = {};
  const uint8_t *map_ = KeyboardLayout_en_US;
  bool shiftAlone_ = false;
};
#endif
