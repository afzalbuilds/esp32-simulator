// What stops an SPI bus: a second begin() with the same pins, end() of another object, and pinMode() for one of its pins.
// The real firmware says the same in every line. Only the first ESP32 is more friendly the usual way: SPI goes on after pinMode(), with a hint.
#include <SPI.h>

#ifdef VSPI
const int BUS = VSPI, OTHER_SCK = 14, OTHER_MISO = 27, OTHER_MOSI = 13;
#else
const int BUS = FSPI, OTHER_SCK = 2, OTHER_MISO = 3, OTHER_MOSI = 4;
#endif
SPIClass a(BUS), b(BUS);

void look(const char *when, SPIClass &bus) {   // a finger is on the touch display
  bus.beginTransaction(SPISettings(2000000, MSBFIRST, SPI_MODE0));
  digitalWrite(5, LOW);
  bus.transfer(0xB1);
  int z1 = bus.transfer16(0xC0) >> 3, z2 = bus.transfer16(0) >> 3;
  digitalWrite(5, HIGH);
  bus.endTransaction();
  Serial.printf("%s: %d %d\n", when, z1, z2);
}
void again() {   // both objects give their pins back, then only a begins
  a.end();
  b.end();
  a.end();
  a.begin(SCK, MISO, MOSI);
}

void setup() {
  Serial.begin(115200);
  pinMode(5, OUTPUT);
  digitalWrite(5, HIGH);
  while (Serial.read() != 'g') delay(10);   // the finger comes first

  a.begin(SCK, MISO, MOSI);
  look("One object", a);
  b.begin(SCK, MISO, MOSI);
  look("The same pins, second object", b);
  look("The same pins, first object", a);
  a.end();
  look("The first one ended", b);
  b.end();
  b.begin(SCK, MISO, MOSI);
  look("The second one again", b);

  again();
  b.begin(OTHER_SCK, MISO, OTHER_MOSI);
  look("Only the same MISO, first object", a);
  look("Only the same MISO, second object", b);
  again();
  b.begin(OTHER_SCK, OTHER_MISO, MOSI);
  a.end();
  look("The first one ended again", b);
  again();
  a.begin(SCK, MISO, MOSI);
  look("The same object twice", a);
  digitalWrite(MOSI, HIGH);
  look("After digitalWrite", a);

  pinMode(MOSI, OUTPUT);
  look("After pinMode of MOSI", a);
  again();
  look("Again", a);
  pinMode(MISO, INPUT);
  look("After pinMode of MISO", a);
  again();
  pinMode(SCK, OUTPUT);
  look("After pinMode of SCK", a);
  again();
  analogWrite(SCK, 20);
  look("After analogWrite of SCK", a);
}

void loop() { delay(10); }
