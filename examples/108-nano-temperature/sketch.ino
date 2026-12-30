// The Arduino Nano: the chip of the Uno R3 on a small board. The sketch is the same, too.
#include <DHT.h>

const int SENSOR = 4;
const float TOO_WARM = 28.0;

DHT dht(SENSOR, DHT22);

void setup() {
  Serial.begin(9600);
  pinMode(LED_BUILTIN, OUTPUT);
  dht.begin();
}

void loop() {
  delay(2000);                         // this sensor is slow: it measures every two seconds
  float humidity = dht.readHumidity();
  float celsius = dht.readTemperature();
  if (isnan(humidity) || isnan(celsius)) {
    Serial.println(F("Sensor does not answer"));
    return;
  }
  digitalWrite(LED_BUILTIN, celsius > TOO_WARM);
  Serial.print(celsius, 1);            // Serial.printf() does not exist here. Print one piece after the other
  Serial.print(F(" C, "));
  Serial.print(humidity, 0);
  Serial.println(celsius > TOO_WARM ? F(" % TOO WARM") : F(" % ok"));
}
