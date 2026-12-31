// The Wi-Fi of the Pico W and the Pico 2 W. One letter in the Serial Monitor starts one thing, and every answer ends with a line.
#include <WiFi.h>
#include <WiFiMulti.h>
#include <WiFiUdp.h>
#include <WebServer.h>
#include <HTTPClient.h>
#include <LEAmDNS.h>

WebServer web(80);
WiFiServer plain(8080);
WiFiUDP udp;
bool serving = false, listening = false, named = false;

String line() { while (!Serial.available()) delay(1); String s = Serial.readStringUntil('\n'); s.trim(); return s; }

void page(WiFiClient &c, const String &host, int port, const char *path) {
  unsigned long t = millis();
  int ok = c.connect(host.c_str(), port);
  Serial.printf("connect %d %lu ms\n", ok, millis() - t);
  if (!ok) return;
  c.print(String("GET ") + path + " HTTP/1.1\r\nHost: " + host + "\r\nConnection: close\r\n\r\n");
  unsigned long bytes = 0, sum = 0; String first = "", last = "";
  while (c.connected() || c.available()) while (c.available()) { int b = c.read(); if (b < 0) break; bytes++; sum += b; if (first.length() < 15) first += (char)b; last += (char)b; if (last.length() > 40) last.remove(0, 20); }
  c.stop();
  Serial.printf("got %lu bytes, sum %lu, first %s, last %s.\n", bytes, sum, first.c_str(), last.substring(last.length() - 5).c_str());
}
void address(const char *what, IPAddress ip) { Serial.printf("%s %s ", what, ip.toString().c_str()); }

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(115200);
  while (!Serial) delay(1);
  Serial.printf("status %d.\nready\n", WiFi.status());
}

