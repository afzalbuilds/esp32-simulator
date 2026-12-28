// FFat needs an area of its own in the flash memory. On the board, the Partition Scheme gives it one.
#include <FFat.h>

void setup() {
  Serial.begin(115200);
  if (!FFat.begin(true)) { Serial.println("FFat does not start."); return; }
  File f = FFat.open("/count.txt", "r");
  int count = f ? f.parseInt() : 0;
  f.close();
  f = FFat.open("/count.txt", "w");
  f.print(count + 1);
  f.close();
  Serial.printf("Start number %d.\n", count + 1);
}

void loop() { delay(100); }
