// Everything that a file system must do. A real board gives the same answers.
#include <LittleFS.h>
#include <SPIFFS.h>

void list(const char *folder, int deep = 0) {
  File dir = LittleFS.open(folder);
  for (File f = dir.openNextFile(); f; f = dir.openNextFile()) {
    Serial.printf("%*s%s %s %u\n", deep * 2, "", f.isDirectory() ? "DIR" : "FILE", f.name(), (unsigned)f.size());
    if (f.isDirectory()) list(f.path(), deep + 1);
  }
}

void setup() {
  Serial.begin(115200);
  bool plain = LittleFS.begin(), formatted = LittleFS.begin(true); Serial.printf("without formatting: %d, with it: %d\n", plain, formatted);
  File f = LittleFS.open("/log.txt", FILE_APPEND);
  f.println("line");
  f.printf("%d\n", 5);
  f.close();
  LittleFS.mkdir("/data");
  f = LittleFS.open("/data/a b?.csv", FILE_WRITE);   // Windows does not allow this name, but the board does
  f.print("1,2,3\n4,5,6\n");
  Serial.printf("position %u\n", (unsigned)f.position());
  f.close();
  f = LittleFS.open("/data/a b?.csv");
  while (f.available()) Serial.printf("[%s]", f.readStringUntil('\n').c_str());
  f.seek(2);
  Serial.printf(" third sign: %c\n", f.read());
  f.close();
  list("/");
  Serial.printf("there: %d, open: %d\n", LittleFS.exists("/nope"), (bool)LittleFS.open("/nope"));
  LittleFS.rename("/data/a b?.csv", "/moved.csv");
  Serial.printf("empty folder removed: %d\n", LittleFS.rmdir("/data"));
  Serial.printf("new folders on the way: %d\n", (bool)LittleFS.open("/new/deep/x.txt", FILE_WRITE, true));
  list("/");
  f = LittleFS.open("/log.txt", "r+");
  f.write('L');
  f.seek(0);
  Serial.printf("changed: %s", f.readString().c_str());
  f.close();
  Serial.printf("SPIFFS without formatting: %d\n", SPIFFS.begin());
}
void loop() { delay(100); }
