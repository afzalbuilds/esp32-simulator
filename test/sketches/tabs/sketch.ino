// Only for the tests: a sketch with several tabs. The Arduino IDE puts them together: first this one, then the others, by their names.
struct Point { int x, y; };

void setup() {
  Serial.begin(115200);
  Serial.printf("From the second tab: %d\n", second(20));
  Serial.printf("From the third tab: %d\n", third());
}

void loop() {
  delay(1000);
}

int distance(const Point &p) {
  return p.x * p.x + p.y * p.y;
}
