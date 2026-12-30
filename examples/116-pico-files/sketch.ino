// LittleFS keeps files in the flash memory. They stay without power.
// This sketch counts how often the board has started.
// In the Arduino IDE, choose Tools, Flash Size, "4MB (Sketch: 4032KB, FS: 64KB)".
// Without room for files, LittleFS.begin() fails.
#include <LittleFS.h>

const char *NAME = "/starts.txt";

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port

  if (!LittleFS.begin()) {           // a new, empty memory is formatted first
    Serial.println("No files. Choose a Flash Size with FS.");
    return;
  }

  int starts = 0;
  File file = LittleFS.open(NAME, "r");
  if (file) {
    starts = file.parseInt();
    file.close();
  }
  starts++;

  file = LittleFS.open(NAME, "w");   // "w" writes the file new
  if (!file) {
    Serial.println("Cannot write the file");
    return;
  }
  file.println(starts);
  file.close();                      // close(), or the data may be lost

  Serial.printf("This board has started %d times\n", starts);
}

void loop() {
  // Nothing to do here. Write only when something changes: flash memory wears out.
}
