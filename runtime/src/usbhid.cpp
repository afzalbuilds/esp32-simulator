// The ESP32-S3 as a USB keyboard, mouse or game controller. The sketch makes the same reports as on the real chip. The computer that gets them is
// in the server, see server/computer.mjs. The lines:   h + name maker vid pid: the board is connected as a new device   h id data: a report
// From the server:   h leds: Caps Lock and the other lights of the keyboard
#include <algorithm>
#include <cstring>
#include <mutex>
#include <vector>

#include "../include/Arduino.h"
#include "../include/USB.h"
#include "../include/USBHID.h"
#include "../include/USBHIDKeyboard.h"
#include "../include/USBHIDMouse.h"
#include "../include/freertos/queue.h"
#include "sim.h"
#include "tasks.h"

using namespace sim;

ESPUSB USB;
esp_event_base_t ARDUINO_USB_EVENTS = "ARDUINO_USB_EVENTS", ARDUINO_USB_HID_KEYBOARD_EVENTS = "ARDUINO_USB_HID_KEYBOARD_EVENTS";
/** A real computer needs about this time until it knows the new device and asks it for its keys. */
constexpr uint64_t kKnown = 700000;
static std::mutex mutex;
#define ALONE std::lock_guard<std::mutex> lock(mutex)
static bool connected = false; static uint64_t since = 0;   // since when the board is connected

// ---------- the functions of the sketch for events, in a task of their own ----------
struct UsbListener { esp_event_base_t base; int32_t id; esp_event_handler_t f; void *who; };
struct UsbEvent { esp_event_base_t base; int32_t id; uint8_t data; };
static std::vector<UsbListener> listeners;
static QueueHandle_t events = nullptr;
static void eventTask(void *) {
  for (UsbEvent e;;) {
    if (xQueueReceive(events, &e, portMAX_DELAY) != pdTRUE) continue;
    std::vector<UsbListener> now;
    { ALONE; now = listeners; }
    for (auto &l : now) if (l.base == e.base && (l.id < 0 || l.id == e.id)) l.f(l.who, e.base, e.id, &e.data);
  }
}
static void listen(esp_event_base_t base, int32_t id, esp_event_handler_t f, void *who) {
  if (!f) return;
  if (!events) { events = xQueueCreate(16, sizeof(UsbEvent)); xTaskCreate(eventTask, "arduino_usb_events", 4096, nullptr, 24, nullptr); }
  ALONE; listeners.push_back({base, id, f, who});
}
static void tell(esp_event_base_t base, int32_t id, uint8_t data = 0) { UsbEvent e = {base, id, data}; if (events) xQueueSend(events, &e, 0); }
void sim::keyboardLights(int leds) { tell(ARDUINO_USB_HID_KEYBOARD_EVENTS, ARDUINO_USB_HID_KEYBOARD_LED_EVENT, static_cast<uint8_t>(leds)); }

// ---------- the device ----------
static void connect(uint64_t when) {
  { ALONE; if (connected) return; connected = true; since = when; }
  auto coded = [](const String &s) { return s.length() ? hex(s.c_str(), s.length()) : std::string("-"); };
  queue("h + " + coded(USB.productName()) + " " + coded(USB.manufacturerName()) + " " + std::to_string(USB.VID()) + " " + std::to_string(USB.PID())); flushQueue();
  tell(ARDUINO_USB_EVENTS, ARDUINO_USB_STARTED_EVENT);
}
bool ESPUSB::start(bool otherMode) {
  if (otherMode && board.usb) hint("USB.begin() takes the USB socket away from Serial. On the real board, the Serial Monitor hears nothing any more. Click the board, open \"Tools\", and choose the USB Mode \"USB-OTG (TinyUSB)\". Then both work.");
  connect(now());
  return true;
}
ESPUSB::operator bool() const { ALONE; return connected; }
void ESPUSB::onEvent(arduino_usb_event_t event, esp_event_handler_t callback) { listen(ARDUINO_USB_EVENTS, event, callback, this); }
ESPUSB::ESPUSB() : vid_(board.usbVid), pid_(board.usbPid), product_(board.usbName), maker_(board.usbMaker) {}
template <class T> bool ESPUSB::keep(T &here, const T &value) {
  { ALONE; if (!connected) { here = value; return true; } }
  hint("The names and numbers of the USB device must be set before USB.begin().%s", since ? "" : " Here Serial goes through USB, too, so the board has done that before setup(). They cannot change any more.");
  return false;
}
template bool ESPUSB::keep(uint16_t &, const uint16_t &);
template bool ESPUSB::keep(String &, const String &);

void USBHID::start(bool otherMode) { on_ = true; if (!otherMode && board.usb) connect(0); }
bool USBHID::ready() { ALONE; return connected && now() >= since + kKnown; }
bool USBHID::SendReport(uint8_t id, const void *data, size_t size, uint32_t) {
  if (inInterrupt()) { hint("A key or a move of the mouse cannot be sent from an interrupt. The real board restarts there. Set a variable in the interrupt, and send in loop()."); return false; }
  checkpoint();
  if (!on_) { hint("The keyboard or the mouse needs its begin() before the first key or move."); return false; }
  if (!ready()) {
    { ALONE; if (connected) { hint("The computer did not know the new USB device yet, so this key or move got lost. After USB.begin(), wait with delay(1000)."); return false; } }
    hint("USB.begin() is missing. The computer does not see the keyboard or the mouse.");
    return false;
  }
  queue("h " + std::to_string(id) + " " + hex(data, size)); flushQueue();
  waitUntil((now() / 1000 + 1) * 1000);   // the computer asks once in a millisecond
  return true;
}

