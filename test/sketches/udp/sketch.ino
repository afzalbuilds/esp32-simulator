// Messages with UDP between two boards: to one, to all, to a group. Both boards run this sketch.
#include <WiFi.h>
#include <WiFiUdp.h>

WiFiUDP udp, group;
const IPAddress GROUP(239, 1, 2, 3);
IPAddress other;

void send(IPAddress to, uint16_t port, const char *text) {
  int begun = udp.beginPacket(to, port);
  udp.print(text);
  int sent = udp.endPacket();
  Serial.printf("sent %s: %d %d\n", text, begun, sent);
}

void setup() {
  Serial.begin(115200);
  delay(300);
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  Serial.printf("ports %d %d\n", udp.begin(4210), group.beginMulticast(GROUP, 5000));
  Serial.printf("no group %d\n", WiFiUDP().beginMulticast(IPAddress(192, 168, 1, 9), 5001));
  Serial.println("Ready");
}

void loop() {
  static bool slow = false;
  switch (Serial.read()) {
    case 'a': send(IPAddress(255, 255, 255, 255), 4210, "to-all"); break;
    case 'n': send(WiFi.broadcastIP(), 4210, "to-net"); break;
    case 'o': send(other, 4210, "to-one"); break;
    case 'g': send(GROUP, 5000, "to-group"); break;
    case 'x': send(other, 4999, "to-nobody"); break;
    case 'm': for (int i = 0; i < 12; i++) { udp.beginPacket(other, 4210); udp.printf("many %d", i); udp.endPacket(); } Serial.println("sent many"); break;
    case 's': slow = true; Serial.println("I sleep"); delay(4000); break;
    case 'l': { static uint8_t big[1400]; memset(big, 'x', sizeof big); udp.beginPacket(other, 4210); udp.write(big, sizeof big); Serial.printf("long %d\n", udp.endPacket()); break; }
  }
  int n = udp.parsePacket();
  if (n) {
    if (n > 100) { Serial.printf("got long %d, %d again\n", n, udp.parsePacket()); while (udp.read() >= 0) {} }
    else {
      char text[40] = "";
      udp.read(text, sizeof text - 1);
      bool mine = udp.remoteIP() == WiFi.localIP();
      other = udp.remoteIP();
      static int count = 0;
      if (slow) Serial.printf("late %d: %s\n", ++count, text);
      else Serial.printf("got %s, %d bytes, port %d, from me %d\n", text, n, udp.remotePort(), mine);
      if (String(text).startsWith("to-")) { udp.beginPacket(udp.remoteIP(), udp.remotePort()); udp.print("thanks"); udp.endPacket(); }
    }
  }
  if (group.parsePacket()) Serial.printf("group: %s\n", group.readString().c_str());
  delay(5);
}
