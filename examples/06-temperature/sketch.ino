// Reads the DHT22 sensor.
// Needs the library "DHT sensor library" from Adafruit.
#include <DHT.h>

const int LED = 2;
const float LIMIT = 26.0;
DHT dht(4, DHT22);            // sensor on GPIO 4

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  dht.begin();
}

void loop() {
  delay(2000);                // the sensor is slow
  float t = dht.readTemperature();
  float h = dht.readHumidity();

  if (isnan(t) || isnan(h)) {
    Serial.println("Sensor does not answer. Check the wires.");
    return;
  }
  digitalWrite(LED, t > LIMIT);
  const char *state = t > LIMIT ? "TOO WARM" : "ok";
  Serial.printf("%.1f C, %.0f %% %s\n", t, h, state);
}
