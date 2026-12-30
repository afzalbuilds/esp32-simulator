// The board gets a new program over Wi-Fi, without a cable. Try it:
// 1. Press Start. The lamp blinks slowly.
// 2. Change VERSION to 2 and BLINK to 100. Do not press Start. Press the button "…", then "Save the program (.bin)".
//    In the Arduino IDE this is: Sketch, Export Compiled Binary.
// 3. Open the web page of the board, choose this file, and send it. Now the lamp blinks fast.
// The new program needs this page, too. Without it, the next update needs a cable again.
#include <HTTPUpdateServer.h>
#include <WebServer.h>
#include <WiFi.h>
#include "arduino_secrets.h"   // name and password of the router

const int VERSION = 1;
const int BLINK = 600;   // milliseconds
const int LAMP = 18;
WebServer server(80);
HTTPUpdateServer updater;

void showPage() {
  String page = "<!DOCTYPE html><meta name='viewport' content='width=device-width'><title>My board</title>";
  page += "<h1>Version " + String(VERSION) + "</h1><a href='/update'>Send a new program</a>";
  server.send(200, "text/html", page);
}

void setup() {
  Serial.begin(115200);
  pinMode(LAMP, OUTPUT);
  Serial.printf("This is version %d\n", VERSION);

  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(200);

  server.on("/", showPage);
  updater.setup(&server);   // makes the page /update
  // At home, use a name and a password. Without them, everybody in your Wi-Fi can change the program:
  // updater.setup(&server, "/update", "admin", "a good password");
  server.begin();
  Serial.print("My page is http://");
  Serial.println(WiFi.localIP());
}

void loop() {
  server.handleClient();
  digitalWrite(LAMP, millis() / BLINK % 2);   // without delay(), so the page answers at once
  delay(2);
}
