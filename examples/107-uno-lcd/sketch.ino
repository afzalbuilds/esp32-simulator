// An LCD with a small I2C board at its back. It needs only two wires for the data.
// On the Uno, SDA is also the pin A4, and SCL is also the pin A5.
#include <Wire.h>
#include <LiquidCrystal_PCF8574.h>

LiquidCrystal_PCF8574 lcd(0x27);       // many of these displays have the address 0x3F

void setup() {
  Serial.begin(9600);
  Wire.begin();
  Wire.beginTransmission(0x27);
  if (Wire.endTransmission() != 0) Serial.println(F("The display does not answer"));

  lcd.begin(16, 2);
  lcd.setBacklight(255);
  lcd.print(F("Arduino Uno"));
  Serial.println(F("Ready"));
}

void loop() {
  unsigned long seconds = millis() / 1000;
  lcd.setCursor(0, 1);
  lcd.print(seconds);
  lcd.print(F(" seconds  "));
  if (seconds == 3) Serial.println(F("Three seconds"));
  delay(1000);
}
