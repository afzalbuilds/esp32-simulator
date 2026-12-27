// An LCD with the chip HD44780, connected with six signal wires.
#include <LiquidCrystal.h>

LiquidCrystal lcd(19, 18, 5, 4, 2, 15);   // RS, E, D4, D5, D6, D7

void setup() {
  Serial.begin(115200);
  lcd.begin(16, 2);
  lcd.print("Running since");
  Serial.println("LCD started");
}

void loop() {
  unsigned long s = millis() / 1000;
  char text[17];
  snprintf(text, sizeof(text), "%02lu:%02lu:%02lu", s / 3600, s / 60 % 60, s % 60);
  lcd.setCursor(0, 1);
  lcd.print(text);
  delay(200);
}
