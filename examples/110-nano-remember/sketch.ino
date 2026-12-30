// The EEPROM is a memory of 1024 bytes that keeps its data without power, also after a new upload.
// Every place can be written about 100,000 times, so write only when something has changed.
#include <EEPROM.h>

const int BUTTON = 7;
const int PLACE = 0;

unsigned int number;
bool wasPressed = false;

void setup() {
  Serial.begin(9600);
  pinMode(BUTTON, INPUT_PULLUP);
  EEPROM.get(PLACE, number);
  if (number == 0xFFFF) number = 0;    // a new EEPROM has only ones in it
  Serial.print(F("The number is "));
  Serial.println(number);
}

void loop() {
  bool isPressed = digitalRead(BUTTON) == LOW;
  if (isPressed && !wasPressed) {
    number++;
    EEPROM.put(PLACE, number);         // put() writes only the bytes that are different
    Serial.print(F("Saved: "));
    Serial.println(number);
  }
  wasPressed = isPressed;
  delay(20);
}