void loop() {
  if (serving) web.handleClient();
  if (named) MDNS.update();
  if (listening) {
    WiFiClient c = plain.accept();
    if (c) { String s = c.readStringUntil('\n'); s.trim(); c.printf("you said %s\n", s.c_str()); c.stop(); Serial.printf("visitor %s\n", s.c_str()); }
  }
  if (!Serial.available()) return;
  char what = Serial.read();
  if (what == 'b') {                       // name, password
    String name = line(), password = line(); unsigned long t = millis();
    int r = password.length() ? WiFi.begin(name.c_str(), password.c_str()) : WiFi.begin(name.c_str());
    Serial.printf("begin %d %lu ms\n", r, millis() - t);
  }
  if (what == 'i') {
    uint8_t m[6] = {}; WiFi.BSSID(m);
    Serial.printf("name %s.\n", WiFi.SSID().c_str()); address("address", WiFi.localIP()); address("", WiFi.gatewayIP()); address("", WiFi.subnetMask()); address("", WiFi.dnsIP());
    Serial.printf("\nmac %s.\nrouter %02x%02x%02x%02x%02x%02x.\nsignal %d %d.\n", WiFi.macAddress().c_str(), m[0], m[1], m[2], m[3], m[4], m[5], (int)WiFi.RSSI(), WiFi.channel());
  }
  if (what == 's') { int n = WiFi.scanNetworks(); for (int i = 0; i < n; i++) Serial.printf("network %s %d %d %d.\n", WiFi.SSID(i), (int)WiFi.RSSI(i), WiFi.channel(i), WiFi.encryptionType(i)); Serial.printf("found %d.\n", n); }
  if (what == 'S') Serial.printf("status %d.\n", WiFi.status());
  if (what == 'd') { int r = WiFi.disconnect(); Serial.printf("disconnect %d %d.\n", r, WiFi.status()); }
  if (what == 'c') { String host = line(); int port = line().toInt(); String path = line(); WiFiClient c; page(c, host, port, path.c_str()); }
  if (what == 'C') { String host = line(); int port = line().toInt(); String path = line(); WiFiClientSecure c; c.setInsecure(); page(c, host, port, path.c_str()); }
  if (what == 'k') {                       // host, port, then a certificate: only this one counts
    String host = line(); int port = line().toInt(); String cert = ""; cert.reserve(3000);
    while (!cert.endsWith("END CERTIFICATE-----")) if (Serial.available()) cert += (char)Serial.read();
    Serial.printf("certificate %d\n", cert.length()); WiFiClientSecure c; NTP.begin("pool.ntp.org"); NTP.waitSet(); c.setCACert(cert.c_str()); page(c, host, port, "/");
    char why[100] = ""; int code = c.getLastSSLError(why, 100); Serial.printf("tls %d %s.\n", code, why);
  }
  if (what == 'g') { String url = line(); HTTPClient http; if (url.startsWith("https")) http.setInsecure(); http.begin(url); int r = http.GET(); Serial.printf("GET %d %s.\n", r, http.getString().substring(0, 40).c_str()); http.end(); }
  if (what == 'h') { IPAddress ip; String host = line(); unsigned long t = millis(); int r = WiFi.hostByName(host.c_str(), ip); Serial.printf("host %d %s after %lu ms\n", r, ip.toString().c_str(), millis() - t); }
  if (what == 'w') {
    web.on("/", [] { web.send(200, "text/html", "<p>Hello from the Pico</p>"); });
    web.on("/led", [] { digitalWrite(LED_BUILTIN, web.arg("on") == "1"); web.send(200, "text/plain", digitalRead(LED_BUILTIN) ? "on" : "off"); });
    web.on("/big", [] { String s; s.reserve(30001); for (int i = 0; i < 3000; i++) s += "0123456789"; web.send(200, "text/plain", s); });
    web.begin(); serving = true; Serial.println("serving.");
  }
  if (what == 'W') { web.stop(); serving = false; Serial.println("stopped."); }
  if (what == 'v') { plain.begin(); listening = true; Serial.println("listening."); }
  if (what == 'a') { String name = line(), password = line(); int r = WiFi.beginAP(name.c_str(), password.c_str()); Serial.printf("own %d %s %d.\n", r, WiFi.softAPIP().toString().c_str(), WiFi.status()); }
  if (what == 'A') { WiFi.mode(WIFI_AP_STA); String name = line(), password = line(); bool r = WiFi.softAP(name.c_str(), password.c_str()); Serial.printf("both %d %s.\n", r, WiFi.softAPIP().toString().c_str()); }
  if (what == 'G') Serial.printf("guests %d.\n", WiFi.softAPgetStationNum());
  if (what == 'E') { bool r = WiFi.softAPdisconnect(true); Serial.printf("own network off %d.\n", r); }
  if (what == 't') { NTP.begin("pool.ntp.org", "time.nist.gov"); bool ok = NTP.waitSet(10000); Serial.printf("time %d %lu.\n", ok, (unsigned long)time(nullptr)); }
  if (what == 'u') {                       // host, port, text: waits for one answer
    String host = line(); int port = line().toInt(); String text = line(); char b[64]; udp.begin(4210); udp.beginPacket(host.c_str(), port); udp.print(text); udp.endPacket();
    unsigned long from = millis(); int n = 0; while (!(n = udp.parsePacket()) && millis() - from < 3000) delay(1);
    int got = udp.read(b, 63); b[got > 0 ? got : 0] = 0; Serial.printf("answer %d %s from %s %d.\n", n, b, udp.remoteIP().toString().c_str(), udp.remotePort()); udp.stop();
  }
  if (what == 'U') {                       // long messages: out in several frames, and back
    String host = line(); int port = line().toInt(); static uint8_t b[4000]; for (int i = 0; i < 4000; i++) b[i] = i * 7; udp.begin(4211); udp.beginPacket(host.c_str(), port); udp.write(b, 4000); int sent = udp.endPacket();
    unsigned long from = millis(); int n = 0; while (!(n = udp.parsePacket()) && millis() - from < 3000) delay(1);
    memset(b, 0, 4000); int got = udp.read(b, 4000), good = 0; for (int i = 0; i < got; i++) good += b[i] == (uint8_t)(i * 7); Serial.printf("long %d %d %d.\n", sent, n, good); udp.stop();
  }
  if (what == 'j') { IPAddress group; group.fromString(line()); udp.beginMulticast(group, 5000); Serial.println("joined."); unsigned long from = millis(); int n = 0; while (!(n = udp.parsePacket()) && millis() - from < 5000) delay(1); char b[20]; int got = udp.read(b, 19); b[got > 0 ? got : 0] = 0; Serial.printf("group %d %s.\n", n, b); udp.stop(); }
  if (what == 'p') { String host = line(); int r = WiFi.ping(host); Serial.printf("ping %d.\n", r); }
  if (what == 'f') { WiFi.config(IPAddress(192, 168, 1, 77), IPAddress(192, 168, 1, 1), IPAddress(192, 168, 1, 1), IPAddress(255, 255, 255, 0)); Serial.println("fixed."); }
  if (what == 'F') { WiFi.config(IPAddress(192, 168, 0, 50)); Serial.println("fixed."); }
  if (what == 'H') { WiFi.setHostname("my-board"); Serial.printf("hostname %s.\n", WiFi.getHostname()); }
  if (what == 'm') { WiFiMulti multi; multi.addAP("nobody", "no-password"); multi.addAP("Simulator-WiFi", "12345678"); int r = multi.run(); Serial.printf("multi %d %s.\n", r, WiFi.SSID().c_str()); }
  if (what == 'n') { bool r = MDNS.begin(line().c_str()); MDNS.addService("http", "tcp", 80); named = true; Serial.printf("named %d.\n", r); }
  if (what == 'q') { int n = MDNS.queryService(line().c_str(), "tcp", 2000); Serial.printf("services %d", n); for (int i = 0; i < n; i++) Serial.printf(" %s %s %d", MDNS.hostname(i).c_str(), MDNS.IP(i).toString().c_str(), MDNS.port(i)); Serial.println('.'); }
  if (what == 'P') { bool off = WiFi.powerOff(); int s = WiFi.status(); bool on = WiFi.powerOn(); Serial.printf("power %d %d %d %d.\n", off, s, on, WiFi.status()); }
  if (what == 'R') { String url = line(); int n = 0; HTTPClient http; for (int i = 0; i < 20; i++) { http.begin(url); if (http.GET() == 200) { http.getString(); n++; } http.end(); } Serial.printf("twenty %d.\n", n); }
  if (what == '1' || what == '0') { digitalWrite(LED_BUILTIN, what == '1'); Serial.printf("light %d.\n", digitalRead(LED_BUILTIN)); }
}
