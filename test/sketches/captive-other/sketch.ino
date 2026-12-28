// The phone joins, and no page opens by itself. The phone must say why. The letter chooses the reason.
#include <DNSServer.h>
#include <WebServer.h>
#include <WiFi.h>

DNSServer dns;
WebServer server(80);
bool found = false, internet = false;

void setup() {
  Serial.begin(115200);
  Serial.printf("no access point: %d\n", dns.start());
  WiFi.onEvent([](WiFiEvent_t, WiFiEventInfo_t) { Serial.println("a phone came"); }, ARDUINO_EVENT_WIFI_AP_STACONNECTED);
  WiFi.softAP("Phones", "sunflower");
  server.on("/", []() { server.send(200, "text/plain", "home"); });
  server.onNotFound([]() {
    Serial.println("asked for " + server.hostHeader() + server.uri());
    if (internet) server.send(204); else if (found) server.send(200, "text/plain", "a page for guests"); else server.send(404);
  });
  server.begin();
  Serial.println("ready");
}

void loop() {
  server.handleClient();
  delay(2);
  int c = Serial.read();
  if (c < 'a') return;
  if (c == 'n') dns.start(53, "www.lamp.home", WiFi.softAPIP());   // only one name
  if (c == 'w') dns.start(53, "*", IPAddress(10, 0, 0, 1));        // a wrong address
  if (c == 'a') dns.start(53, "*", WiFi.softAPIP());               // right. start() without values would keep the wrong address
  if (c == 'i') internet = true;
  if (c == 'f') { internet = false; found = true; }
  Serial.printf("chosen %c, captive %d\n", c, dns.isCaptive());
}
