// The usual mistakes with a USB keyboard: the wrong USB Mode, no begin(), and a key before the computer knows the keyboard.
#include "USB.h"
#include "USBHIDKeyboard.h"

USBHIDKeyboard Keyboard;

void setup() {
  Serial.begin(115200);
  Keyboard.print("a");
  Keyboard.begin();
  Keyboard.print("b");
  USB.begin();
  Keyboard.print("c");
  delay(1500);
  Keyboard.print("de\x01");
  Keyboard.write('f');
  Serial.println(ARDUINO_USB_MODE);
}

void loop() { delay(10); }
