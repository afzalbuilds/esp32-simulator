// A new sketch over Wi-Fi with ArduinoOTA on a Raspberry Pi Pico W. The board keeps it in its area for files, and copies it at the next start.
#include <ArduinoOTA.h>
#include <LittleFS.h>
#include <WiFi.h>

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("I am the old sketch.");
  LittleFS.begin();
  File f = LittleFS.open("note.txt", "w");
  f.print("hello from before");
  f.close();
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  ArduinoOTA.setHostname("shelf");
  ArduinoOTA.setPassword("open sesame");
  ArduinoOTA.onStart([] { Serial.println("start"); });
  ArduinoOTA.onEnd([] { Serial.println("end"); });
  ArduinoOTA.onError([](ota_error_t e) { Serial.printf("error %d\n", e); });
  ArduinoOTA.begin();
  Serial.printf("I am %s, with Wi-Fi\n", ArduinoOTA.getHostname().c_str());
}

void loop() {
  ArduinoOTA.handle();
  delay(5);
}
