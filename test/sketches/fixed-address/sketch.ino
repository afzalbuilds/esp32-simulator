// A fixed address in the network of the router, and an own network that goes on and off.
#include <WebServer.h>
#include <WiFi.h>

WebServer server(80);

void setup() {
  Serial.begin(115200);
  WiFi.config(IPAddress(192, 168, 1, 184), IPAddress(192, 168, 1, 1), IPAddress(255, 255, 255, 0), IPAddress(192, 168, 1, 1));
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  Serial.println("Address " + WiFi.localIP().toString() + ", router " + WiFi.gatewayIP().toString());
  server.on("/", [] { server.send(200, "text/plain", "asked for " + server.hostHeader()); });
  server.begin();
}

void loop() {
  server.handleClient();
  if (Serial.available()) {
    String word = Serial.readStringUntil('\n');
    if (word == "on") Serial.printf("Own network: %d\n", WiFi.softAP("Own network", "own-password"));
    if (word == "look") Serial.printf("Found %d\n", WiFi.scanNetworks());
    if (word == "off") Serial.printf("Off: %d\n", WiFi.softAPdisconnect(true));
  }
  delay(5);
}
