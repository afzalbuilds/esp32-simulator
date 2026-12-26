/*
  Temperature, humidity and a light in Arduino Cloud.
  Put your own device ID and secret key in the file
  secrets/arduino_secrets.h. Never write them in a sketch.
*/
#include "thingProperties.h"
#include <DHT.h>

const int LED = 2;
DHT dht(4, DHT22);
unsigned long lastReading = 0;

void setup() {
  Serial.begin(115200);
  delay(1500);
  pinMode(LED, OUTPUT);
  dht.begin();

  initProperties();
  ArduinoCloud.begin(ArduinoIoTPreferredConnection);
  setDebugMessageLevel(2);
  ArduinoCloud.printDebugInfo();
}

void loop() {
  ArduinoCloud.update();

  if (millis() - lastReading > 3000) {
    lastReading = millis();
    float t = dht.readTemperature();
    float h = dht.readHumidity();
    if (isnan(t) || isnan(h)) return;
    temperature = t;
    humidity = h;
    Serial.printf("%.1f C, %.0f %%\n", t, h);
  }
}

// Runs when the switch in the dashboard changes
void onLightChange() {
  digitalWrite(LED, light);
  Serial.println(light ? "Light ON" : "Light OFF");
}
