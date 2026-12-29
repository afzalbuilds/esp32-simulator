// The INA219 sits in the plus wire of the lights. It measures the current that flows through it.
// Which color needs the most power? White is red, green and blue together.
#include <Adafruit_INA219.h>
#include <Adafruit_NeoPixel.h>

Adafruit_INA219 meter;                             // SDA is 21, SCL is 22
Adafruit_NeoPixel strip(8, 13, NEO_GRB + NEO_KHZ800);

void test(const char *name, uint32_t color) {
  strip.fill(color);
  strip.show();
  delay(100);                                      // the meter needs a moment
  Serial.printf("%s: %.0f mA, %.2f V, %.0f mW\n", name, meter.getCurrent_mA(), meter.getBusVoltage_V(), meter.getPower_mW());
  delay(900);
}

void setup() {
  Serial.begin(115200);
  strip.begin();
  if (!meter.begin()) {
    Serial.println("No INA219 found. Check the wires.");
    while (true) delay(1000);
  }
}

void loop() {
  test("Off", strip.Color(0, 0, 0));
  test("Red", strip.Color(255, 0, 0));
  test("Yellow", strip.Color(255, 255, 0));
  test("White", strip.Color(255, 255, 255));
  test("Dim white", strip.Color(50, 50, 50));
}
