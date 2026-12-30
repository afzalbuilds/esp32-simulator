// Two LoRa radios on two boards. Which settings must be the same, and what the chip says.
// Letters: s send, c with callback, f fixed length, w other sync word, b other spreading factor, i inverted, n normal again, l slow, 1 listen once, x break
#include <SPI.h>
#include <LoRa.h>
#include "driver/gpio.h"

const int DIO0 = 26, DIO1 = 27;
int count = 0;
bool polling = true, fixed = false;

int reg(uint8_t a) { digitalWrite(5, LOW); SPI.transfer(a); int v = SPI.transfer(0); digitalWrite(5, HIGH); return v; }
void setReg(uint8_t a, uint8_t v) { digitalWrite(5, LOW); SPI.transfer(a | 0x80); SPI.transfer(v); digitalWrite(5, HIGH); }

void show(int size) {
  String text;
  while (LoRa.available()) text += (char)LoRa.read();
  Serial.printf("got %d: %s, snr %d, bytes over: %d\n", size, text.c_str(), (int)LoRa.packetSnr(), LoRa.available());
}

void start() {
  LoRa.setPins(5, 14, DIO0);
  int begun = LoRa.begin(433920000); Serial.printf("begin %d, version %02X, mode %02X\n", begun, reg(0x42), reg(0x01));
  LoRa.enableCrc();
}

void setup() {
  Serial.begin(115200);
  pinMode(DIO1, INPUT);
  start();
  Serial.printf("frequency %02X %02X %02X, word %02X\n", reg(6), reg(7), reg(8), reg(0x39));
}

void loop() {
  if (Serial.available()) {
    char c = Serial.read();
    if (c == 's') {
      LoRa.beginPacket(fixed);
      LoRa.printf("test %d", ++count);
      unsigned long t = micros();
      LoRa.endPacket();
      t = micros() - t;
      Serial.printf("sent %d, in time: %s\n", count, t > 30000 && t < 5000000 ? "yes" : "no");
    } else if (c == 'w') { LoRa.setSyncWord(0x77); Serial.println("word 77"); }
    else if (c == 'b') { LoRa.setSpreadingFactor(9); Serial.println("factor 9"); }
    else if (c == 'l') { LoRa.setSpreadingFactor(12); Serial.printf("factor 12, slow %d\n", reg(0x26) >> 3 & 1); }
    else if (c == 'i') { LoRa.enableInvertIQ(); Serial.println("inverted"); }
    else if (c == 'f') { fixed = true; Serial.println("fixed length"); }
    else if (c == 'n') { fixed = false; polling = true; start(); Serial.println("normal"); }
    else if (c == '1') {                 // it listens for 100 symbols, and then it rests
      polling = false;
      LoRa.idle(); setReg(0x12, 0xFF);
      LoRa.parsePacket();
      Serial.printf("mode %02X\n", reg(1));
      delay(400);
      Serial.printf("later mode %02X, flags %02X, DIO1 %d\n", reg(1), reg(0x12), digitalRead(DIO1));
      setReg(0x12, 0xFF);
      Serial.printf("cleared %02X, DIO1 %d\n", reg(0x12), digitalRead(DIO1));
    } else if (c == 'z') {               // while the chip sleeps, its memory for messages does not work
      LoRa.sleep(); setReg(0x0D, 0); setReg(0, 0x55); setReg(0x0D, 0);
      Serial.printf("asleep %02X, ", reg(0));
      LoRa.idle(); setReg(0x0D, 7); setReg(0, 0x55); setReg(0, 0x66); setReg(0x0D, 7);
      int first = reg(0), second = reg(0); Serial.printf("awake %02X %02X, ", first, second); Serial.printf("pointer %d\n", reg(0x0D));
    } else if (c == 'd') {               // is anybody sending? The chip looks for two symbols
      polling = false;
      LoRa.idle(); setReg(0x12, 0xFF); setReg(1, 0x87);
      while (!(reg(0x12) & 4)) delay(1);
      Serial.printf("searched, flags %02X, mode %02X\n", reg(0x12), reg(1));
    }
  }
  if (polling) { int n = LoRa.parsePacket(fixed ? 6 : 0); if (n) show(n); }
}
