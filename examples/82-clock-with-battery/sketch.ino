// The clock DS1307 goes on without the board, because it has a battery. A new one stands still
// until you set it. It also has 56 bytes of memory, and a pin that blinks once in a second.
#include <RTClib.h>

const int SECOND = 27, LED = 26;   // SQ of the clock, and a light
RTC_DS1307 rtc;                    // SDA is 21, SCL is 22

void setup() {
  Serial.begin(115200);
  pinMode(SECOND, INPUT_PULLUP);   // SQ can only pull to LOW
  pinMode(LED, OUTPUT);
  if (!rtc.begin()) {
    Serial.println("The clock does not answer. It needs 5 V: use VIN.");
    while (true) delay(1000);
  }
  if (!rtc.isrunning()) {
    Serial.println("The clock stood still. Now it has the time of this sketch.");
    rtc.adjust(DateTime(F(__DATE__), F(__TIME__)));
    rtc.writenvram(0, 0);   // the first byte of its memory counts the starts
  }
  rtc.writeSqwPinMode(DS1307_SquareWave1HZ);

  uint8_t starts = rtc.readnvram(0) + 1;
  rtc.writenvram(0, starts);
  Serial.printf("Start number %d\n", starts);
}

void loop() {
  static int last = HIGH;
  int now = digitalRead(SECOND);
  digitalWrite(LED, now);
  if (last == HIGH && now == LOW) {   // SQ falls: a new second begins
    DateTime t = rtc.now();
    Serial.printf("%04d-%02d-%02d %02d:%02d:%02d\n", t.year(), t.month(), t.day(),
                  t.hour(), t.minute(), t.second());
  }
  last = now;
  delay(5);
}
