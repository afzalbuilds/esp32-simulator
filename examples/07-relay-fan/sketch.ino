// A GPIO pin is too weak for a motor.
// The relay switches it instead.
const int RELAY = 5;
const int BUTTON = 32;

bool fanOn = false;
bool lastButton = HIGH;

void setup() {
  Serial.begin(115200);
  pinMode(RELAY, OUTPUT);
  digitalWrite(RELAY, LOW);   // off at the start
  pinMode(BUTTON, INPUT_PULLUP);
  Serial.println("Fan is OFF");
}

void loop() {
  bool button = digitalRead(BUTTON);
  if (button == LOW && lastButton == HIGH) {
    fanOn = !fanOn;
    digitalWrite(RELAY, fanOn);
    Serial.println(fanOn ? "Fan is ON" : "Fan is OFF");
  }
  lastButton = button;
  delay(20);
}
