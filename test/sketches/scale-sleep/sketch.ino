// The chip HX711 of a scale sleeps while its clock line stays HIGH. After that it begins a new measurement.
#include <HX711.h>

HX711 scale;

void setup() {
  Serial.begin(115200);
  scale.begin(18, 19);       // DT, SCK
  scale.set_scale(420);
  scale.set_offset(8000);
  Serial.printf("First %.0f g\n", scale.get_units());
}

void loop() {
  delay(300);                // the next value is ready, and nobody takes it
  scale.power_down();
  delay(100);
  scale.power_up();
  Serial.printf("Again %.0f g\n", scale.get_units());
}
