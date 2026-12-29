// LoRa sends small messages over kilometers, without Wi-Fi and without the internet.
// Library: LoRa (Sandeep Mistry)
#include <SPI.h>
#include <LoRa.h>

const int NSS = 5, RST = 14, DIO0 = 2;   // SCK is 18, MISO is 19, MOSI is 23
const int BUTTON = 4, LAMP = 26;
const long FREQUENCY = 433E6;            // 433E6, 868E6 or 915E6: ask which one your country allows

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LAMP, OUTPUT);

  LoRa.setPins(NSS, RST, DIO0);
  if (!LoRa.begin(FREQUENCY)) {
    Serial.println("The LoRa radio does not answer. Check the wires.");
    while (true) delay(1000);
  }
  LoRa.setSyncWord(0x42);                // only radios with the same number understand each other
  LoRa.enableCrc();                      // a broken message is thrown away
  Serial.println("LoRa is ready");
}

void send(const String &text) {
  unsigned long start = millis();
  LoRa.beginPacket();
  LoRa.print(text);
  LoRa.endPacket();                      // waits until everything is sent
  Serial.printf("Sent \"%s\" in %lu ms\n", text.c_str(), millis() - start);
}

void loop() {
  static bool before = false;
  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed != before) {
    before = pressed;
    send(pressed ? "lamp on" : "lamp off");
  }

  if (LoRa.parsePacket()) {              // a message is here
    String text;
    while (LoRa.available()) text += (char)LoRa.read();
    digitalWrite(LAMP, text == "lamp on");
    Serial.printf("Got \"%s\", strength %d dBm\n", text.c_str(), LoRa.packetRssi());
  }
}
