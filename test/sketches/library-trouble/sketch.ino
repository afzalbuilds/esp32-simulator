// The compiler refuses OneWire 2.3.8 for the ESP32-C6, here and in the Arduino IDE. Its message is about registers, so the simulator says what it means.
#include <OneWire.h>

OneWire wire(D1);

void setup() {
  Serial.begin(115200);
  Serial.println(wire.reset() ? "Somebody is here" : "Nobody is here");
}

void loop() { delay(100); }
