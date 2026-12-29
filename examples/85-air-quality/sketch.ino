// The BME680 measures the gas of paint, cleaning spray or many people in a room.
// Fresh air gives a high number of ohms. Bad air makes it smaller. It cannot say which gas it is.
#include <Adafruit_BME680.h>

const int GREEN = 26, RED = 27;
Adafruit_BME680 bme;      // SDA is 21, SCL is 22
float best = 0;           // the highest number so far: this is our fresh air

void setup() {
  Serial.begin(115200);
  pinMode(GREEN, OUTPUT);
  pinMode(RED, OUTPUT);
  if (!bme.begin()) {     // address 0x77. With SDO at GND it is bme.begin(0x76)
    Serial.println("No BME680 found. Check the wires.");
    while (true) delay(1000);
  }
  bme.setGasHeater(320, 150);   // a very small heater: 320 degrees for 150 ms
}

void loop() {
  if (!bme.performReading()) {
    Serial.println("The measurement failed.");
    delay(1000);
    return;
  }
  float ohms = bme.gas_resistance;
  best = max(best, ohms);
  int percent = best > 0 ? 100 * ohms / best : 0;
  bool good = percent >= 50;
  digitalWrite(GREEN, good);
  digitalWrite(RED, !good);
  Serial.printf("%.1f C, %.0f %%, %.0f hPa, gas %.0f kOhm: %d %% of fresh air%s\n",
                bme.temperature, bme.humidity, bme.pressure / 100.0, ohms / 1000, percent,
                good ? "" : ". Open the window!");
  delay(500);
}
