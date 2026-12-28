// A small weather display with the XIAO ESP32C6. The display and the sensor share the two I2C pins: D4 is SDA, D5 is SCL.
// The yellow light on the board says that the air is too wet. It is on at LOW.
#include <Adafruit_BME280.h>
#include <Adafruit_SSD1306.h>

const int TOO_WET = 65;   // percent

Adafruit_BME280 bme;
Adafruit_SSD1306 display(128, 64, &Wire);

void setup() {
  Serial.begin(115200);
  digitalWrite(LED_BUILTIN, HIGH);   // off
  pinMode(LED_BUILTIN, OUTPUT);
  if (!bme.begin(0x76) || !display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {
    Serial.println("Sensor or display not found. Check the wires.");
    while (true) delay(1000);
  }
  display.setTextColor(SSD1306_WHITE);
}

void loop() {
  float celsius = bme.readTemperature(), humidity = bme.readHumidity();
  bool wet = humidity > TOO_WET;
  digitalWrite(LED_BUILTIN, wet ? LOW : HIGH);

  display.clearDisplay();
  display.setTextSize(3);
  display.setCursor(0, 0);
  display.printf("%.1f C", celsius);
  display.setTextSize(2);
  display.setCursor(0, 40);
  display.printf("%.0f %%%s", humidity, wet ? " wet" : "");
  display.display();

  Serial.printf("%.1f C, %.0f %%%s\n", celsius, humidity, wet ? ", too wet" : "");
  delay(1000);
}
