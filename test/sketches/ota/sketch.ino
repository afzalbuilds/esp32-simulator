// A new sketch over Wi-Fi with ArduinoOTA, all its functions, and all errors.
#include <ArduinoOTA.h>
#include <WiFi.h>
#include <esp_ota_ops.h>

bool deaf = false;

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.printf("I run in %s.\n", esp_ota_get_running_partition()->label);
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  ArduinoOTA.setHostname("desk");
  ArduinoOTA.setHostname("second");   // too late: the first name stays
  ArduinoOTA.setPassword("open sesame");
  ArduinoOTA.onStart([] { Serial.printf("start %d\n", ArduinoOTA.getCommand()); });
  ArduinoOTA.onProgress([](unsigned now, unsigned all) { static unsigned last = 1000; unsigned part = now * 4ULL / all; if (part != last) Serial.printf("part %u\n", part); last = part; });
  ArduinoOTA.onEnd([] { Serial.println("end"); });
  ArduinoOTA.onError([](ota_error_t e) { Serial.printf("error %d\n", e); });
  ArduinoOTA.begin();
  Serial.printf("I am %s\n", ArduinoOTA.getHostname().c_str());
}

void loop() {
  int c = Serial.read();
  if (c == 'd') { deaf = !deaf; Serial.printf("deaf %d\n", deaf); }
  if (c == 'k') { ArduinoOTA.setRebootOnSuccess(false); Serial.println("no restart"); }
  if (!deaf) ArduinoOTA.handle();
  delay(5);
}
