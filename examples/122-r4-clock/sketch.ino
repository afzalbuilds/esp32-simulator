// The chip of the Uno R4 has a calendar inside. It counts the seconds, days and years by itself.
// It is called RTC (real time clock). The library RTC.h comes with the board, you install nothing.
// The sketch sets the time at every start, so a restart begins again at the same time.
// The LCD uses I2C: SDA is A4 and SCL is A5.
#include <RTC.h>
#include <Wire.h>
#include <LiquidCrystal_PCF8574.h>

LiquidCrystal_PCF8574 lcd(0x27);     // many of these displays have the address 0x3F
int lastSecond = -1;

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port

  Wire.begin();
  lcd.begin(16, 2);
  lcd.setBacklight(255);

  RTC.begin();
  // 31 December 2026, 23:59:50. Ten seconds later it is a new year.
  RTCTime start(31, Month::DECEMBER, 2026, 23, 59, 50, DayOfWeek::THURSDAY, SaveLight::SAVING_TIME_INACTIVE);
  RTC.setTime(start);
  Serial.println("The clock runs");
}

void loop() {
  RTCTime now;
  RTC.getTime(now);
  if (now.getSeconds() == lastSecond) {   // write only when the second has changed
    delay(50);
    return;
  }
  lastSecond = now.getSeconds();

  char date[17], time[17];
  snprintf(date, sizeof(date), "%02d.%02d.%04d", now.getDayOfMonth(), Month2int(now.getMonth()), now.getYear());
  snprintf(time, sizeof(time), "%02d:%02d:%02d", now.getHour(), now.getMinutes(), now.getSeconds());

  lcd.setCursor(0, 0);
  lcd.print(date);
  lcd.setCursor(0, 1);
  lcd.print(time);

  Serial.print(date);
  Serial.print(" ");
  Serial.println(time);
}
