// The PCF8574 in detail: the state after the start, pins that are HIGH only weakly, INT, two bytes, a chain with other chips, a wrong address.
#include <Wire.h>
const int CHIP = 0x3A, INT_PIN = 4;
volatile int falls = 0;
void IRAM_ATTR fell() { falls = falls + 1; }

void put(byte value) { Wire.beginTransmission(CHIP); Wire.write(value); Wire.endTransmission(); }
byte get() { Wire.requestFrom(CHIP, 1); return Wire.read(); }

void setup() {
  Serial.begin(115200);
  pinMode(INT_PIN, INPUT_PULLUP);
  Wire.begin();
  delay(200);
  attachInterrupt(INT_PIN, fell, FALLING);
  Serial.printf("Start: %02X\n", get());
  Wire.beginTransmission(0x20);
  Serial.printf("0x20: %d\n", Wire.endTransmission());
  put(0b11111101);
  Serial.printf("P1 low: %02X\n", get());
  Serial.printf("INT after my own change: %d\n", digitalRead(INT_PIN));

  // P2 is joined with GPIO 25. The board pulls it down, and the 1 of the chip is too weak against it.
  pinMode(25, OUTPUT);
  digitalWrite(25, LOW);
  delay(5);
  Serial.printf("INT: %d, falls: %d\n", digitalRead(INT_PIN), falls);
  int pins = get(); Serial.printf("P2 pulled down: %02X, INT: %d\n", pins, digitalRead(INT_PIN));
  digitalWrite(25, HIGH);
  delay(5);
  Serial.printf("INT: %d\n", digitalRead(INT_PIN));
  digitalWrite(25, LOW);
  delay(5);
  Serial.printf("As before, INT: %d, falls: %d\n", digitalRead(INT_PIN), falls);

  // P3 is joined with GPIO 26, which only reads.
  pinMode(26, INPUT);
  put(0b11110111);
  Serial.printf("P3 low: %d", digitalRead(26));
  put(0b11111111);
  Serial.printf(", high: %d\n", digitalRead(26));

  // Several bytes in one message: each one sets the pins. A short pulse for the counter of the 74HC595.
  put(0b00001111);
  for (int i = 0; i < 8; i++) {   // P4: DS, P5: SH, P6: ST. The pattern 10100101
    byte data = (0b10100101 >> (7 - i) & 1) << 4;
    Wire.beginTransmission(CHIP);
    Wire.write(0x0F | data);
    Wire.write(0x0F | data | 0x20);
    Wire.write(0x0F | data);
    Wire.endTransmission();
  }
  put(0x4F);
  put(0x0F);
  Serial.println("Shifted");
}
void loop() {
  if (Serial.read() == 'l') { put(0xFF); Serial.println("P7 is high"); }
}
