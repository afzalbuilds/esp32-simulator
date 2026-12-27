// Asks a weather service. The answer is JSON, and the library ArduinoJson finds the values in it.
#include <Adafruit_SSD1306.h>
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include "arduino_secrets.h"   // name and password of the router

// The data comes from Open-Meteo.com. No key is necessary. Put the position of your town here.
const char *ADDRESS = "http://api.open-meteo.com/v1/forecast?latitude=52.52&longitude=13.41&current=temperature_2m,wind_speed_10m";

Adafruit_SSD1306 display(128, 64, &Wire);

void show(float celsius, float wind) {
  display.clearDisplay();
  display.setTextColor(SSD1306_WHITE);
  display.setTextSize(3);
  display.setCursor(0, 4);
  display.printf("%.1f", celsius);
  display.setTextSize(1);
  display.setCursor(0, 44);
  display.printf("Wind %.0f km/h", wind);
  display.display();
}

void setup() {
  Serial.begin(115200);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
  display.display();
  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(200);
  Serial.println("Connected");
}

void loop() {
  HTTPClient http;
  http.begin(ADDRESS);
  int answer = http.GET();
  if (answer == HTTP_CODE_OK) {
    JsonDocument doc;
    DeserializationError error = deserializeJson(doc, http.getString());
    if (error) {
      Serial.printf("Cannot read the answer: %s\n", error.c_str());
    } else {
      float celsius = doc["current"]["temperature_2m"], wind = doc["current"]["wind_speed_10m"];
      Serial.printf("Outside: %.1f C, wind %.0f km/h\n", celsius, wind);
      show(celsius, wind);
    }
  } else {
    Serial.printf("No weather: %s\n", http.errorToString(answer).c_str());
  }
  http.end();
  delay(60000);   // the service is free, so do not ask too often
}
