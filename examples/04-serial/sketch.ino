// Text from the Serial Monitor switches the light on the board.
// The speed here and in the Serial Monitor must be the same.
const int LED = 2;

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  Serial.println("Type on or off");
}

void loop() {
  if (Serial.available()) {
    String text = Serial.readStringUntil('\n');
    text.trim();

    if (text == "on") {
      digitalWrite(LED, HIGH);
      Serial.println("The light is on");
    } else if (text == "off") {
      digitalWrite(LED, LOW);
      Serial.println("The light is off");
    } else {
      Serial.println("I do not know: " + text);
    }
  }
}
