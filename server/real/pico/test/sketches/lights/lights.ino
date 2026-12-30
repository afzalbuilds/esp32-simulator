// NeoPixels through the PIO of the chip
#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel strip(3, 16, NEO_GRB + NEO_KHZ800), ring(60, 10, NEO_GRB + NEO_KHZ800);
void setup() {
  Serial.begin(115200);
  strip.begin(); ring.begin();
  strip.setPixelColor(0, 255, 0, 0); strip.setPixelColor(1, 0, 255, 0); strip.setPixelColor(2, 1, 2, 3); strip.show();
  while (!Serial) delay(1);
  Serial.println("ready");
}
int n = 0;
void loop() {
  if (Serial.read() == 'g') { for (int i = 0; i < 60; i++) ring.setPixelColor(i, i, 2 * i, 3 * i); ring.show(); strip.fill(strip.Color(0, 0, 9)); strip.show(); Serial.println("shown"); }
}
