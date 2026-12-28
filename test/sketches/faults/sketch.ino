// Faults on purpose, in both modes: a broken sensor, values that jump, a voltage that is too low.
#include <Wire.h>
#include "soc/soc.h"
#include "soc/rtc_cntl_reg.h"

const int LIGHT = 0x23;   // the light sensor BH1750
bool measure;

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Serial.printf("Reason %d.\n", esp_reset_reason());
  measure = esp_reset_reason() != ESP_RST_BROWNOUT;   // the sensor has lost its power, too: without this order it gives 0
}

void loop() {
  if (Serial.available()) {
    String word = Serial.readStringUntil('\n');
    if (word == "off") { WRITE_PERI_REG(RTC_CNTL_BROWN_OUT_REG, 0); Serial.println("No detector"); }
    if (word == "sleep") { Serial.println("Good night"); Serial.flush(); esp_sleep_enable_timer_wakeup(100000000ULL); esp_deep_sleep_start(); }
  }
  if (measure) { Wire.beginTransmission(LIGHT); Wire.write(0x10); Wire.endTransmission(); }
  int light = -1;
  if (Wire.requestFrom(LIGHT, 2) == 2) { light = Wire.read() << 8; light |= Wire.read(); }
  Serial.printf("light %d, slider %d, half %d\n", light, analogRead(34) / 1000, analogReadMilliVolts(35) / 100);
  delay(40);
}
