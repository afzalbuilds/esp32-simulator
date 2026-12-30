// Sensors where only the lengths of pulses count: DHT22, HC-SR04 and DS18B20
#include <DHT.h>
#include <OneWire.h>
DHT dht(15, DHT22);
OneWire line(12);
void setup() {
  Serial.begin(115200);
  pinMode(14, OUTPUT); pinMode(13, INPUT);
  dht.begin();
  while (!Serial) delay(1);
  Serial.println("ready");
}
void loop() {
  switch (Serial.read()) {
    case 'd': { float t = dht.readTemperature(false, true), h = dht.readHumidity(); Serial.printf("dht %.1f %.1f\n", t, h); break; }
    case 'u': { digitalWrite(14, LOW); delayMicroseconds(2); digitalWrite(14, HIGH); delayMicroseconds(10); digitalWrite(14, LOW); Serial.printf("echo %.1f\n", pulseIn(13, HIGH, 40000) / 58.31); break; }
    case 'o': {
      byte id[8] = {}, data[9]; line.reset_search(); bool found = line.search(id);
      line.reset(); line.skip(); line.write(0x44); delay(750);
      line.reset(); line.skip(); line.write(0xbe); for (byte& b : data) b = line.read();
      Serial.printf("one wire %d %02x %.2f\n", found && OneWire::crc8(id, 7) == id[7], id[0], (int16_t)(data[1] << 8 | data[0]) / 16.0); break;
    }
  }
}
