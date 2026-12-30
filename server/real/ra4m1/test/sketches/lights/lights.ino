// NeoPixels with the libraries of Adafruit and FastLED
#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel strip(3, 6, NEO_GRB + NEO_KHZ800), ring(60, 2, NEO_GRB + NEO_KHZ800);
void setup() {
  Serial.begin(115200);
  strip.begin(); ring.begin();
  strip.setPixelColor(0, 255, 0, 0); strip.setPixelColor(1, 0, 255, 0); strip.setPixelColor(2, 1, 2, 3); strip.show();
  while (!Serial) delay(1);
  Serial.println("ready");
}
void loop() {
  if (Serial.read() == 'g') { for (int i = 0; i < 60; i++) ring.setPixelColor(i, i, 2 * i, 3 * i); ring.show(); strip.fill(strip.Color(0, 0, 9)); strip.show(); Serial.println("shown"); }
}
