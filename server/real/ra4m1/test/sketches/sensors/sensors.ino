// Sensors where only the lengths of pulses count: DHT22, HC-SR04 and DS18B20
#include <DHT.h>
#include <OneWire.h>
DHT dht(2, DHT22);
OneWire line(7);
void setup() {
  Serial.begin(115200);
  pinMode(12, OUTPUT); pinMode(11, INPUT);
  dht.begin();
  while (!Serial) delay(1);
  Serial.println("ready");
}
void loop() {
  switch (Serial.read()) {
    case 'd': { float t = dht.readTemperature(false, true), h = dht.readHumidity(); Serial.print("dht "); Serial.print(t, 1); Serial.print(' '); Serial.println(h, 1); break; }
    case 'u': { digitalWrite(12, LOW); delayMicroseconds(2); digitalWrite(12, HIGH); delayMicroseconds(10); digitalWrite(12, LOW); float us = pulseIn(11, HIGH, 40000); Serial.print("echo "); Serial.println(us / 58.31, 1); break; }
    case 'o': {
      byte id[8] = {}, data[9]; line.reset_search(); bool found = line.search(id);
      line.reset(); line.skip(); line.write(0x44); delay(750);
      line.reset(); line.skip(); line.write(0xbe); for (byte& b : data) b = line.read();
      Serial.print("one wire "); Serial.print(found && OneWire::crc8(id, 7) == id[7]); Serial.print(' '); Serial.print(id[0], HEX); Serial.print(' '); Serial.println((int16_t)(data[1] << 8 | data[0]) / 16.0); break;
    }
  }
}
