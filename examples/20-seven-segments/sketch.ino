// One digit with seven LEDs. A shift register saves pins: three wires are enough for eight outputs.
const int DATA = 23, CLOCK = 18, LATCH = 5, BUTTON = 4;

// Which segments are on for the digits 0 to 9. The lowest bit is segment a.
const byte digits[] = {0x3F, 0x06, 0x5B, 0x4F, 0x66, 0x6D, 0x7D, 0x07, 0x7F, 0x6F};
int number = 0;
bool wasPressed = false;

void show(int n) {
  digitalWrite(LATCH, LOW);
  shiftOut(DATA, CLOCK, MSBFIRST, digits[n]);
  digitalWrite(LATCH, HIGH);   // now all outputs change together
}

void setup() {
  Serial.begin(115200);
  pinMode(DATA, OUTPUT);
  pinMode(CLOCK, OUTPUT);
  pinMode(LATCH, OUTPUT);
  pinMode(BUTTON, INPUT_PULLUP);
  show(number);
}

void loop() {
  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed && !wasPressed) {
    number = (number + 1) % 10;
    show(number);
    Serial.printf("Number %d\n", number);
  }
  wasPressed = pressed;
  delay(20);   // a real button bounces for some milliseconds
}
