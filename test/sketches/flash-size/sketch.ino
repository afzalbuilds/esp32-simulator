// Some boards have more flash memory than 4 MB. The menu "Partition Scheme" gives it to the sketch and to its files.
#include <FFat.h>
#include <LittleFS.h>

void tryFiles(const char *name, fs::FS &files, size_t bytes) {
  File f = files.open("/note.txt", "w");
  f.print("there is room");
  f.close();
  Serial.printf("%s has %u KB: %s.\n", name, (unsigned)(bytes / 1024), files.open("/note.txt").readString().c_str());
}

void setup() {
  Serial.begin(115200);
  Serial.printf("Flash memory: %u MB.\n", (unsigned)(ESP.getFlashChipSize() / 1048576));
  Serial.printf("The sketch has %u KB.\n", (unsigned)(ESP.getFreeSketchSpace() / 1024));   // the place for the next sketch, it is as big as this one
  if (FFat.begin(true)) tryFiles("FFat", FFat, FFat.totalBytes());
  else if (LittleFS.begin(true)) tryFiles("LittleFS", LittleFS, LittleFS.totalBytes());
  else Serial.println("There is no place for files.");
}

void loop() { delay(100); }
