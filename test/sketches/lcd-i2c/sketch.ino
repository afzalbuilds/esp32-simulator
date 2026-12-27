// The most popular library for this display. Its author gave it no license, so the examples use another one, and it is not in the Docker image.
#include <LiquidCrystal_I2C.h>

LiquidCrystal_I2C lcd(0x27, 16, 2);

void setup() {
  Serial.begin(115200);
  lcd.init();
  lcd.backlight();
  lcd.print("Hello");
  lcd.setCursor(4, 1);
  lcd.printf("%d tests", 2);
  Serial.println("Ready");
  delay(1000);
  lcd.noBacklight();
  lcd.clear();
}
void loop() { delay(100); }
