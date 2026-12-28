// One button switches the lamps of all boards in the Wi-Fi. No board needs an address or a server:
// a message with UDP can go to everybody at once ("broadcast").
// Open this example in two or three windows, and start all of them.
// UDP does not say if a message arrived. For a lamp that is fine, for a door it is not.
#include <WiFi.h>
#include <WiFiUdp.h>
#include "arduino_secrets.h"   // name and password of the router

const int BUTTON = 4;
const int LAMP = 18;
const int PORT = 4210;   // all boards listen here
WiFiUDP udp;

void sayToAll(const char *text) {
  udp.beginPacket(IPAddress(255, 255, 255, 255), PORT);   // this address means: everybody
  udp.print(text);
  udp.endPacket();
}

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LAMP, OUTPUT);

  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  while (WiFi.status() != WL_CONNECTED) delay(200);
  udp.begin(PORT);
  Serial.print("I listen at ");
  Serial.println(WiFi.localIP());
}

void loop() {
  static bool before = HIGH;
  bool now = digitalRead(BUTTON);
  if (before == HIGH && now == LOW) {
    bool on = !digitalRead(LAMP);
    digitalWrite(LAMP, on);        // the own lamp: a board does not hear itself
    sayToAll(on ? "lamp on" : "lamp off");
    Serial.println(on ? "I say: lamp on" : "I say: lamp off");
  }
  before = now;

  if (udp.parsePacket()) {
    char letters[20];
    int count = udp.read(letters, 19);   // udp.readString() works too, but it always waits one second
    String text(letters, count);
    Serial.printf("%s says: %s\n", udp.remoteIP().toString().c_str(), text.c_str());
    if (text == "lamp on") digitalWrite(LAMP, HIGH);
    if (text == "lamp off") digitalWrite(LAMP, LOW);
  }
  delay(10);
}
