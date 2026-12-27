// An OLED display on the I2C bus shows the position of a slider.
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

const int SLIDER = 34;
Adafruit_SSD1306 display(128, 64, &Wire, -1);   // -1: this display has no reset pin

void setup() {
  Serial.begin(115200);
  Wire.begin();   // SDA is GPIO 21, SCL is GPIO 22
  Wire.beginTransmission(0x3C);
  if (Wire.endTransmission() != 0) {
    Serial.println("No display at the address 0x3C. Check the wires.");
  }
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.setTextColor(SSD1306_WHITE);
  Serial.println("Display ready");
}

void loop() {
  int percent = map(analogRead(SLIDER), 0, 4095, 0, 100);

  display.clearDisplay();
  display.setTextSize(1);
  display.setCursor(0, 0);
  display.print("Slider");
  display.setTextSize(3);
  display.setCursor(0, 18);
  display.printf("%d %%", percent);
  display.drawRect(0, 52, 128, 12, SSD1306_WHITE);
  display.fillRect(2, 54, percent * 124 / 100, 8, SSD1306_WHITE);
  display.display();   // only now the picture goes to the display
  delay(50);
}
