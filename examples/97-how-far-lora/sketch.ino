// How far does LoRa reach? A higher spreading factor (SF) reaches further, but needs more time.
// Libraries: LoRa (Sandeep Mistry), Adafruit SSD1306
#include <SPI.h>
#include <Wire.h>
#include <LoRa.h>
#include <Adafruit_SSD1306.h>

const int NSS = 5, RST = 14, DIO0 = 2, BUTTON = 27;
const long FREQUENCY = 433E6;     // 433E6, 868E6 or 915E6: ask which one your country allows
const int FACTORS[] = {7, 9, 12};

Adafruit_SSD1306 display(128, 64, &Wire, -1);
int choice = 0, number = 0;
unsigned long lastSent = 0, waiting = 1000, airTime = 0;
String heard = "nothing yet", strength = "";

void show() {
  display.clearDisplay();
  display.setCursor(0, 0);
  display.setTextSize(2);
  display.printf("SF%d\n", FACTORS[choice]);
  display.setTextSize(1);
  display.printf("\nSent %d in %lu ms\n\n", number, airTime);
  display.println("Got: " + heard);
  display.println(strength);
  display.display();
}

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);

  LoRa.setPins(NSS, RST, DIO0);
  if (!LoRa.begin(FREQUENCY)) {
    Serial.println("The LoRa radio does not answer. Check the wires.");
    while (true) delay(1000);
  }
  LoRa.enableCrc();
  LoRa.setSpreadingFactor(FACTORS[choice]);
  Serial.println("Ready with SF7");
  show();
}

void loop() {
  static bool before = false;
  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed && !before) {             // both boards need the same spreading factor
    choice = (choice + 1) % 3;
    LoRa.setSpreadingFactor(FACTORS[choice]);
    heard = "nothing yet";
    strength = "";
    Serial.printf("Now with SF%d\n", FACTORS[choice]);
    show();
  }
  before = pressed;

  if (millis() - lastSent > waiting) {
    unsigned long start = millis();
    LoRa.beginPacket();
    LoRa.printf("number %d", ++number);
    LoRa.endPacket();
    airTime = millis() - start;
    lastSent = millis();
    waiting = random(2000, 8000);      // when both boards send at the same moment, nobody hears it
    Serial.printf("Sent number %d in %lu ms\n", number, airTime);
    show();
  }

  if (LoRa.parsePacket()) {
    lastSent = millis();               // now the other board listens, so this one can answer soon
    waiting = 2500;
    heard = "";
    while (LoRa.available()) heard += (char)LoRa.read();   // LoRa.readString() works too, but it always waits one second, and then the button does nothing
    strength = String(LoRa.packetRssi()) + " dBm, SNR " + String(LoRa.packetSnr(), 1);
    Serial.println("Got " + heard + ", " + strength);
    show();
  }
  delay(5);                            // a short rest. The radio still hears every message
}
