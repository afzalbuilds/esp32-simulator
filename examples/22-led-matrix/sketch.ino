// Pictures on an LED matrix with 8 x 8 points. The chip MAX7219 gets its data over the SPI bus.
#include <SPI.h>

const int CS = 5;

// Each line of a picture is one byte, and each bit is one LED.
const byte bigHeart[8] = {0b01100110, 0b11111111, 0b11111111, 0b11111111, 0b01111110, 0b00111100, 0b00011000, 0b00000000};
const byte smallHeart[8] = {0b00000000, 0b00100100, 0b01111110, 0b01111110, 0b00111100, 0b00011000, 0b00000000, 0b00000000};

void write(byte address, byte value) {
  digitalWrite(CS, LOW);
  SPI.transfer(address);
  SPI.transfer(value);
  digitalWrite(CS, HIGH);
}

void show(const byte *picture) {
  for (int line = 0; line < 8; line++) write(line + 1, picture[line]);
}

void setup() {
  Serial.begin(115200);
  pinMode(CS, OUTPUT);
  digitalWrite(CS, HIGH);
  SPI.begin();
  write(0x0F, 0);   // no display test
  write(0x09, 0);   // single LEDs, not digits
  write(0x0B, 7);   // all 8 lines
  write(0x0A, 4);   // brightness: 0 to 15
  write(0x0C, 1);   // switch on
  Serial.println("Matrix ready");
}

void loop() {
  show(bigHeart);
  delay(600);
  show(smallHeart);
  delay(300);
}
