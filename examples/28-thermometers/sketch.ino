// The DS18B20 sends a finished number over one wire. An NTC is only a resistor, so the sketch has to calculate.
#include <DallasTemperature.h>
#include <OneWire.h>

OneWire wire(32);
DallasTemperature digital(&wire);
const int NTC = 34;

float ntcCelsius() {
  float share = analogReadMilliVolts(NTC) / 3300.0;   // the part of 3.3 V that is at the 10 kOhm resistor
  float ohms = 10000 * (1 / share - 1);
  return 1 / (log(ohms / 10000) / 3950 + 1 / 298.15) - 273.15;   // formula with the numbers of this NTC
}

void setup() {
  Serial.begin(115200);
  digital.begin();
  Serial.printf("Found %d digital sensor\n", digital.getDeviceCount());
}

void loop() {
  digital.requestTemperatures();
  float t = digital.getTempCByIndex(0);
  if (t == DEVICE_DISCONNECTED_C) Serial.print("No digital sensor");
  else Serial.printf("Digital %.1f C", t);
  Serial.printf(", NTC %.0f C\n", ntcCelsius());
  delay(1000);
}
