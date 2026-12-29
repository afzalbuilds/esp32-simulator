// A USB keyboard on all boards with the ESP32-S3: restart, deep sleep, and a lot of text at the Serial Monitor while keys go out.
#include <USB.h>
#include <USBHIDKeyboard.h>

USBHIDKeyboard Keyboard;
RTC_DATA_ATTR int starts = 0;

void setup() {
  Serial.begin(115200);
  Keyboard.begin();
  USB.begin();
  delay(1500);
  starts++;
  Serial.printf("start %d, %s by %s\n", starts, USB.productName(), USB.manufacturerName());
  Keyboard.print("start");
  Keyboard.println(starts);
}

void loop() {
  if (!Serial.available()) { delay(5); return; }
  char c = Serial.read();
  if (c == 'r') ESP.restart();
  if (c == 's') { esp_sleep_enable_timer_wakeup(1000000); esp_deep_sleep_start(); }
  if (c == 't') {
    for (int i = 0; i < 200; i++) { Serial.printf("line %d of a long text\n", i); if (i % 50 == 0) Keyboard.write('0' + i / 50); }
    Serial.println("all sent");
  }
}
