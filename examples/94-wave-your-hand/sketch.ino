// The APDS-9960 sees how a hand moves over it. Up and down: brighter and darker. Left and right: another color.
#include <Adafruit_APDS9960.h>
#include <Adafruit_NeoPixel.h>

Adafruit_APDS9960 eye;                              // SDA is 21, SCL is 22
Adafruit_NeoPixel strip(8, 13, NEO_GRB + NEO_KHZ800);
const char *names[] = { "warm white", "red", "green", "blue" };
const uint32_t colors[] = { 0xFFB060, 0xFF0000, 0x00FF00, 0x0000FF };
int color = 0, light = 2;                           // light: 0 is off, 4 is the brightest

void show() {
  strip.setBrightness(light * 60);
  strip.fill(colors[color]);
  strip.show();
  Serial.printf("Light %d of 4, %s\n", light, names[color]);
}

void setup() {
  Serial.begin(115200);
  strip.begin();
  if (!eye.begin()) {
    Serial.println("No APDS-9960 found. Check the wires.");
    while (true) delay(1000);
  }
  eye.enableProximity(true);                        // it first looks if something is near
  eye.enableGesture(true);
  show();
}

void loop() {
  switch (eye.readGesture()) {
    case APDS9960_UP:    light = min(light + 1, 4); break;
    case APDS9960_DOWN:  light = max(light - 1, 0); break;
    case APDS9960_LEFT:  color = (color + 3) % 4; break;
    case APDS9960_RIGHT: color = (color + 1) % 4; break;
    default: return;                                // no hand
  }
  show();
}
