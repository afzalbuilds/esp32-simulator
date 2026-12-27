// The time comes from the internet. The board also knows when summer time begins and ends.
#include <LiquidCrystal_PCF8574.h>
#include <WiFi.h>
#include "arduino_secrets.h"   // name and password of the router

// Time zones: "GMT0BST,M3.5.0/1,M10.5.0" is London, "EST5EDT,M3.2.0,M11.1.0" is New York, "IST-5:30" is India.
const char *ZONE = "CET-1CEST,M3.5.0,M10.5.0/3";   // Berlin, Paris, Madrid, Rome

LiquidCrystal_PCF8574 lcd(0x27);

void setup() {
  Serial.begin(115200);
  lcd.begin(16, 2);
  lcd.setBacklight(255);
  lcd.print("Connecting ...");
  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(200);
  configTzTime(ZONE, "pool.ntp.org");
}

void loop() {
  struct tm now;
  if (!getLocalTime(&now)) {
    Serial.println("No time yet");
    return;
  }
  lcd.setCursor(0, 0);
  lcd.print(&now, "%d.%m.%Y      ");
  lcd.setCursor(0, 1);
  lcd.print(&now, "%H:%M:%S        ");

  static int minute = -1;
  if (now.tm_min != minute) {
    minute = now.tm_min;
    Serial.println(&now, "It is %H:%M on a %A");
  }
  delay(200);
}
