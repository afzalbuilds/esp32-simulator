// The next sketch comes over Wi-Fi, straight from this window. Try it:
// 1. Press Start, and wait for the word "Version" on the display.
// 2. Change VERSION to 2. Do not press Start: press the button "…", then "Send the sketch over Wi-Fi".
// On your desk, the Arduino IDE shows such a board in its list of ports, with its name.
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <ArduinoOTA.h>
#include <WiFi.h>
#include "arduino_secrets.h"   // name and password of the router

const int VERSION = 1;
Adafruit_SSD1306 display(128, 64, &Wire, -1);   // -1: this display has no reset pin

void show(const char *title, int number, int percent = 0) {
  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print(title);
  display.setTextSize(3);
  display.setCursor(0, 18);
  display.print(number);
  display.fillRect(0, 54, percent * 128 / 100, 8, SSD1306_WHITE);
  display.display();
}

void progress(unsigned int now, unsigned int all) {
  static int last = -1;
  int percent = now * 100ULL / all;
  if (percent / 10 != last) show("New sketch, percent", percent, percent);   // not too often: the display is slow
  last = percent / 10;
}

void setup() {
  Serial.begin(115200);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);
  show("Wi-Fi...", 0);

  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(200);

  ArduinoOTA.setHostname("my-board");
  // ArduinoOTA.setPassword("a good password");   // without it, everybody in your Wi-Fi can send a sketch
  ArduinoOTA.onProgress(progress);
  ArduinoOTA.onEnd([]() { Serial.println("The new sketch is here"); });
  ArduinoOTA.onError([](ota_error_t error) { Serial.printf("Error %u\n", error); });
  ArduinoOTA.begin();
  show("Version", VERSION);
  Serial.printf("Version %d waits for a new sketch\n", VERSION);
}

void loop() {
  ArduinoOTA.handle();   // looks if a sketch comes. The new sketch needs this, too, or it was the last one over Wi-Fi
  delay(10);
}
