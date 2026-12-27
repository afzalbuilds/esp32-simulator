// The receiver sends lines of text like $GPRMC,... The library TinyGPSPlus finds the numbers in it.
#include <TinyGPSPlus.h>

TinyGPSPlus gps;

void setup() {
  Serial.begin(115200);
  Serial2.begin(9600, SERIAL_8N1, 16, 17);   // RX2, TX2
  Serial.println("Waiting for the satellites");
}

void loop() {
  while (Serial2.available()) gps.encode(Serial2.read());

  static unsigned long last = 0;
  if (millis() - last < 2000) return;
  last = millis();

  if (gps.charsProcessed() < 10) {
    Serial.println("Nothing comes from the receiver. Check the wires.");
  } else if (!gps.location.isValid() || gps.location.age() > 3000) {
    Serial.println("No position. The receiver must see the sky.");
  } else {
    Serial.printf("%.4f, %.4f, %.0f m high, %.0f km/h, %d satellites\n", gps.location.lat(), gps.location.lng(), gps.altitude.meters(), gps.speed.kmph(), (int)gps.satellites.value());
  }
}
