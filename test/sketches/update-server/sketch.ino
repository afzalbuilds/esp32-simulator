// Two ready ways to a new program: HTTPUpdateServer makes a page that takes it, and HTTPUpdate asks a web server for it.
#include <HTTPUpdate.h>
#include <HTTPUpdateServer.h>
#include <WebServer.h>
#include <WiFi.h>
#include <esp_ota_ops.h>

WebServer server(80);
HTTPUpdateServer updater(true), locked;

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.printf("I run in %s.\n", esp_ota_get_running_partition()->label);
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  updater.setup(&server);
  locked.setup(&server, "/locked", "me", "secret");
  server.on("/", [] { server.send(200, "text/plain", "Hello"); });
  server.begin();
  httpUpdate.onStart([] { Serial.println("It begins."); });
  httpUpdate.onProgress([](int now, int all) { if (now == all) Serial.printf("All %s bytes.\n", all > 100000 ? "many" : "few"); });
  httpUpdate.onEnd([] { Serial.println("It is complete."); });
  Serial.println("Ready");
}

void loop() {
  server.handleClient();
  int c = Serial.read();
  if (c == 'b') Serial.printf("back: %d\n", Update.canRollBack() && Update.rollBack());
  if (c == 'r') ESP.restart();
  if (c == 'g') {
    WiFiClient client;
    httpUpdate.rebootOnUpdate(true);
    int r = httpUpdate.update(client, "http://updates.example/new.bin");
    Serial.printf("no restart: %d %s\n", r, httpUpdate.getLastErrorString().c_str());
  }
  delay(2);
}
