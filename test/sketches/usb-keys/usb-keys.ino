// Every kind of key and move, and what the computer makes of it.
#include <USB.h>
#include <USBHIDKeyboard.h>
#include <USBHIDMouse.h>
#include <USBHIDConsumerControl.h>
#include <USBHIDSystemControl.h>

USBHIDKeyboard Keyboard;
USBHIDMouse Mouse;
USBHIDConsumerControl Media;
USBHIDSystemControl System;

void lights(void *, esp_event_base_t base, int32_t id, void *data) {
  auto *e = (arduino_usb_hid_keyboard_event_data_t *)data;
  if (base == ARDUINO_USB_HID_KEYBOARD_EVENTS && id == ARDUINO_USB_HID_KEYBOARD_LED_EVENT) Serial.printf("Caps %d, Num %d\n", e->capslock, e->numlock);
}

void setup() {
  Serial.begin(115200);
  Keyboard.onEvent(lights);
  Keyboard.begin();
  Mouse.begin();
  Media.begin();
  System.begin();
  USB.productName("My keys");
  USB.begin();
  delay(1500);
  Serial.println("ready");
}

void loop() {
  if (!Serial.available()) { delay(5); return; }
  char c = Serial.read();
  if (c == 'a') Serial.printf("sent %u\n", (unsigned)Keyboard.print("Hello, World! #1 [a_b] {C} \\ | ~`"));
  if (c == 'b') { Keyboard.println(); Keyboard.print("abd"); Keyboard.write(KEY_BACKSPACE); Keyboard.write('c'); }
  if (c == 'c') { Keyboard.press(KEY_LEFT_CTRL); Keyboard.press('a'); Keyboard.releaseAll(); Keyboard.print("new"); }
  if (c == 'd') { Keyboard.press('x'); delay(1000); Keyboard.releaseAll(); }
  if (c == 'e') Keyboard.write(KEY_CAPS_LOCK), Keyboard.print("aB1");
  if (c == 'f') { Mouse.move(100, -50); Mouse.press(MOUSE_LEFT); Mouse.move(20, 20, -3); Mouse.release(); Mouse.click(MOUSE_RIGHT); }
  if (c == 'g') { Media.press(CONSUMER_CONTROL_VOLUME_INCREMENT); Media.release(); Media.press(CONSUMER_CONTROL_PLAY_PAUSE); Media.release(); }
  if (c == 'h') { System.press(SYSTEM_CONTROL_STANDBY); System.release(); }
  if (c == 'i') { for (char k = 'a'; k < 'h'; k++) Serial.printf("%u", (unsigned)Keyboard.press(k)); Keyboard.releaseAll(); Serial.println(); }
  if (c == 'j') { uint32_t start = micros(); Keyboard.print("0123456789"); uint32_t us = micros() - start; Serial.printf("%s\n", us > 15000 && us < 60000 ? "right time" : String(us).c_str()); }
  if (c == 'k') { Keyboard.setShiftKeyReports(true); Keyboard.write('Q'); Keyboard.setShiftKeyReports(false); }
}
