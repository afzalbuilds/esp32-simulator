// A clock that goes on when the board has no power: the DS3231 has its own battery.
#include <RTClib.h>
#include <TM1637Display.h>

RTC_DS3231 rtc;
TM1637Display display(18, 19);   // CLK, DIO

void setup() {
  Serial.begin(115200);
  if (!rtc.begin()) {
    Serial.println("The clock chip does not answer. Check the wires.");
    while (true) delay(1000);
  }
  display.setBrightness(5);
  Serial.println("Type a new time, for example 12:34");
}

void loop() {
  if (Serial.available()) {
    int hours = Serial.parseInt(), minutes = Serial.parseInt();
    while (Serial.available()) Serial.read();
    if (hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60) {
      DateTime old = rtc.now();
      rtc.adjust(DateTime(old.year(), old.month(), old.day(), hours, minutes, 0));
      Serial.printf("Clock set to %02d:%02d\n", hours, minutes);
    }
  }

  DateTime now = rtc.now();
  bool colon = now.second() % 2 == 0;   // blinks once in two seconds
  display.showNumberDecEx(now.hour() * 100 + now.minute(), colon ? 0b01000000 : 0, true);
  delay(100);
}
