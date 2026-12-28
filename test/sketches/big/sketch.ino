// A big picture makes the program too big for the usual place in the flash memory.
#include <LittleFS.h>
const uint8_t picture[1200000] = {1, 2, 3};

void setup() {
  Serial.begin(115200);
  long sum = 0;
  for (int i = 0; i < 1200000; i += 100000) sum += picture[i];
  if (!LittleFS.begin(true)) Serial.println("LittleFS does not start.");
  File f = LittleFS.open("/note.txt", "w");
  f.print("in the new place");
  f.close();
  Serial.printf("The sum is %ld. The files have %u KB.\n", sum, (unsigned)(LittleFS.totalBytes() / 1024));
}

void loop() { delay(100); }
