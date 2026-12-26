// Wi-Fi: connect, watch the signal, and come back after a break.
#include <WiFi.h>
#include "arduino_secrets.h"  // name and password of the router

unsigned long lastReport = 0;
bool wasConnected = false;

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  Serial.print("Connecting to ");
  Serial.println(SECRET_SSID);
}

void loop() {
  bool connected = WiFi.status() == WL_CONNECTED;

  if (connected != wasConnected) {
    wasConnected = connected;
    if (connected) {
      Serial.print("Connected. IP address: ");
      Serial.println(WiFi.localIP());
    } else {
      Serial.println("Connection lost");
    }
  }
  if (connected && millis() - lastReport > 2000) {
    lastReport = millis();
    Serial.printf("Signal %d dBm\n", (int)WiFi.RSSI());
  }
  delay(50);
}
