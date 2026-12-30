// What stays after a restart: the EEPROM. And how a board restarts: by itself, by the watchdog, after a crash. And the clock with a calendar.
#include <EEPROM.h>
#include <WDT.h>
#include <RTC.h>
void setup() {
  Serial.begin(115200);
  int starts = EEPROM.read(0); if (starts == 255) starts = 0;
  EEPROM.write(0, ++starts); EEPROM.put(100, 3.5f);
  RTC.begin(); RTCTime t(31, Month::DECEMBER, 2026, 23, 59, 58, DayOfWeek::THURSDAY, SaveLight::SAVING_TIME_INACTIVE); if (!RTC.isRunning()) RTC.setTime(t);   // as the example RTC_Reset: the calendar goes on through a restart
  while (!Serial) delay(1);
  float f = 0; EEPROM.get(100, f);
  Serial.print("start "); Serial.print(starts); Serial.print(", "); Serial.print(f); Serial.print(", size "); Serial.println(EEPROM.length());
}
volatile int ticks = 0;
void tick() { ticks++; }
__attribute__((noinline)) void breaks(int* t) { t[1] = 5; Serial.println(t[0]); }
void loop() {
  switch (Serial.read()) {
    case 'r': NVIC_SystemReset(); break;
    case 'w': WDT.begin(200); while (true) {} break;
    case 'k': WDT.begin(500); for (int i = 0; i < 20; i++) { delay(100); WDT.refresh(); } Serial.println("alive"); break;
    case 't': { RTCTime t; RTC.getTime(t); Serial.print("date "); Serial.print(t.toString()); Serial.println("."); break; }
    case 'p': RTC.setPeriodicCallback(tick, Period::N64_TIMES_EVERY_SEC); delay(1000); Serial.print("ticks "); Serial.println(ticks); break;
    case 'x': breaks((int*)0x30000000); break;
  }
}
