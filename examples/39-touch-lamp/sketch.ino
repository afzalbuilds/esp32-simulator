// touchRead() gives a small number when a finger is near. It works with a wire, a coin or foil.
const int PAD = T0;   // T0 is GPIO 4
const int LAMP = 18;
const int LEVELS[3] = {0, 40, 255};

int limit = 0, step_ = 0;
bool touchedBefore = false;

void setup() {
  Serial.begin(115200);
  pinMode(LAMP, OUTPUT);
  delay(100);
  int free_ = touchRead(PAD);
  limit = free_ / 2;   // boards and wires are different, so the sketch looks first
  Serial.printf("Without a finger: %d\n", free_);
}

void loop() {
  bool touched = touchRead(PAD) < limit;
  if (touched && !touchedBefore) {
    step_ = (step_ + 1) % 3;
    analogWrite(LAMP, LEVELS[step_]);
    Serial.printf("Brightness %d\n", LEVELS[step_]);
  }
  touchedBefore = touched;
  delay(30);
}
