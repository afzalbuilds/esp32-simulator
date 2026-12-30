// I2C on both buses, SPI and the serial port at the pins 0 and 1. One letter over Serial asks for one answer.
#include <Wire.h>
#include <SPI.h>
void hex(int x) { Serial.print(' '); if (x < 16) Serial.print('0'); Serial.print(x, HEX); }
#if WIRE_HOWMANY > 1
#define SECOND Wire1
#else
#define SECOND Wire
#endif
void setup() {
  Serial.begin(115200);
  Serial1.begin(9600);
  Wire.begin(); if (&SECOND != &Wire) SECOND.begin();
  SPI.begin(); pinMode(10, OUTPUT); digitalWrite(10, HIGH);
  while (!Serial) delay(1);
  Serial.println("ready");
}
void scan(TwoWire& w) { for (int a = 8; a < 120; a++) { w.beginTransmission(a); if (w.endTransmission() == 0) hex(a); } }
void loop() {
  while (Serial1.available()) { Serial.print("one"); hex(Serial1.read()); Serial.println(); }
  switch (Serial.read()) {
    case 's': Serial.print("found"); scan(Wire); Serial.print(" and"); if (&SECOND != &Wire) scan(SECOND); Serial.println("."); break;
    case 'w': Wire.beginTransmission(0x3c); Wire.write(0x12); Wire.write(0x34); Wire.write(0x56); Serial.print("written "); Serial.println(Wire.endTransmission()); break;
    case 'x': Wire.beginTransmission(0x3d); Wire.write(0x12); Serial.print("nobody "); Serial.println(Wire.endTransmission()); break;
    case 'r': {
      Wire.beginTransmission(0x68); Wire.write(0x3b); Wire.endTransmission(false);
      int n = Wire.requestFrom(0x68, 6); Serial.print("read "); Serial.print(n); Serial.print(':');
      while (Wire.available()) hex(Wire.read());
      Serial.println("."); break;
    }
    case 'p': {
      SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0)); digitalWrite(10, LOW);
      int a = SPI.transfer(0x9f), b = SPI.transfer(0x01), c = SPI.transfer16(0x0203);
      digitalWrite(10, HIGH); SPI.endTransaction(); Serial.print("spi"); hex(a); hex(b); hex(c >> 8); hex(c & 255); Serial.println("."); break;
    }
    case 'b': { static uint8_t many[600]; for (int i = 0; i < 600; i++) many[i] = i; digitalWrite(10, LOW); SPI.transfer(many, 600); digitalWrite(10, HIGH); Serial.println("sent"); break; }
    case 'u': Serial1.print("hello pins"); Serial.println("told"); break;
  }
}
