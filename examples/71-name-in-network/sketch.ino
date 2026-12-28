// The board has a name in the network. Nobody must know its address: http://lamp.local is enough.
// Run this example in a second window, too. Two boards cannot have the same name, so one of them
// becomes lamp-2 by itself. The button of lamp-2 switches the lamp of the other board.
#include <ESPmDNS.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <WiFi.h>
#include "arduino_secrets.h"   // name and password of the router

const char NAME[] = "lamp";   // small letters, numbers and "-". Without ".local"
const int BUTTON = 4;
const int LAMP = 18;
WebServer server(80);

void showPage() {
  String page = "<!DOCTYPE html><meta name='viewport' content='width=device-width'><title>Lamp</title>";
  page += digitalRead(LAMP) ? "<h1>The lamp is on</h1>" : "<h1>The lamp is off</h1>";
  page += "<a href='/switch'>Switch it</a>";
  server.send(200, "text/html", page);
}

void switchLamp() {
  digitalWrite(LAMP, !digitalRead(LAMP));
  Serial.println(digitalRead(LAMP) ? "My lamp is on" : "My lamp is off");
  server.sendHeader("Location", "/");   // back to the page
  server.send(303);
}

void switchOther() {
  IPAddress lamp = MDNS.queryHost(NAME);   // "Who is lamp?" A board does not answer itself
  if (lamp == IPAddress()) {
    Serial.println("I found no other board with this name");
    return;
  }
  Serial.print("lamp.local is at ");
  Serial.println(lamp);
  HTTPClient http;
  http.begin("http://" + lamp.toString() + "/switch");
  Serial.printf("The other board answers %d\n", http.GET());   // 303: "go back to the page"
  http.end();
}

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LAMP, OUTPUT);

  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(200);

  MDNS.begin(NAME);
  MDNS.addService("http", "tcp", 80);
  server.on("/", showPage);
  server.on("/switch", switchLamp);
  server.begin();
  Serial.print("I am ready at ");
  Serial.println(WiFi.localIP());
}

void loop() {
  static bool before = HIGH;
  bool now = digitalRead(BUTTON);
  if (before == HIGH && now == LOW) switchOther();
  before = now;
  server.handleClient();
  delay(10);
}
