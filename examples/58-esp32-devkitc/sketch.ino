// Traffic lights for cars and for people. Press the button, and the cars have to wait.
// The ESP32-DevKitC V4 is the board of Espressif with 38 pins. Many cheap boards with 38 pins are the same.
const int CAR_RED = 23, CAR_YELLOW = 22, CAR_GREEN = 21;
const int WALK_RED = 19, WALK_GREEN = 18;
const int BUTTON = 27;

void cars(bool red, bool yellow, bool green) {
  digitalWrite(CAR_RED, red);
  digitalWrite(CAR_YELLOW, yellow);
  digitalWrite(CAR_GREEN, green);
}

void people(bool walk) {
  digitalWrite(WALK_RED, !walk);
  digitalWrite(WALK_GREEN, walk);
}

void setup() {
  Serial.begin(115200);
  for (int pin : {CAR_RED, CAR_YELLOW, CAR_GREEN, WALK_RED, WALK_GREEN}) pinMode(pin, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
  people(false);
  cars(false, false, true);
  Serial.println("The cars go");
}

void loop() {
  if (digitalRead(BUTTON) == HIGH) return;   // nobody presses it

  Serial.println("Please wait");
  delay(500);
  cars(false, true, false);
  delay(1000);
  cars(true, false, false);
  delay(500);

  people(true);
  Serial.println("The people go");
  delay(3000);
  people(false);
  delay(1000);

  cars(true, true, false);
  delay(500);
  cars(false, false, true);
  Serial.println("The cars go");
}

// This board has no light for the sketch. And six of its pins are not free: the flash memory needs CLK, D0, D1, D2, D3 and CMD.
