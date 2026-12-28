// I2C and SPI with nothing connected.
#include "probe.h"
#include <SPI.h>
#include <Wire.h>
void setup() {
  begin(); num("i2c.begin", Wire.begin()); num("i2c.clock", Wire.getClock()); uint32_t t = micros(); int found = 0, two = 0; for (int a = 1; a < 127; a++) { Wire.beginTransmission(a); int e = Wire.endTransmission(); if (!e) found++; if (e == 2) two++; } num("i2c.scan.us", micros() - t); num("i2c.found", found); num("i2c.error.2", two);
  num("i2c.request", Wire.requestFrom(0x3C, 6)); num("i2c.available", Wire.available()); num("i2c.read", Wire.read()); Wire.beginTransmission(0x3C); num("i2c.write", Wire.write(1)); num("i2c.end.false", Wire.endTransmission(false)); num("i2c.request.after", Wire.requestFrom(0x3C, 1)); Wire.beginTransmission(0x3C); size_t n = 0; for (int i = 0; i < 300; i++) n += Wire.write(i); num("i2c.buffer", n); num("i2c.buffer.end", Wire.endTransmission());
  num("i2c.set", Wire.setClock(400000)); num("i2c.clock.400", Wire.getClock()); num("i2c.set.fast", Wire.setClock(2000000)); num("i2c.begin.again", Wire.begin()); num("i2c.end", Wire.end()); num("i2c.pins", Wire.begin(PIN_A, PIN_B)); num("i2c.wire1", Wire1.begin(32, 33)); Wire.end(); Wire1.end();
  pinMode(PIN_B, INPUT_PULLUP); SPI.begin(PIN_A, PIN_B, PIN_C, PIN_D); SPI.beginTransaction(SPISettings(1000000, MSBFIRST, SPI_MODE0)); gpio_pullup_en((gpio_num_t)PIN_B); delay(1); num("spi.up", SPI.transfer(0xA5)); gpio_pullup_dis((gpio_num_t)PIN_B); gpio_pulldown_en((gpio_num_t)PIN_B); delay(1); num("spi.down", SPI.transfer(0xA5)); num("spi.16", SPI.transfer16(0x1234)); uint8_t b[100] = {1}; t = micros(); SPI.transfer(b, 100); num("spi.100.us", micros() - t); num("spi.100.data", b[0]); SPI.endTransaction(); SPI.setFrequency(27000000); t = micros(); for (int i = 0; i < 100; i++) SPI.transfer(0); num("spi.byte.us", (micros() - t) / 100.0, 1); SPI.end();
  // The software 3.3.7 for the ESP32 has a mistake: a transmission on a bus that is closed keeps its lock, and the next begin() waits forever.
  Wire.begin(); Wire.end(); Wire.beginTransmission(0x3C); num("i2c.after.end", Wire.endTransmission()); static volatile bool back = false; xTaskCreate([](void *) { Wire.begin(); back = true; vTaskDelete(NULL); }, "begin", 4000, NULL, 1, NULL); delay(1500); say("i2c.begin.after.that", "%s", back ? "works" : "hangs"); finish();
}
void loop() { delay(1000); }
