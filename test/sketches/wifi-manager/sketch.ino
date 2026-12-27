// WiFiManager: without a known Wi-Fi the board opens a network of its own with a page for the settings.
#include <WiFiManager.h>

WiFiManager wm;

void setup() {
  Serial.begin(115200);
  bool ok = wm.autoConnect("AutoConnectAP", "password");
  Serial.println(ok ? "Connected to " + WiFi.SSID() : String("No connection"));
}

void loop() { delay(100); }
