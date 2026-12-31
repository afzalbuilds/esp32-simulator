// The Wi-Fi of the Uno R4 WiFi. One letter in the Serial Monitor starts one thing, and every answer ends with a line.
#include <WiFiS3.h>
#include <WiFiUdp.h>
#include <WiFiSSLClient.h>

WiFiServer server(80);
WiFiUDP udp;
bool serving = false;

String line() { while (!Serial.available()) {} String s = Serial.readStringUntil('\n'); s.trim(); return s; }
void mac(const char *what, const uint8_t *m) { Serial.print(what); for (int i = 0; i < 6; i++) { if (m[i] < 16) Serial.print('0'); Serial.print(m[i], HEX); } Serial.println('.'); }

void page(Client &c, const String &host, int port, const char *path) {
  unsigned long t = millis();
  int ok = c.connect(host.c_str(), port);
  Serial.print("connect "); Serial.print(ok); Serial.print(' '); Serial.print(millis() - t); Serial.println(" ms");
  if (!ok) return;
  c.print(String("GET ") + path + " HTTP/1.1\r\nHost: " + host + "\r\nConnection: close\r\n\r\n");
  unsigned long bytes = 0, sum = 0; String first = "", last = "";
  while (c.connected() || c.available()) while (c.available()) { int b = c.read(); if (b < 0) break; bytes++; sum += b; if (first.length() < 15) first += (char)b; last += (char)b; if (last.length() > 40) last.remove(0, 20); }
  c.stop();
  Serial.print("got "); Serial.print(bytes); Serial.print(" bytes, sum "); Serial.print(sum); Serial.print(", first "); Serial.print(first); Serial.print(", last "); Serial.print(last.substring(last.length() - 5)); Serial.println('.');
}

void setup() {
  Serial.begin(115200);
  delay(500);
  Serial.print("firmware "); Serial.print(WiFi.firmwareVersion()); Serial.println(String(WiFi.firmwareVersion()) < WIFI_FIRMWARE_LATEST_VERSION ? " Please upgrade the firmware" : " good");
  Serial.print("status "); Serial.print(WiFi.status()); Serial.println('.');
  Serial.println("ready");
}

