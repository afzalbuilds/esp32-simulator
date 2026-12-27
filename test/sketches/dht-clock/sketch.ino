// Reads the sensor without a library, in the two usual ways: with the clock, and with a pause in every bit.
// The result must be right also when the computer is busy.
#include <chrono>
const int DATA = 4;
bool busy = false;

void loseTime() {   // like a computer that does something else for a moment. The sketch knows nothing about it
  auto start = std::chrono::steady_clock::now();
  while (busy && std::chrono::steady_clock::now() - start < std::chrono::microseconds(150)) {}
}

bool ask() {
  pinMode(DATA, OUTPUT);
  digitalWrite(DATA, LOW);
  delay(2);
  pinMode(DATA, INPUT_PULLUP);
  delayMicroseconds(50);
  return true;
}

bool leaves(int level) {   // waits until the line has another level, but not longer than 100 microseconds
  unsigned long start = micros();
  loseTime();
  while (digitalRead(DATA) == level) if (micros() - start > 100) return false;
  return true;
}

bool readBits(bool withClock) {
  uint8_t data[5] = {};
  ask();
  bool ok = leaves(LOW) && leaves(HIGH);
  for (int i = 0; i < 40 && ok; i++) {
    ok = leaves(LOW);
    int bit;
    if (withClock) { unsigned long start = micros(); ok = ok && leaves(HIGH); bit = micros() - start > 45; }
    else { delayMicroseconds(40); bit = digitalRead(DATA); if (bit) ok = ok && leaves(HIGH); }
    data[i / 8] = data[i / 8] << 1 | bit;
  }
  int humidity = data[0] << 8 | data[1], celsius = data[2] << 8 | data[3];
  return ok && data[4] == (uint8_t)(data[0] + data[1] + data[2] + data[3]) && humidity == 450 && celsius == 240;
}

void setup() {
  Serial.begin(115200);
  delay(500);
  for (bool withClock : {true, false}) {
    int good = 0;
    for (int i = 0; i < 30; i++) { good += readBits(withClock); delay(3); }
    Serial.printf("With %s: %d of 30\n", withClock ? "the clock" : "a pause", good);
  }
  busy = true;
  int good = 0;
  for (int i = 0; i < 30; i++) { good += readBits(true); delay(3); }
  busy = false;
  Serial.printf("On a busy computer: %d of 30\n", good);
  readBits(true);
  unsigned long before = millis();   // after the data, the clock is the usual one again
  delayMicroseconds(30000);
  Serial.printf("The clock goes on: %d\n", millis() - before >= 29 && millis() - before < 500);
}

void loop() { delay(100); }
