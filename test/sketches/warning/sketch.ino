// A typical mistake in the second file: one = instead of two. The compiler warns, and the sketch still runs.
#include "helper.h"

void setup() {
  Serial.begin(115200);
  Serial.println(isFour(3) ? "3 is 4" : "3 is not 4");
}

void loop() { delay(100); }