void loop() {
  if (serving) {
    WiFiClient c = server.available();
    if (c) {
      String s = "";
      while (c.connected()) if (c.available()) { char x = c.read(); s += x; if (s.endsWith("\r\n\r\n")) break; }
      c.println("HTTP/1.1 200 OK"); c.println("Content-Type: text/html"); c.println("Connection: close"); c.println(); c.print("<p>Hello from the R4</p>");
      delay(1); c.stop();
      Serial.print("visitor "); Serial.println(s.substring(0, s.indexOf('\r')));
    }
  }
  if (!Serial.available()) return;
  char what = Serial.read();
  if (what == 'b') {                       // name, password
    String name = line(), password = line(); unsigned long t = millis();
    int r = password.length() ? WiFi.begin(name.c_str(), password.c_str()) : WiFi.begin(name.c_str());
    Serial.print("begin "); Serial.print(r); Serial.print(' '); Serial.print(millis() - t); Serial.println(" ms");
  }
  if (what == 'i') {
    uint8_t m[6] = {}; Serial.print("name "); Serial.println(WiFi.SSID()); Serial.print("address "); Serial.print(WiFi.localIP()); Serial.print(' '); Serial.print(WiFi.gatewayIP()); Serial.print(' '); Serial.print(WiFi.subnetMask()); Serial.print(' '); Serial.print(WiFi.dnsIP()); Serial.println('.');
    WiFi.macAddress(m); mac("mac ", m); memset(m, 0, 6); WiFi.BSSID(m); mac("router ", m);
    Serial.print("signal "); Serial.print(WiFi.RSSI()); Serial.println('.');
  }
  if (what == 's') { int n = WiFi.scanNetworks(); for (int i = 0; i < n; i++) { Serial.print("network "); Serial.print(WiFi.SSID(i)); Serial.print(' '); Serial.print(WiFi.RSSI(i)); Serial.print(' '); Serial.print(WiFi.channel(i)); Serial.print(' '); Serial.print(WiFi.encryptionType(i)); Serial.println('.'); } Serial.print("found "); Serial.print(n); Serial.println('.'); }
  if (what == 'S') { Serial.print("status "); Serial.print(WiFi.status()); Serial.println('.'); }
  if (what == 'd') { Serial.print("disconnect "); Serial.print(WiFi.disconnect()); Serial.print(' '); Serial.print(WiFi.status()); Serial.println('.'); }
  if (what == 'c') { String host = line(); int port = line().toInt(); String path = line(); WiFiClient c; page(c, host, port, path.c_str()); }
  if (what == 'C') { String host = line(); int port = line().toInt(); String path = line(); WiFiSSLClient c; page(c, host, port, path.c_str()); }
  if (what == 'h') { IPAddress ip; String host = line(); int r = WiFi.hostByName(host.c_str(), ip); Serial.print("host "); Serial.print(r); Serial.print(' '); Serial.print(ip); Serial.println('.'); }
  if (what == 'w') { server.begin(); serving = true; Serial.println("serving."); }
  if (what == 'a') { String name = line(), password = line(); int r = WiFi.beginAP(name.c_str(), password.c_str()); Serial.print("own "); Serial.print(r); Serial.print(' '); Serial.print(WiFi.localIP()); Serial.print(' '); Serial.print(WiFi.status()); Serial.println('.'); }
  if (what == 't') {                       // the time from the internet
    byte p[48] = { 0xe3 }; udp.begin(2390); udp.beginPacket("pool.ntp.org", 123); udp.write(p, 48); Serial.print("sent "); Serial.println(udp.endPacket());
    unsigned long from = millis(); int n = 0; while (!(n = udp.parsePacket()) && millis() - from < 3000) {}
    udp.read(p, 48); Serial.print("time "); Serial.print(n); Serial.print(' '); Serial.print(((unsigned long)p[40] << 24 | (unsigned long)p[41] << 16 | p[42] << 8 | p[43]) - 2208988800UL); Serial.print(' '); Serial.print(udp.remotePort()); Serial.println('.'); udp.stop();
  }
  if (what == 'u') {                       // host, port, text: waits for one answer
    String host = line(); int port = line().toInt(); String text = line(); char b[64]; udp.begin(4210); udp.beginPacket(host.c_str(), port); udp.print(text); udp.endPacket();
    unsigned long from = millis(); int n = 0; while (!(n = udp.parsePacket()) && millis() - from < 3000) {}
    int got = udp.read(b, 63); b[got > 0 ? got : 0] = 0; Serial.print("answer "); Serial.print(n); Serial.print(' '); Serial.print(b); Serial.print(" from "); Serial.print(udp.remoteIP()); Serial.println('.'); udp.stop();
  }
  if (what == 'k') {                       // host, port, then a certificate: only this one counts
    String host = line(); int port = line().toInt(); String cert = ""; cert.reserve(3000);
    while (!cert.endsWith("END CERTIFICATE-----")) if (Serial.available()) cert += (char)Serial.read();   // indexOf() would be too slow for the 512 bytes that wait in Serial
    Serial.print("certificate "); Serial.println(cert.length()); WiFiSSLClient c; c.setCACert(cert.c_str()); page(c, host, port, "/");
  }
  if (what == 'x') {                       // two visitors that say nothing get the same text, then the first one says something
    server.begin(); Serial.println("open."); WiFiClient one, two; while (!one) one = server.accept(); while (!two) two = server.accept();
    Serial.print("to all "); Serial.print(server.write((const uint8_t *)"good day\n", 9)); Serial.println('.');
    while (!one.available()) {} Serial.print("peek "); Serial.print((char)one.peek()); Serial.print((char)one.read()); Serial.print((char)one.read()); Serial.println('.'); one.stop(); two.stop();
  }
  if (what == 'f') { WiFi.config(IPAddress(192, 168, 1, 77)); Serial.println("fixed."); }
  if (what == 'g') { Serial.print("clock "); Serial.print(WiFi.getTime()); Serial.println('.'); }
  if (what == 'p') { Serial.print("ping "); Serial.print(WiFi.ping("data.example")); Serial.println('.'); }
  if (what == 'H') { unsigned long t = millis(); WiFi.setHostname("my-board"); Serial.print("hostname "); Serial.print(millis() - t); Serial.println(" ms"); }
  if (what == 'B') { std::string r; unsigned long t = millis(); bool ok = modem.write(std::string(PROMPT(_HCI_BEGIN)), r, "%s", CMD(_HCI_BEGIN)); Serial.print("bluetooth "); Serial.print(ok); Serial.println(millis() - t < 1000 ? " at once." : " late."); }
  if (what == 'e') { WiFi.end(); Serial.print("end "); Serial.print(WiFi.status()); Serial.println('.'); }
}
