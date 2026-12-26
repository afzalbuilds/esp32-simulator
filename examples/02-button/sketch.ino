// A button switches a light.
// INPUT_PULLUP: not pressed = HIGH, pressed = LOW
const int BUTTON = 18;
const int LED = 4;

bool wasPressed = false;
int presses = 0;

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LED, OUTPUT);
  Serial.println("Press the button");
}

void loop() {
  bool pressed = digitalRead(BUTTON) == LOW;
  digitalWrite(LED, pressed);

  if (pressed && !wasPressed) {
    presses++;
    Serial.printf("Pressed %d times\n", presses);
  }
  wasPressed = pressed;
  delay(20);                  // a real button bounces
}
