// I2C, SPI and the two serial ports at pins. One letter over USB asks for one answer.
#include <Wire.h>
#include <SPI.h>
void setup() {
  Serial.begin(115200);
  Serial1.begin(9600);
  Serial2.setTX(8); Serial2.setRX(9); Serial2.begin(115200);
  Wire.begin();
  Wire1.setSDA(6); Wire1.setSCL(7); Wire1.begin();
  SPI.begin(); pinMode(17, OUTPUT); digitalWrite(17, HIGH);
  while (!Serial) delay(1);
  Serial.println("ready");
}
void scan(TwoWire& w) { for (int a = 8; a < 120; a++) { w.beginTransmission(a); if (w.endTransmission() == 0) Serial.printf(" %02x", a); } }
void loop() {
  while (Serial1.available()) Serial.printf("one %02x\n", Serial1.read());
  while (Serial2.available()) Serial.printf("two %02x\n", Serial2.read());
  switch (Serial.read()) {
    case 's': Serial.print("found"); scan(Wire); Serial.print(" and"); scan(Wire1); Serial.println("."); break;
    case 'w': Wire.beginTransmission(0x3c); Wire.write(0x12); Wire.write(0x34); Wire.write(0x56); Serial.printf("written %d\n", Wire.endTransmission()); break;
    case 'x': Wire.beginTransmission(0x3d); Wire.write(0x12); Serial.printf("nobody %d\n", Wire.endTransmission()); break;
    case 'r': {
      Wire.beginTransmission(0x68); Wire.write(0x3b); Wire.endTransmission(false);
      int n = Wire.requestFrom(0x68, 6); Serial.printf("read %d:", n);
      while (Wire.available()) Serial.printf(" %02x", Wire.read());
      Serial.println("."); break;
    }
    case 'p': {
      SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0)); digitalWrite(17, LOW);
      int a = SPI.transfer(0x9f), b = SPI.transfer(0x01), c = SPI.transfer16(0x0203);
      digitalWrite(17, HIGH); SPI.endTransaction(); Serial.printf("spi %02x %02x %04x\n", a, b, c); break;
    }
    case 'b': { uint8_t many[600]; for (int i = 0; i < 600; i++) many[i] = i; digitalWrite(17, LOW); SPI.transfer(many, nullptr, 600); digitalWrite(17, HIGH); Serial.println("sent"); break; }
    case 'u': Serial1.print("hello pins"); Serial2.write(0xa5); Serial.println("told"); break;
  }
}
