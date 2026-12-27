// LittleFS keeps files in the flash memory of the board. They stay there without power.
#include <LittleFS.h>

void setup() {
  Serial.begin(115200);
  if (!LittleFS.begin(true)) {   // true: prepare the memory when it is new
    Serial.println("No file system");
    return;
  }

  // Read a file line by line. It comes from the folder "data" of this project.
  File file = LittleFS.open("/greeting.txt");
  while (file && file.available()) Serial.println(file.readStringUntil('\n'));
  if (file) file.close();

  // Count the starts in a file of our own.
  int starts = 0;
  if (LittleFS.exists("/starts.txt")) {
    file = LittleFS.open("/starts.txt", "r");
    starts = file.parseInt();
    file.close();
  }
  file = LittleFS.open("/starts.txt", "w");   // "w" writes a new file, "a" writes at the end
  file.print(++starts);
  file.close();
  Serial.printf("This is start number %d\n", starts);

  // Show everything that is there.
  File folder = LittleFS.open("/");
  for (File f = folder.openNextFile(); f; f = folder.openNextFile()) {
    Serial.printf("%s has %u bytes\n", f.path(), (unsigned)f.size());
  }
  Serial.printf("%u of %u bytes are used\n", (unsigned)LittleFS.usedBytes(), (unsigned)LittleFS.totalBytes());
}

void loop() {
  delay(1000);
}
