// Known libraries for parts: an OLED and an LCD on I2C, an LCD at pins, a TFT on SPI, a DS18B20. And a memory card, asked without a library
#include <Adafruit_SSD1306.h>
#include <Adafruit_ILI9341.h>
#include <LiquidCrystal_I2C.h>
#include <DallasTemperature.h>
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
Adafruit_ILI9341 tft(10, 9, 8);
LiquidCrystal_I2C lcd(0x27, 16, 2);
OneWire line(7);
DallasTemperature thermometers(&line);
const int CARD = 4;
uint8_t block[512];
uint8_t command(uint8_t number, uint32_t value, uint8_t check = 0xff) {
  SPI.transfer(0xff); SPI.transfer(0x40 | number); for (int i = 24; i >= 0; i -= 8) SPI.transfer(value >> i); SPI.transfer(check);
  for (int i = 0; i < 10; i++) { uint8_t r = SPI.transfer(0xff); if (!(r & 0x80)) return r; }
  return 0xff;
}
bool card() {
  SPI.beginTransaction(SPISettings(400000, MSBFIRST, SPI_MODE0));
  digitalWrite(CARD, HIGH); for (int i = 0; i < 10; i++) SPI.transfer(0xff);
  digitalWrite(CARD, LOW);
  if (command(0, 0, 0x95) != 1 || command(8, 0x1aa, 0x87) != 1) return false;
  for (int i = 0; i < 4; i++) SPI.transfer(0xff);
  for (int i = 0; i < 1000; i++) { command(55, 0); if (!command(41, 0x40000000)) return true; delay(1); }
  return false;
}
void setup() {
  Serial.begin(115200); pinMode(CARD, OUTPUT); digitalWrite(CARD, HIGH);
  while (!Serial) delay(1);
  Serial.println("ready");
}
void loop() {
  switch (Serial.read()) {
    case 'o': { bool there = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C); oled.clearDisplay(); oled.fillRect(0, 0, 128, 8, SSD1306_WHITE); oled.display(); Serial.print("oled "); Serial.println(there); break; }
    case 'l': lcd.init(); lcd.backlight(); lcd.print("Hi"); Serial.println("lcd"); break;
    case 't': { uint32_t from = millis(); tft.begin(); tft.fillScreen(ILI9341_RED); Serial.print("tft "); Serial.println(millis() - from); break; }
    case 'd': thermometers.begin(); thermometers.requestTemperatures(); Serial.print("sensors "); Serial.print(thermometers.getDeviceCount()); Serial.print(' '); Serial.println(thermometers.getTempCByIndex(0)); break;
    case 's': {   // the first block of a card ends with 55 AA
      SPI.begin(); bool there = card(); int answer = there ? command(17, 0) : 255; for (int i = 0; !answer && i < 1000 && SPI.transfer(0xff) != 0xfe; i++) {}
      memset(block, 0xff, 512); SPI.transfer(block, 512); digitalWrite(CARD, HIGH); SPI.endTransaction();
      Serial.print("card "); Serial.print(there); Serial.print(' '); Serial.print(block[510], HEX); Serial.print(' '); Serial.println(block[511], HEX); break;
    }
  }
}
