// Every LED needs 3 bytes of memory. The Nano has 2048 bytes, so about 500 LEDs are the end.
#include <Adafruit_NeoPixel.h>

const int RING = 6;
const int COUNT = 16;

Adafruit_NeoPixel ring(COUNT, RING, NEO_GRB + NEO_KHZ800);

void setup() {
  Serial.begin(9600);
  ring.begin();
  ring.setBrightness(80);
}

void loop() {
  static byte place = 0;
  unsigned int hue = map(analogRead(A0), 0, 1023, 0, 43690);   // "int" ends at 32767 on this board, "unsigned int" at 65535
  ring.clear();
  ring.setPixelColor(place, ring.ColorHSV(hue));   // 0 is red, 21845 is green, 43690 is blue
  ring.show();
  if (place == 0) {
    Serial.print(F("Hue "));
    Serial.println(hue);
  }
  place = (place + 1) % COUNT;
  delay(100);
}
