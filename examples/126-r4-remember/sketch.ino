// The button counts. The EEPROM keeps the number, also without power and after a restart.
// Restart the board with the button RESET: the number is still there.
// Type 0 into the Serial Monitor to start again at 0.
// The EEPROM can be written only a limited number of times. So write only when something has changed.
#include <EEPROM.h>

const int BUTTON = 2;
const int PLACE = 0;                 // where in the EEPROM the number is

uint32_t number;
bool wasPressed = false;

void save() {
  EEPROM.put(PLACE, number);
  digitalWrite(LED_BUILTIN, HIGH);   // the light L flashes: the number is saved
  delay(100);
  digitalWrite(LED_BUILTIN, LOW);
  Serial.print("Saved: ");
  Serial.println(number);
}

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  pinMode(BUTTON, INPUT_PULLUP);     // the button connects the pin to GND, so pressed is LOW
  pinMode(LED_BUILTIN, OUTPUT);
  EEPROM.get(PLACE, number);
  if (number == 0xFFFFFFFF) number = 0;   // a new EEPROM has only ones in it
  Serial.print("The number is ");
  Serial.println(number);
}

void loop() {
  bool isPressed = digitalRead(BUTTON) == LOW;
  if (isPressed && !wasPressed) {    // count only at the start of a press
    number++;
    save();
  }
  wasPressed = isPressed;

  if (Serial.read() == '0') {
    number = 0;
    save();
  }
  delay(20);                         // this also hides the bouncing of the button
}
