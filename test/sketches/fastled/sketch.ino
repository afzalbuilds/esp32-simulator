// FastLED sends the colors to a ring with 16 LEDs.
#include <FastLED.h>

const int count = 16;
CRGB leds[count];

void setup() {
  Serial.begin(115200);
  FastLED.addLeds<WS2812B, 4, GRB>(leds, count);
  FastLED.setDither(DISABLE_DITHER);
  leds[0] = CRGB::Red;
  leds[1] = CRGB(0, 255, 0);
  FastLED.show();
  Serial.println("Red");
  delay(500);
  fill_solid(leds, count, CRGB::Blue);
  FastLED.setBrightness(128);
  FastLED.show();
  Serial.println("Half");
#ifdef ESP32
  Serial.println("on an ESP32");
#endif
}

void loop() {
  static uint8_t hue = 0;
  delay(1000);
  fill_rainbow(leds, count, hue++, 16);
  FastLED.delay(20);
}
