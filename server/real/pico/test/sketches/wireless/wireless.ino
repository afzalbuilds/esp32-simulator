// A Pico W and a Pico 2 W: the light hangs on the wireless chip. The simulator knows the light, but not Wi-Fi
#include <WiFi.h>
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(115200);
  while (!Serial) delay(1);
  Serial.println("ready");
}
void loop() {
  switch (Serial.read()) {
    case '1': digitalWrite(LED_BUILTIN, HIGH); Serial.println("on"); break;
    case '0': digitalWrite(LED_BUILTIN, LOW); Serial.println("off"); break;
    case 'w': { uint32_t from = millis(); WiFi.setTimeout(1000); WiFi.begin("nobody", "nothing"); Serial.printf("wifi %d after %d s\n", WiFi.status() == WL_CONNECTED, (int)((millis() - from) / 1000)); break; }
  }
}
