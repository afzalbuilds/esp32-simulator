// Stepper motors turn in exact steps. For the small motor (28BYJ-48) the sketch switches the four coils.
// The big one has the driver A4988: it needs only one pulse for each step.
const int COILS[4] = {19, 18, 5, 4};
const int STEP = 2, DIRECTION = 15;
const int SMALL_TURN = 2048, BIG_TURN = 200;   // steps for one full turn

void smallStep(bool forward) {
  static int phase = 0;
  phase = (phase + (forward ? 1 : 3)) % 4;
  for (int i = 0; i < 4; i++) {
    digitalWrite(COILS[i], i == phase || i == (phase + 1) % 4);   // always two coils
  }
  delay(2);
}

void bigStep(bool forward) {
  digitalWrite(DIRECTION, forward);
  digitalWrite(STEP, HIGH);
  delayMicroseconds(100);
  digitalWrite(STEP, LOW);
  delay(5);
}

void setup() {
  Serial.begin(115200);
  for (int pin : COILS) pinMode(pin, OUTPUT);
  pinMode(STEP, OUTPUT);
  pinMode(DIRECTION, OUTPUT);
  Serial.println("How many degrees?");
}

void loop() {
  if (!Serial.available()) return;
  int degrees = Serial.parseInt();
  while (Serial.available()) Serial.read();   // the rest of the line
  if (degrees == 0) return;

  bool forward = degrees > 0;
  Serial.printf("Turning %d degrees\n", degrees);
  for (long i = 0; i < abs(degrees) * SMALL_TURN / 360L; i++) smallStep(forward);
  for (long i = 0; i < abs(degrees) * BIG_TURN / 360L; i++) bigStep(forward);
  for (int pin : COILS) digitalWrite(pin, LOW);   // without current the motor stays cool
  Serial.println("Done");
}
