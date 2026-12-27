// Real life: a cable gets loose, the Wi-Fi goes away, the battery is weak.
// This sketch notices it, says so, and goes on.
// Needs the library "DHT sensor library" from Adafruit.
#include <WiFi.h>
#include <Preferences.h>
#include <DHT.h>
#include "arduino_secrets.h"  // name and password of the router

const int ALARM = 26;                  // red light: something is wrong
const unsigned long EVERY = 2000;      // the sensor is slow
DHT dht(4, DHT22);
Preferences memory;                    // stays when the power is gone

float lastGood = NAN;
int failed = 0;                        // readings without an answer, one after the other
bool online = false;
unsigned long lastReading = 0;

void setup() {
  Serial.begin(115200);
  pinMode(ALARM, OUTPUT);
  dht.begin();

  memory.begin("station");
  if (esp_reset_reason() == ESP_RST_BROWNOUT) {
    int times = memory.getInt("weak", 0) + 1;
    memory.putInt("weak", times);
    Serial.printf("Weak battery: restart number %d.\n", times);
  }
  WiFi.mode(WIFI_STA);
  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);   // it also connects again by itself
}

void loop() {
  bool now = WiFi.status() == WL_CONNECTED;
  if (now != online) {
    online = now;
    Serial.println(online ? "Wi-Fi: connected" : "Wi-Fi: lost. The sensor goes on.");
  }

  if (millis() - lastReading >= EVERY) {
    lastReading = millis();
    float t = dht.readTemperature();
    if (isnan(t)) {
      failed++;
      if (failed == 2) Serial.println("Sensor: no answer. Check the cable.");   // one time can happen
    } else {
      if (failed >= 2) Serial.println("Sensor: it answers again.");
      failed = 0;
      lastGood = t;
    }
    if (isnan(lastGood)) Serial.println("No value until now.");
    else Serial.printf("%.1f C%s\n", lastGood, failed ? " (old value)" : "");
  }
  digitalWrite(ALARM, failed >= 2 || !online);
  delay(20);
}
