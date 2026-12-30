// A web page on the Arduino Uno R4 WiFi: three buttons in the browser switch the light matrix.
// Open the address from the Serial Monitor. In the simulator, use the link above the board.
// On this board, the library for Wi-Fi is WiFiS3. (On an ESP32 it is WiFi.h.)
#include <WiFiS3.h>
#include <Arduino_LED_Matrix.h>
#include "arduino_secrets.h"

WiFiServer server(80);
ArduinoLEDMatrix matrix;
String shown = "nothing";

// A picture is 8 rows of 12 lights. 1 is on, 0 is off.
byte heart[8][12] = {
  { 0,0,0,1,1,0,0,1,1,0,0,0 },
  { 0,0,1,1,1,1,1,1,1,1,0,0 },
  { 0,0,1,1,1,1,1,1,1,1,0,0 },
  { 0,0,1,1,1,1,1,1,1,1,0,0 },
  { 0,0,0,1,1,1,1,1,1,0,0,0 },
  { 0,0,0,0,1,1,1,1,0,0,0,0 },
  { 0,0,0,0,0,1,1,0,0,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 }
};
byte smile[8][12] = {
  { 0,0,0,1,1,0,0,1,1,0,0,0 },
  { 0,0,0,1,1,0,0,1,1,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,1,0,0,0,0,0,0,0,0,1,0 },
  { 0,0,1,0,0,0,0,0,0,1,0,0 },
  { 0,0,0,1,1,1,1,1,1,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 },
  { 0,0,0,0,0,0,0,0,0,0,0,0 }
};

void setup() {
  Serial.begin(115200);
  matrix.begin();

  while (WiFi.status() != WL_CONNECTED) {
    Serial.println("Connecting to the Wi-Fi ...");
    WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);   // waits until it is connected, but not longer than 10 seconds
  }
  server.begin();
  Serial.print("The page is ready: http://");
  Serial.println(WiFi.localIP());
}

void loop() {
  WiFiClient browser = server.available();
  if (!browser) return;

  String line = browser.readStringUntil('\n');       // for example: GET /heart HTTP/1.1
  while (browser.connected()) {                      // the rest of the question ends with an empty line
    String more = browser.readStringUntil('\n');
    if (more.length() <= 1) break;
  }

  if (line.startsWith("GET /heart ")) { matrix.renderBitmap(heart, 8, 12); shown = "a heart"; }
  if (line.startsWith("GET /smile ")) { matrix.renderBitmap(smile, 8, 12); shown = "a smile"; }
  if (line.startsWith("GET /off "))   { matrix.clear(); shown = "nothing"; }
  Serial.println("The matrix shows " + shown);

  browser.print("HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nConnection: close\r\n\r\n");
  browser.print("<!DOCTYPE html><title>Light matrix</title><meta name=\"viewport\" content=\"width=device-width\">");
  browser.print("<style>body{font:20px sans-serif;text-align:center}a{display:inline-block;margin:8px;padding:14px 22px;border-radius:8px;background:#17456b;color:#fff}</style>");
  browser.print("<h1>The matrix shows " + shown + "</h1>");
  browser.print("<a href=\"/heart\">Heart</a><a href=\"/smile\">Smile</a><a href=\"/off\">Off</a>");
  browser.stop();
}
