// A web page on the Raspberry Pi Pico W: two buttons in the browser switch the light on the board.
// Open the address from the Serial Monitor. In the simulator, use the link above the board.
#include <WiFi.h>
#include <WebServer.h>
#include "arduino_secrets.h"           // name and password of the router

WebServer server(80);

void showPage() {
  bool isOn = digitalRead(LED_BUILTIN);
  String page = "<!DOCTYPE html><title>Pico W</title><meta name=\"viewport\" content=\"width=device-width\">";
  page += "<style>body{font:20px sans-serif;text-align:center}a{display:inline-block;margin:8px;padding:14px 22px;border-radius:8px;background:#1f6b4a;color:#fff}</style>";
  page += isOn ? "<h1>The light is on</h1>" : "<h1>The light is off</h1>";
  page += "<a href=\"/on\">On</a><a href=\"/off\">Off</a>";
  page += "<p>The chip has " + String(analogReadTemp(), 1) + " &deg;C.</p>";
  server.send(200, "text/html; charset=utf-8", page);
}

void lightOn() {
  digitalWrite(LED_BUILTIN, HIGH);
  Serial.println("The light is on");
  showPage();
}

void lightOff() {
  digitalWrite(LED_BUILTIN, LOW);
  Serial.println("The light is off");
  showPage();
}

void setup() {
  Serial.begin(115200);
  delay(1000);                         // the computer needs a moment to find the USB port
  pinMode(LED_BUILTIN, OUTPUT);        // on a Pico W, always write LED_BUILTIN and not a number

  Serial.println("Connecting to the Wi-Fi ...");
  while (WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS) != WL_CONNECTED) {   // waits, but not longer than 30 seconds
    Serial.println("Not connected. I try again ...");
  }

  server.on("/", showPage);
  server.on("/on", lightOn);
  server.on("/off", lightOff);
  server.begin();
  Serial.print("The page is ready: http://");
  Serial.println(WiFi.localIP());
}

void loop() {
  server.handleClient();               // answers the browser
  if (WiFi.status() != WL_CONNECTED) { // the router was away: this board does not connect again by itself
    Serial.println("The Wi-Fi is gone. I connect again ...");
    WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  }
}
