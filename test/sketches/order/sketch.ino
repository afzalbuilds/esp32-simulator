// Only for the tests: functions that are used before they are written. The simulator must announce them, as the Arduino IDE does.
#include "shapes.h"

struct Point { int x, y; };
enum Mode { SLOW, FAST };

void setup() {
  Serial.begin(115200);
  Point p = { 3, 4 };
  Serial.printf("Distance: %d\n", distance(p));
  Serial.printf("Moved: %d\n", distance(moved(p, 2)));
  Serial.println(nameOf(FAST));
  Serial.printf("Area: %.1f\n", areaOf({ 2.5, 4 }));
  Serial.printf("Last: %s\n", lastOf({ "one", "two", "three" }).c_str());
  sayTwice("Hello");
  count();
  count();
  Serial.printf("Counted: %d\n", count());
}

void loop() {
  delay(1000);
}

int distance(const Point &p) {
  return p.x * p.x + p.y * p.y;
}

Point moved(Point p, int by) {
  p.x += by;   // } this bracket is only in a comment
  return p;
}

const char *nameOf(Mode m) {
  return m == FAST ? "fast {" : "slow }";
}

static float areaOf(Shape s) { return s.width * s.height; }

void sayTwice(String text) {
  for (int i = 0; i < 2; i++) { Serial.print(text); Serial.print(' '); }
  Serial.println();
}

int count() {
  static int n = 0;
  return ++n;
}

String lastOf(std::vector<String> list) {
  return list.back();
}
