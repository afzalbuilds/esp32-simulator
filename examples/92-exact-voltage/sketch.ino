// The ESP32 measures voltages only roughly. The ADS1115 is much more exact, and it has four inputs.
// Both measure the same slider here. Look at the numbers near the two ends.
#include <Adafruit_ADS1X15.h>

const int SLIDER = 34;
Adafruit_ADS1115 ads;            // SDA is 21, SCL is 22

void setup() {
  Serial.begin(115200);
  if (!ads.begin()) {            // address 0x48, with ADDR at GND or without a wire
    Serial.println("No ADS1115 found. Check the wires.");
    while (true) delay(1000);
  }
  ads.setGain(GAIN_ONE);         // up to 4.096 V, in steps of 0.125 mV
}

void loop() {
  int16_t number = ads.readADC_SingleEnded(0);
  float exact = ads.computeVolts(number);
  float rough = analogRead(SLIDER) * 3.3 / 4095;
  Serial.printf("ADS1115: %.4f V   ESP32: %.2f V\n", exact, rough);
  delay(300);
}
