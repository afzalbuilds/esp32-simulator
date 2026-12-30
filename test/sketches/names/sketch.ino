// Names in the network, with everything that MDNS can do. The same sketch runs on two boards.
#include <ESPmDNS.h>
#include <HTTPClient.h>
#include <WebServer.h>
#include <WiFi.h>

WebServer server(80);

void setup() {
  Serial.begin(115200);
  Serial.printf("before Wi-Fi %d\n", MDNS.begin("room"));
  Serial.printf("before begin %d\n", MDNS.addService("room", "tcp", 80));
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(50);
  Serial.printf("empty name %d\n", MDNS.begin(""));
  Serial.printf("begin %d\n", MDNS.begin("Room"));
  bool first = MDNS.addService("room", "tcp", 80), again = MDNS.addService("_room", "_tcp", 81); Serial.printf("service %d, again %d\n", first, again);
  MDNS.addServiceTxt("room", "tcp", "path", "/info");
  server.on("/info", []() { server.send(200, "text/plain", "hello from " + WiFi.localIP().toString()); });
  server.begin();
  Serial.println("ready");
}

void loop() {
  server.handleClient();
  delay(2);
  switch (Serial.read()) {
    case 'h': { uint32_t t = millis(); IPAddress ip = MDNS.queryHost("room"); Serial.printf("room is %s, slow %d\n", ip.toString().c_str(), millis() - t > 1900); break; }
    case 'n': { uint32_t t = millis(); IPAddress ip = MDNS.queryHost("nobody"); Serial.printf("nobody is %s, slow %d\n", ip.toString().c_str(), millis() - t > 1900); break; }
    case 'b': { IPAddress ip; int ok = WiFi.hostByName("room.local", ip); Serial.printf("hostByName %d %s\n", ok, ip.toString().c_str()); break; }
    case 'g': {
      for (String path : {"/info", "/nothing"}) { HTTPClient http; http.begin("http://room.local" + path); int code = http.GET(); Serial.printf("answer %d %s\n", code, code == 200 ? http.getString().c_str() : ""); http.end(); }
      HTTPClient http; http.begin("http://room.local:81/"); Serial.printf("no server there: %d\n", http.GET()); http.end();
      break;
    }
    case 's': {
      int n = MDNS.queryService("room", "tcp");
      Serial.printf("services %d\n", n);
      for (int i = 0; i < n; i++) Serial.printf("%s | %s | %s | %u | %d %s=%s\n", MDNS.hostname(i).c_str(), MDNS.instanceName(i).c_str(), MDNS.address(i).toString().c_str(), MDNS.port(i), MDNS.numTxt(i), MDNS.txtKey(i, 0).c_str(), MDNS.txt(i, "path").c_str());
      break;
    }
    case 'e': MDNS.end(); Serial.println("ended"); break;
  }
}
