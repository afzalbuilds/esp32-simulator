// A load cell bends a little under a weight. The chip HX711 measures it and sends a number.
#include <HX711.h>
#include <LiquidCrystal_PCF8574.h>

const int DATA = 18, CLOCK = 19, BUTTON = 4;
const float ONE_GRAM = 420;   // how much the number grows for one gram: measure it with something of a known weight

HX711 scale;
LiquidCrystal_PCF8574 lcd(0x27);

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  lcd.begin(16, 2);
  lcd.setBacklight(255);
  scale.begin(DATA, CLOCK);
  scale.set_scale(ONE_GRAM);
  scale.tare();   // now the scale is empty: this is zero
  Serial.println("Ready");
}

void loop() {
  if (digitalRead(BUTTON) == LOW) {
    scale.tare();
    Serial.println("Zero");
  }
  int grams = round(scale.get_units(2));   // the middle of two measurements
  Serial.printf("%d g\n", grams);
  lcd.setCursor(0, 0);
  lcd.printf("%5d g   ", grams);
  delay(100);
}
