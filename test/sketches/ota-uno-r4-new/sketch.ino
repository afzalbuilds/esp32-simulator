// The new sketch for the test ota-uno-r4.
#include <EEPROM.h>
#include <WiFiS3.h>

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println("I am the new sketch.");
  Serial.print("EEPROM "); Serial.println(EEPROM.read(3));
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  Serial.println("ready");
}

void loop() {}
