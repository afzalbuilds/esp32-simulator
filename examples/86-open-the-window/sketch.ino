// When does an open window make a cellar dry? Percent does not tell it: warm air holds more water
// than cold air. So the sketch calculates how many grams of water are in one cubic meter of air.
#include <Adafruit_AHTX0.h>
#include <Adafruit_SHT31.h>

const int LED = 26;
Adafruit_AHTX0 inside;                 // the AHT20 always has the address 0x38
Adafruit_SHT31 outside;                // the SHT31 has 0x44, or 0x45 with AD at 3V3

float grams(float celsius, float percent) {
  return 13.25 * percent * exp(17.67 * celsius / (celsius + 243.5)) / (273.15 + celsius);
}

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  if (!inside.begin()) Serial.println("The sensor inside (AHT20) does not answer.");
  if (!outside.begin(0x44)) Serial.println("The sensor outside (SHT31) does not answer.");
}

void loop() {
  sensors_event_t humidity, temperature;
  float t = outside.readTemperature(), h = outside.readHumidity();   // nan without an answer
  if (inside.getEvent(&humidity, &temperature) && !isnan(t) && !isnan(h)) {
    float in = grams(temperature.temperature, humidity.relative_humidity), out = grams(t, h);
    bool open = out < in - 1;          // at least 1 gram less, or it is not worth it
    digitalWrite(LED, open);
    Serial.printf("Inside %.1f C and %.0f %% = %.1f g. Outside %.1f C and %.0f %% = %.1f g. %s\n",
                  temperature.temperature, humidity.relative_humidity, in, t, h, out,
                  open ? "Open the window." : "Keep it closed.");
  }
  delay(1000);
}
