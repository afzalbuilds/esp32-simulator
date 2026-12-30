// What stays after a restart: EEPROM and a file. And how a board restarts: by itself, by the watchdog, after a crash.
#include <EEPROM.h>
#include <LittleFS.h>
#include <hardware/watchdog.h>
void setup() {
  Serial.begin(115200);
  EEPROM.begin(256);
  int starts = EEPROM.read(0); if (starts == 255) starts = 0;
  EEPROM.write(0, ++starts); EEPROM.commit();
  bool there = LittleFS.begin();
  File f = LittleFS.open("/starts.txt", "a"); f.print("x"); f.close();
  f = LittleFS.open("/starts.txt", "r"); int size = f.size(); f.close();
  while (!Serial) delay(1);
  Serial.printf("start %d, file %d %d, watchdog %d\n", starts, there, size, watchdog_caused_reboot());
}
__attribute__((noinline)) void breaks(int* t) { t[1] = 5; Serial.println(t[0]); }
void loop() {
  switch (Serial.read()) {
    case 'r': rp2040.reboot(); break;
    case 'w': rp2040.wdt_begin(200); while (true) {} break;
    case 'k': rp2040.wdt_begin(500); for (int i = 0; i < 20; i++) { delay(100); rp2040.wdt_reset(); } Serial.println("alive"); break;
    case 'm': Serial.printf("time %lu\n", millis()); break;
    case 'b': Serial.printf("button %d\n", (bool)BOOTSEL); break;
    case 'x': breaks((int*)0x30000000); break;
    case 'p': panic("no %s", "way"); break;
    case 'u': rp2040.rebootToBootloader(); break;
  }
}
