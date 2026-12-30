// The PCF8574 gives the board eight more pins, P0 to P7. It needs only the two wires of I2C.
// One byte is all it knows: bit 0 is P0, bit 7 is P7. No library is needed.
#include <Wire.h>

const int CHIP = 0x20;             // the address, set with A0, A1 and A2 on the module
const int INT_PIN = 4;             // LOW: something has changed at P0 to P7
const char *names[] = { "Red", "Yellow", "Green" };

// A 1 lets a pin go. Then a button can pull it to GND, and an LED at VCC is off.
// A 0 connects the pin with GND, and the LED is on.
byte pins = 0b11111111;            // P0, P1, P2: buttons. P4, P5, P6: LEDs
byte before = 0b11111111;

void writePins() {
  Wire.beginTransmission(CHIP);
  Wire.write(pins);
  if (Wire.endTransmission() != 0) Serial.println("No PCF8574 found. Check the wires.");
}

byte readPins() {
  Wire.requestFrom(CHIP, 1);
  return Wire.available() ? Wire.read() : 0b11111111;
}

void setup() {
  Serial.begin(115200);
  pinMode(INT_PIN, INPUT_PULLUP);
  Wire.begin();                    // SDA is 21, SCL is 22
  writePins();
  Serial.println("Press a button.");
}

void loop() {
  if (digitalRead(INT_PIN) == HIGH) return;    // nothing new

  delay(20);                       // the contact of a button needs a moment
  byte now = readPins();           // INT goes back to HIGH
  for (int i = 0; i < 3; i++) {
    bool pressed = bitRead(before, i) == 1 && bitRead(now, i) == 0;
    if (!pressed) continue;
    pins ^= 1 << (i + 4);          // the LED changes: on, off, on
    Serial.printf("%s: %s\n", names[i], bitRead(pins, i + 4) ? "off" : "on");
  }
  before = now;
  writePins();
}
