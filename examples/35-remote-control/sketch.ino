// A remote control sends flashes of infrared light. The time between two flashes says 0 or 1 (NEC code).
const int RECEIVER = 15;
const int LAMPS[3] = {4, 5, 18};
const byte BUTTONS[3] = {0x0C, 0x18, 0x5E};   // the numbers of the buttons 1, 2 and 3

volatile uint32_t message = 0;
volatile bool arrived = false;

// Runs at the start of each flash. It must be fast, so it only looks at the time.
void IRAM_ATTR onFlash() {
  static uint32_t last = 0, bits = 0;
  static int count = 0;
  uint32_t now = micros(), time = now - last;
  last = now;
  if (time > 12500 && time < 14500) {          // 13.5 ms: a new message starts
    count = 0;
  } else if (time > 900 && time < 1400) {      // 1.1 ms is 0
    bits = bits >> 1;
    count++;
  } else if (time > 1900 && time < 2600) {     // 2.3 ms is 1
    bits = bits >> 1 | 0x80000000;
    count++;
  }
  if (count == 32) {
    message = bits;
    arrived = true;
    count = 0;
  }
}

void setup() {
  Serial.begin(115200);
  for (int pin : LAMPS) pinMode(pin, OUTPUT);
  pinMode(RECEIVER, INPUT);
  attachInterrupt(digitalPinToInterrupt(RECEIVER), onFlash, FALLING);
  Serial.println("Press a button of the remote control");
}

void loop() {
  if (!arrived) return;
  arrived = false;

  byte button = message >> 16, check = message >> 24;   // the button comes twice, the second time turned around
  if (button != (byte)~check) return;
  Serial.printf("Button 0x%02X\n", button);
  for (int i = 0; i < 3; i++) {
    if (button == BUTTONS[i]) digitalWrite(LAMPS[i], !digitalRead(LAMPS[i]));
  }
}
