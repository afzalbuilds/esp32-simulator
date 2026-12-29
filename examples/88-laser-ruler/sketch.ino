// The VL53L0X sends invisible laser light and measures how long it needs to come back.
// It is more exact than sound, and very small. It sees about 1.2 meters far.
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include <Adafruit_VL53L0X.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);
Adafruit_VL53L0X laser;          // both are on one bus: SDA is 21, SCL is 22

void show(const char *big, const char *small) {
  display.clearDisplay();
  display.setTextSize(3);
  display.setCursor(0, 8);
  display.print(big);
  display.setTextSize(1);
  display.setCursor(0, 48);
  display.print(small);
  display.display();
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) Serial.println("No memory for the display.");
  display.setTextColor(SSD1306_WHITE);
  if (!laser.begin()) {          // for 2 meters: begin(0x29, false, &Wire, laser.VL53L0X_SENSE_LONG_RANGE)
    Serial.println("No VL53L0X found. Check the wires.");
    show("???", "No sensor");
    while (true) delay(1000);
  }
}

void loop() {
  VL53L0X_RangingMeasurementData_t result;
  laser.rangingTest(&result);
  if (result.RangeStatus == 4) {   // no light came back
    Serial.println("Nothing there");
    show("---", "Nothing there");
  } else {
    char text[12];
    snprintf(text, sizeof(text), "%.1f", result.RangeMilliMeter / 10.0);
    Serial.printf("%s cm\n", text);
    show(text, "centimeters");
  }
  delay(100);
}
