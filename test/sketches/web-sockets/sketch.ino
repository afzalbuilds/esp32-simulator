// The page comes from port 80, and the WebSocket has a server of its own at port 81.
#include <WiFi.h>
#include <WebServer.h>
#include <WebSocketsServer.h>

WebServer server(80);
WebSocketsServer sockets(81);
int light = 0;

void onEvent(uint8_t number, WStype_t type, uint8_t *data, size_t length) {
  if (type == WStype_CONNECTED) { Serial.printf("[%u] connected to %s\n", number, data); sockets.sendTXT(number, "hello"); }
  if (type == WStype_DISCONNECTED) Serial.printf("[%u] is gone\n", number);
  if (type == WStype_TEXT) { light = atoi((const char *)data); analogWrite(2, light); String answer = "light " + String(light); sockets.broadcastTXT(answer); }
}

void setup() {
  Serial.begin(115200);
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  server.on("/", [] {
    server.send(200, "text/html", "<!DOCTYPE html><html><head><title>Slider</title></head><body><p id=\"text\">wait</p><script>"
      "const s = new WebSocket('ws://' + location.hostname + ':81/', ['arduino']);"
      "s.onmessage = m => { document.getElementById('text').textContent = m.data; if (m.data === 'hello') s.send('200'); };</script></body></html>");
  });
  server.on("/away", [] { server.sendHeader("Location", "http://" + WiFi.localIP().toString() + "/there"); server.send(302, "text/plain", ""); });
  server.on("/there", [] { server.send(200, "text/plain", "asked for " + server.hostHeader()); });
  server.begin();
  sockets.begin();
  sockets.onEvent(onEvent);
  Serial.println("Ready");
}

void loop() { server.handleClient(); sockets.loop(); delay(1); }
