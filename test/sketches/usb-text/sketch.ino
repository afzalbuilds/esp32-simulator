// Text over the USB port of the chip, right after a long time without interrupts. The official package looks for the cable in every tick. When
// interrupts come back, it does all missed ticks at once, sees no sign of the computer in them, and thinks for a moment that the cable is gone.
// Then text waits for the next one, only now and then it has luck. The ESP32-S3 looks for the cable on its other core, and the first ESP32 has a serial port: there, nothing waits.
void setup() {
  Serial.begin(115200);
  delay(100);
  Serial.println("Ready");
}

void loop() {
  if (!Serial.available()) return;
  char c = Serial.read();
  if (c < 'a') return;                    // the end of the line
  noInterrupts();
  delayMicroseconds(20000);               // the DHT library needs even longer when its sensor does not answer
  interrupts();
  if (c >= 'w') delay(2);                 // now there is a new sign of the computer
  Serial.printf("Text %c\n", c);
}
