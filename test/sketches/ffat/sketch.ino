// FFat and LittleFS need an area of their own in the flash memory. On the board, the Partition Scheme gives it to one of them.
#include <FFat.h>
#include <LittleFS.h>

void count(const char *name, fs::FS &files, size_t bytes) {
  File f = files.open("/count.txt", "r");
  int starts = f ? f.parseInt() : 0;
  f.close();
  f = files.open("/count.txt", "w");
  f.print(starts + 1);
  f.close();
  Serial.printf("%s: start number %d, %lu bytes.\n", name, starts + 1, (unsigned long)bytes);
}

void setup() {
  Serial.begin(115200);
  if (FFat.begin(true)) count("FFat", FFat, FFat.totalBytes()); else Serial.println("FFat does not start.");
  if (LittleFS.begin(true)) count("LittleFS", LittleFS, LittleFS.totalBytes()); else Serial.println("LittleFS does not start.");
}

void loop() { delay(100); }
