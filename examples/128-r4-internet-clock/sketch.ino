// The time from the internet on the light matrix of the Arduino Uno R4 WiFi.
// It shows the hours, then the minutes with a dot below them.
// The board asks a time server with one message (NTP over UDP). After that it counts by itself.
#include <WiFiS3.h>
#include <WiFiUdp.h>
#include <Arduino_LED_Matrix.h>
#include "arduino_secrets.h"

const long ZONE = 0;                   // hours from UTC: 1 for Berlin in winter, 5 for Karachi, -5 for New York in winter

WiFiUDP udp;
ArduinoLEDMatrix matrix;
unsigned long startSeconds = 0;        // the seconds since 1970 when the answer came
unsigned long startMillis = 0;

// The numbers 0 to 9: 5 columns, 7 rows. Each number here is one row.
const byte DIGITS[10][7] = {
  { 14,17,17,17,17,17,14 }, {  4,12, 4, 4, 4, 4,14 }, { 14,17, 1, 2, 4, 8,31 }, { 31, 2, 4, 2, 1,17,14 }, {  2, 6,10,18,31, 2, 2 },
  { 31,16,30, 1, 1,17,14 }, {  6, 8,16,30,17,17,14 }, { 31, 1, 2, 4, 8, 8, 8 }, { 14,17,17,14,17,17,14 }, { 14,17,17,15, 1, 2,12 }
};

void show(int number, bool dot) {
  byte picture[8][12] = {};
  for (int row = 0; row < 7; row++) {
    for (int column = 0; column < 5; column++) {
      picture[row][column]     = bitRead(DIGITS[number / 10][row], 4 - column);
      picture[row][column + 7] = bitRead(DIGITS[number % 10][row], 4 - column);
    }
  }
  picture[7][11] = dot;
  matrix.renderBitmap(picture, 8, 12);
}

// Asks the time server. Returns the seconds since 1970, or 0 without an answer.
unsigned long askForTime() {
  byte message[48] = { 0b11100011 };   // "What time is it?"
  udp.begin(2390);
  udp.beginPacket("pool.ntp.org", 123);
  udp.write(message, 48);
  udp.endPacket();

  unsigned long seconds = 0, asked = millis();
  while (!seconds && millis() - asked < 3000) {
    if (udp.parsePacket() < 48) continue;
    udp.read(message, 48);
    seconds = (unsigned long)message[40] << 24 | (unsigned long)message[41] << 16 | (unsigned long)message[42] << 8 | message[43];
    seconds -= 2208988800UL;           // the server counts from 1900
  }
  udp.stop();
  return seconds;
}

void setup() {
  Serial.begin(115200);
  matrix.begin();

  while (WiFi.status() != WL_CONNECTED) {
    Serial.println("Connecting to the Wi-Fi ...");
    WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  }
  while (!(startSeconds = askForTime())) Serial.println("No answer from the time server. I ask again.");
  startMillis = millis();
}

void loop() {
  unsigned long now = startSeconds + ZONE * 3600 + (millis() - startMillis) / 1000;
  int hours = now / 3600 % 24, minutes = now / 60 % 60;

  Serial.print("It is ");
  if (hours < 10) Serial.print("0");
  Serial.print(hours);
  Serial.print(minutes < 10 ? ":0" : ":");
  Serial.println(minutes);

  show(hours, false);
  delay(2000);
  show(minutes, true);
  delay(2000);
}
