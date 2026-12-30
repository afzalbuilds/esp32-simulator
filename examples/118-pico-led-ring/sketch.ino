// A comet goes round the ring: one bright light with a tail that fades. Each round has a new color.
// The ring gets 5 V from VBUS. The data from the Pico is 3.3 V. This usually works.
// If your ring flickers, use a level shifter for the data.
// Never connect the pin DOUT of the ring to the Pico: it gives 5 V.
#include <Adafruit_NeoPixel.h>

const int RING = 16;
const int COUNT = 16;
const int TAIL = 4;

Adafruit_NeoPixel ring(COUNT, RING, NEO_GRB + NEO_KHZ800);

const uint16_t HUES[] = { 0, 21845, 43690 };   // red, green, blue

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  ring.begin();
  ring.setBrightness(80);            // not too bright: the USB port gives only little power
}

void loop() {
  static int place = 0;
  static int color = 0;

  ring.clear();
  for (int i = 0; i < TAIL; i++) {
    int light = 255 >> (2 * i);      // 255, 63, 15, 3: each light of the tail is weaker
    ring.setPixelColor((place - i + COUNT) % COUNT, ring.ColorHSV(HUES[color], 255, light));
  }
  ring.show();

  if (place == 0) {
    Serial.printf("Color %d\n", color);
  }
  place++;
  if (place == COUNT) {
    place = 0;
    color = (color + 1) % 3;
  }
  delay(100);
}
