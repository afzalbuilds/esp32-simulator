// A web server that needs nothing in loop(): ESPAsyncWebServer. The page switches a light through a WebSocket.
#include <WiFi.h>
#include <AsyncTCP.h>
#include <ESPAsyncWebServer.h>
#include <LittleFS.h>

const int ledPin = 2;
bool on = false;
AsyncWebServer server(80);
AsyncWebSocket ws("/ws");
AsyncEventSource events("/events");

const char page[] PROGMEM = R"rawliteral(<!DOCTYPE HTML><html>
<head><title>Light</title></head>
<body><p>State: <span id="state">%STATE%</span></p><button id="button">Toggle</button>
<script>
  const socket = new WebSocket(`ws://${window.location.hostname}/ws`);
  socket.onmessage = m => { document.getElementById('state').textContent = m.data == '1' ? 'ON' : 'OFF'; };
  document.getElementById('button').onclick = () => socket.send('toggle');
</script></body></html>)rawliteral";

String fill(const String &name) { return name == "STATE" ? (on ? "ON" : "OFF") : String(); }

void onEvent(AsyncWebSocket *all, AsyncWebSocketClient *client, AwsEventType type, void *arg, uint8_t *data, size_t length) {
  if (type == WS_EVT_CONNECT) Serial.printf("Browser %u is here\n", client->id());
  if (type == WS_EVT_DISCONNECT) Serial.println("Browser is gone");
  if (type == WS_EVT_DATA) {
    AwsFrameInfo *info = (AwsFrameInfo *)arg;
    if (info->final && info->index == 0 && info->len == length && info->opcode == WS_TEXT && length == 6 && memcmp(data, "toggle", 6) == 0) {
      on = !on;
      digitalWrite(ledPin, on);
      ws.textAll(String(on));
    }
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(ledPin, OUTPUT);
  LittleFS.begin(true);
  File f = LittleFS.open("/hello.txt", "w");
  f.print("From the flash");
  f.close();
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);

  ws.onEvent(onEvent);
  server.addHandler(&ws);
  events.onConnect([](AsyncEventSourceClient *c) { c->send("welcome", nullptr, millis(), 1000); });
  server.addHandler(&events);
  server.on("/", HTTP_GET, [](AsyncWebServerRequest *r) { r->send(200, "text/html", page, fill); });
  server.on("/set", HTTP_GET, [](AsyncWebServerRequest *r) { r->send(200, "text/plain", r->hasParam("value") ? "value is " + r->getParam("value")->value() : String("no value")); });
  server.on("/form", HTTP_POST, [](AsyncWebServerRequest *r) { r->send(200, "text/plain", "hello " + r->getParam("name", true)->value()); });
  server.on("/big", HTTP_GET, [](AsyncWebServerRequest *r) {
    r->send(r->beginChunkedResponse("text/plain", [](uint8_t *out, size_t most, size_t at) -> size_t {
      const size_t size = 60000;
      size_t n = min(most, size - at);
      for (size_t i = 0; i < n; i++) out[i] = at + i == size - 1 ? '!' : 'a' + (at + i) % 26;
      return n;
    }));
  });
  server.serveStatic("/files/", LittleFS, "/");
  server.onNotFound([](AsyncWebServerRequest *r) { r->send(404, "text/plain", "nothing at " + r->url()); });
  server.begin();
  Serial.println("Ready");
}

void loop() { ws.cleanupClients(); events.send(String(millis()).c_str(), "time", millis()); delay(500); }
