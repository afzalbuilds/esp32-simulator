// Usual mistakes with LoRa. Board 1 sends every 700 ms when "s" comes, board 2 listens in different ways.
#include <SPI.h>
#include <LoRa.h>

int pause = 0, count = 0;
bool sending = false, callback = false;
volatile int arrived = 0;

void onMessage(int size) { arrived = size; }

void setup() {
  Serial.begin(115200);
  LoRa.setPins(5, 14, 26);
  Serial.println(LoRa.begin(433E6) ? "ready" : "no radio");
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    if (c == 's') sending = !sending;
    if (c == 'p') pause = 1500;
    if (c == 'c') { pause = 0; callback = true; LoRa.onReceive(onMessage); LoRa.receive(); Serial.println("with a function"); }
    if (c == 'u') { LoRa.begin(868E6); Serial.println("868 MHz"); }
    if (c == '6') { LoRa.setSpreadingFactor(6); Serial.println("factor 6"); }
  }
  static unsigned long last = 0;
  if (sending && millis() - last > 700) {
    last = millis();
    LoRa.beginPacket();
    LoRa.print(++count);
    LoRa.endPacket();
    Serial.printf("sent %d\n", count);
  }
  if (!sending && !callback && LoRa.parsePacket()) Serial.printf("got %s\n", LoRa.readString().c_str());
  if (arrived) { arrived = 0; Serial.println("function called"); }
  delay(pause);
}
