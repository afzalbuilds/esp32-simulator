// The board is a small web server. The page has two links, and each link is a command for the lamp.
#include <WebServer.h>
#include <WiFi.h>
#include "arduino_secrets.h"   // name and password of the router

const int LAMP = 4;
WebServer server(80);

const char PAGE[] = R"(<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width">
  <title>Lamp</title>
  <style>body { font: 24px sans-serif; text-align: center; margin-top: 60px } a { padding: 12px }</style>
</head>
<body>
  <h1>The lamp is STATE</h1>
  <p><a href="/on">On</a> <a href="/off">Off</a></p>
</body>
</html>)";

void showPage() {
  String page = PAGE;
  page.replace("STATE", digitalRead(LAMP) ? "on" : "off");
  server.send(200, "text/html", page);
}

void switchLamp(bool on) {
  digitalWrite(LAMP, on);
  Serial.printf("Somebody switched the lamp %s\n", on ? "on" : "off");
  server.sendHeader("Location", "/");   // back to the page
  server.send(303);
}

void setup() {
  Serial.begin(115200);
  pinMode(LAMP, OUTPUT);

  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(200);

  server.on("/", showPage);
  server.on("/on", []() { switchLamp(true); });
  server.on("/off", []() { switchLamp(false); });
  server.begin();
  Serial.print("The page is ready: http://");
  Serial.println(WiFi.localIP());
}

void loop() {
  server.handleClient();   // answers the visitors, so it must run all the time
  delay(2);
}
