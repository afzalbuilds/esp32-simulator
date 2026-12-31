// The time from the internet on an OLED display, with a Raspberry Pi Pico 2 W.
// The board asks a time server (NTP). After that it counts by itself, and it knows when summer time begins and ends.
// The display uses I2C. On the Pico, SDA is GP4 and SCL is GP5.
#include <WiFi.h>
#include <Wire.h>
#include <time.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "arduino_secrets.h"           // name and password of the router

// Time zones: "GMT0BST,M3.5.0/1,M10.5.0" is London, "EST5EDT,M3.2.0,M11.1.0" is New York, "IST-5:30" is India.
const char *ZONE = "CET-1CEST,M3.5.0,M10.5.0/3";   // Berlin, Paris, Madrid, Rome

Adafruit_SSD1306 display(128, 64, &Wire, -1);      // -1: this display has no reset pin

void show(const char *small, const char *big) {
  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print(small);
  display.setTextSize(2);
  display.setCursor(16, 28);
  display.print(big);
  display.display();                   // only now the picture goes to the display
}

void setup() {
  Serial.begin(115200);
  Wire.setSDA(4);                      // set the pins before Wire.begin()
  Wire.setSCL(5);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);
  show("Connecting ...", "");

  while (WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS) != WL_CONNECTED) {   // waits, but not longer than 30 seconds
    Serial.println("Not connected. I try again ...");
  }

  setenv("TZ", ZONE, 1);
  tzset();
  do {
    Serial.println("I ask the time server ...");
    NTP.begin("pool.ntp.org", "time.nist.gov");
  } while (!NTP.waitSet());            // waits for the answer, but not longer than 10 seconds
}

void loop() {
  time_t seconds = time(nullptr);      // the seconds since 1970
  struct tm now;
  localtime_r(&seconds, &now);         // hours, minutes and so on in our time zone

  char date[24], clock[12];
  strftime(date, sizeof(date), "%a, %d.%m.%Y", &now);
  strftime(clock, sizeof(clock), "%H:%M:%S", &now);
  show(date, clock);

  static int minute = -1;
  if (now.tm_min != minute) {
    minute = now.tm_min;
    Serial.printf("It is %02d:%02d on %s\n", now.tm_hour, now.tm_min, date);
  }
  delay(200);
}