// ---------- the keyboard ----------
const uint8_t KeyboardLayout_en_US[128] = {
  0, 0, 0, 0, 0, 0, 0, 0, 0x2A, 0x2B, 0x28, 0, 0, 0, 0, 0,
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  0x2C, 0x9E, 0xB4, 0xA0, 0xA1, 0xA2, 0xA4, 0x34, 0xA6, 0xA7, 0xA5, 0xAE, 0x36, 0x2D, 0x37, 0x38,
  0x27, 0x1E, 0x1F, 0x20, 0x21, 0x22, 0x23, 0x24, 0x25, 0x26, 0xB3, 0x33, 0xB6, 0x2E, 0xB7, 0xB8,
  0x9F, 0x84, 0x85, 0x86, 0x87, 0x88, 0x89, 0x8A, 0x8B, 0x8C, 0x8D, 0x8E, 0x8F, 0x90, 0x91, 0x92,
  0x93, 0x94, 0x95, 0x96, 0x97, 0x98, 0x99, 0x9A, 0x9B, 0x9C, 0x9D, 0x2F, 0x31, 0x30, 0xA3, 0xAD,
  0x35, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0A, 0x0B, 0x0C, 0x0D, 0x0E, 0x0F, 0x10, 0x11, 0x12,
  0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1A, 0x1B, 0x1C, 0x1D, 0xAF, 0xB1, 0xB0, 0xB5, 0
};
constexpr uint8_t kShift = 0x80, kAltGr = 0x40, kShiftKey = 0xE1;
void USBHIDKeyboard::onEvent(arduino_usb_hid_keyboard_event_t event, esp_event_handler_t callback) { listen(ARDUINO_USB_HID_KEYBOARD_EVENTS, event, callback, this); }
void USBHIDKeyboard::sendReport(KeyReport *report) { hid_.SendReport(HID_REPORT_ID_KEYBOARD, report, sizeof(*report)); }
size_t USBHIDKeyboard::change(uint8_t key, bool down) {
  uint8_t code = 0;
  if (key >= 0x88) code = key - 0x88;
  else if (key >= 0x80) code = 0xE0 + (key - 0x80);
  else {
    uint8_t m = map_[key];
    if (!m) return 0;
    code = m & 0x3F;
    if (code == 0x32) code = 0x64;   // the key next to the left Shift, which American keyboards do not have
    uint8_t with = (m & kShift && !shiftAlone_ ? 2 : 0) | (m & kAltGr ? 0x40 : 0);
    if (m & kShift && shiftAlone_) { if (down) pressRaw(kShiftKey); else { releaseRaw(code); code = kShiftKey; } }
    now_.modifiers = down ? now_.modifiers | with : now_.modifiers & ~with;
  }
  return down ? pressRaw(code) : releaseRaw(code);
}
size_t USBHIDKeyboard::pressRaw(uint8_t key) {
  uint8_t *end = now_.keys + 6;
  if (key >= 0xE0 && key < 0xE8) now_.modifiers |= 1 << (key - 0xE0);
  else if (!key || key >= 0xA5) { if (!now_.modifiers) return 0; }
  else if (std::find(now_.keys, end, key) == end) {
    uint8_t *place = std::find(now_.keys, end, 0);
    if (place == end) { hint("A USB keyboard can hold six keys at the same time. Call release() or releaseAll() for the others."); return 0; }
    *place = key;
  }
  sendReport(&now_);
  return 1;
}
size_t USBHIDKeyboard::releaseRaw(uint8_t key) {
  if (key >= 0xE0 && key < 0xE8) now_.modifiers &= ~(1 << (key - 0xE0));
  else if (key) std::replace(now_.keys, now_.keys + 6, key, static_cast<uint8_t>(0));
  sendReport(&now_);
  return 1;
}
void USBHIDKeyboard::releaseAll() { now_ = {}; sendReport(&now_); }
size_t USBHIDKeyboard::write(uint8_t letter) {
  size_t done = press(letter);
  if (!done && letter < 0x80 && letter != '\r') hint("The American keyboard has no key for the letter with the number %d.", letter);
  release(letter);
  return done;
}
size_t USBHIDKeyboard::write(const uint8_t *text, size_t size) {
  size_t done = 0;
  for (size_t i = 0; i < size; i++) {
    if (text[i] == '\r') continue;
    if (!write(text[i])) break;
    done++;
  }
  return done;
}

// ---------- the mouse ----------
static uint8_t low(int v) { return static_cast<uint8_t>(v & 255); }
void USBHIDRelativeMouse::move(int8_t x, int8_t y, int8_t wheel, int8_t pan) { uint8_t r[] = {down_, low(x), low(y), low(wheel), low(pan)}; hid_.SendReport(HID_REPORT_ID_MOUSE, r, sizeof(r)); }
void USBHIDRelativeMouse::buttons(uint8_t now) { if (now != down_) { down_ = now; move(0, 0); } }
void USBHIDRelativeMouse::click(uint8_t button) { down_ = button; move(0, 0); down_ = 0; move(0, 0); }
void USBHIDAbsoluteMouse::move(int16_t x, int16_t y, int8_t wheel, int8_t pan) { x_ = x; y_ = y; uint8_t r[] = {down_, low(x), low(x >> 8), low(y), low(y >> 8), low(wheel), low(pan)}; hid_.SendReport(HID_REPORT_ID_MOUSE, r, sizeof(r)); }
void USBHIDAbsoluteMouse::buttons(uint8_t now) { if (now != down_) { down_ = now; move(x_, y_); } }
void USBHIDAbsoluteMouse::click(uint8_t button) { down_ = button; move(x_, y_); down_ = 0; move(x_, y_); }
