// The right code moves a servo motor, like the bolt of a door.
#include <ESP32Servo.h>
#include <Keypad.h>

const char *CODE = "1234";
const int LED = 4;

char keys[4][4] = {{'1', '2', '3', 'A'}, {'4', '5', '6', 'B'}, {'7', '8', '9', 'C'}, {'*', '0', '#', 'D'}};
byte rowPins[4] = {13, 12, 14, 27};
byte columnPins[4] = {26, 25, 33, 32};
Keypad keypad(makeKeymap(keys), rowPins, columnPins, 4, 4);
Servo door;
String typed;

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  door.attach(18);
  door.write(0);
  Serial.println("Door closed. Type the code and #");
}

void loop() {
  char key = keypad.getKey();
  if (!key) return;

  if (key == '*') {
    typed = "";
    Serial.println("Deleted");
  } else if (key != '#') {
    typed += key;
    Serial.print("*");
  } else if (typed == CODE) {
    Serial.println("\nDoor open");
    typed = "";
    door.write(90);
    delay(3000);
    door.write(0);
    Serial.println("Door closed");
  } else {
    Serial.println("\nWrong code");
    typed = "";
    digitalWrite(LED, HIGH);
    delay(1000);
    digitalWrite(LED, LOW);
  }
}
