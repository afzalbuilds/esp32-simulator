// Temperature, humidity, air pressure and light. First the sketch looks which addresses answer on the I2C bus.
#include <Adafruit_BME280.h>
#include <Wire.h>

Adafruit_BME280 bme;
const int LIGHT = 0x23;   // address of the light sensor BH1750

void scan() {
  for (int address = 1; address < 127; address++) {
    Wire.beginTransmission(address);
    if (Wire.endTransmission() == 0) Serial.printf("Found a chip at 0x%02X\n", address);
  }
}

float readLux() {
  Wire.requestFrom(LIGHT, 2);
  if (Wire.available() < 2) return -1;
  int high = Wire.read(), low = Wire.read();
  return (high * 256 + low) / 1.2;
}

void setup() {
  Serial.begin(115200);
  Wire.begin();
  scan();
  if (!bme.begin(0x76)) Serial.println("No BME280 at 0x76. Some modules have the address 0x77.");
  Wire.beginTransmission(LIGHT);
  Wire.write(0x10);   // measure again and again, one value is 1.2 lux
  Wire.endTransmission();
  delay(200);
}

void loop() {
  Serial.printf("%.1f C, %.0f %%, %.0f hPa, %.0f lux\n", bme.readTemperature(), bme.readHumidity(), bme.readPressure() / 100, readLux());
  delay(1000);
}
