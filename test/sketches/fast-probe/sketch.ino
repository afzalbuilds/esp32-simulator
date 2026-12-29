// The MAX6675 on the real SPI bus. Read too often, it never finishes a measurement, and the old value comes again.
#include <SPI.h>
uint16_t get() { SPI.beginTransaction(SPISettings(4000000, MSBFIRST, SPI_MODE1)); digitalWrite(5, LOW); uint16_t v = SPI.transfer16(0); digitalWrite(5, HIGH); SPI.endTransaction(); return v; }
void setup() { Serial.begin(115200); pinMode(5, OUTPUT); digitalWrite(5, HIGH); SPI.begin(18, 19, 23); delay(400); Serial.printf("first %.2f\n", (get() >> 3) / 4.0); }
void loop() {
  int c = Serial.read();
  if (c == 'f') { for (int i = 0; i < 20; i++) { get(); delay(50); } Serial.printf("fast %.2f\n", (get() >> 3) / 4.0); }
  if (c == 's') { get(); delay(300); uint16_t v = get(); Serial.printf("slow %.2f, off %d\n", (v >> 3) / 4.0, v >> 2 & 1); }
  delay(5);
}
