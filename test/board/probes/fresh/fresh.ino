#include "probe.h"
void setup() {
  String s; for (int p : {0, 2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 34, 35, 36, 39}) s += String(p) + ":" + digitalRead(p) + " ";
  begin(); say("fresh", "%s", s.c_str()); finish();
}
void loop() { delay(1000); }
