// The ESP32 has two SPI buses for a sketch, but this board has three things with SPI. So the touch panel and the memory card share one bus, each with its own pins.
// The answers come only from the MISO pin of the last begin(). end() stops the bus for both. And begin() stops it when its pin still belongs to an older begin().
// Real firmware does the same: see spi-pins, too.
#include <SD.h>
#include <SPI.h>

SPIClass touchBus(VSPI), twin(VSPI);   // SPI, which the memory card uses, is VSPI, too

int pressure() {           // about 1500 under a finger, and 0 without one
  touchBus.beginTransaction(SPISettings(2000000, MSBFIRST, SPI_MODE0));
  digitalWrite(33, LOW);
  touchBus.transfer(0xB1);
  int z1 = touchBus.transfer16(0xC0) >> 3, z2 = touchBus.transfer16(0) >> 3;
  digitalWrite(33, HIGH);
  touchBus.endTransaction();
  return z1 + 4095 - z2;
}
bool fileWorks() {
  File f = SD.open("/number.txt", FILE_WRITE);
  if (!f) return false;
  f.print("42");
  f.close();
  f = SD.open("/number.txt");
  int n = f ? f.parseInt() : 0;
  f.close();
  return n == 42;
}

void setup() {
  Serial.begin(115200);
  pinMode(33, OUTPUT);
  digitalWrite(33, HIGH);
  Serial.println("Type T, C: begin. t, c: does it work? e, E: end. 2: a second object for the touch panel");
}

void loop() {
  int p;
  switch (Serial.read()) {
    case 'T': Serial.printf("The touch panel begins: %d\n", touchBus.begin(25, 39, 32, 33)); break;
    case 'C': Serial.printf("The card begins: %d\n", SD.begin(5)); break;
    case 't': p = pressure(); Serial.printf("The touch panel %s\n", p > 1000 && p < 2000 ? "works" : "does not work"); break;
    case 'c': Serial.printf("The card %s\n", fileWorks() ? "works" : "does not work"); break;
    case 'e': touchBus.end(); Serial.println("The touch panel ends"); break;
    case '2': Serial.printf("The twin begins: %d\n", twin.begin(25, 39, 32, 33)); break;
    case 'E': SD.end(); SPI.end(); Serial.println("The card ends"); break;
  }
  delay(5);
}
