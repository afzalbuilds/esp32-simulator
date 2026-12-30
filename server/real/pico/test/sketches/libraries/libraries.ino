// Known libraries for parts: an OLED and an LCD on I2C, a TFT and a memory card on SPI, FastLED, a DS18B20 and a servo
#include <Adafruit_SSD1306.h>
#include <Adafruit_ILI9341.h>
#include <LiquidCrystal_I2C.h>
#include <DallasTemperature.h>
#include <FastLED.h>
#include <SD.h>
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
Adafruit_ILI9341 tft(17, 20, 21);
LiquidCrystal_I2C lcd(0x27, 16, 2);
OneWire line(12);
DallasTemperature thermometers(&line);
CRGB leds[8];
void setup() {
  Serial.begin(115200);
  while (!Serial) delay(1);
  Serial.println("ready");
}
void loop() {
  switch (Serial.read()) {
    case 'o': { bool there = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C); oled.clearDisplay(); oled.fillRect(0, 0, 128, 8, SSD1306_WHITE); oled.display(); Serial.printf("oled %d\n", there); break; }
    case 'l': lcd.init(); lcd.backlight(); lcd.print("Hi"); Serial.println("lcd"); break;
    case 't': { uint32_t from = millis(); tft.begin(); tft.fillScreen(ILI9341_RED); Serial.printf("tft %d\n", millis() - from < 5000); break; }
    case 'f': FastLED.addLeds<WS2812B, 16, GRB>(leds, 8); fill_solid(leds, 8, CRGB(1, 2, 3)); FastLED.show(); Serial.println("lights"); break;
    case 'd': thermometers.begin(); thermometers.requestTemperatures(); Serial.printf("sensors %d %.2f\n", thermometers.getDeviceCount(), thermometers.getTempCByIndex(0)); break;
    case 's': {
      if (!SD.begin(22)) { Serial.println("card 0."); break; }
      File f = SD.open("/pico.txt", FILE_WRITE); f.print("Hello card"); f.close();
      f = SD.open("/pico.txt"); String text = f.readString(); f.close(); Serial.printf("card %s.\n", text.c_str()); break;
    }
  }
}
