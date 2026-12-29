// Special cases of the sensors for the air: other addresses, raw orders, the heaters, and a measurement that nobody has started.
#include <Adafruit_BME680.h>
#include <Adafruit_SHT31.h>
Adafruit_SHT31 one, two; Adafruit_BME680 bme;
int send(int to, std::initializer_list<int> list) { Wire.beginTransmission(to); for (int b : list) Wire.write(b); return Wire.endTransmission(); }
void show(const char *what, int from, int count) { int n = Wire.requestFrom(from, count); Serial.printf("%s %d:", what, n); while (Wire.available()) Serial.printf(" %02X", Wire.read()); Serial.println(); }
void setup() {
  Serial.begin(115200); Wire.begin();
  Serial.printf("sht %d %d\n", one.begin(0x44), two.begin(0x45));
  Serial.printf("one %.1f %.1f two %.1f %.1f\n", one.readTemperature(), one.readHumidity(), two.readTemperature(), two.readHumidity());
  one.heater(true); Serial.printf("heater %d", one.isHeaterEnabled()); one.heater(false); Serial.printf(" %d\n", one.isHeaterEnabled());
  show("nothing", 0x44, 6);                                  // no measurement: the chip refuses
  send(0x44, {0x24, 0x00}); delay(20); show("raw", 0x44, 6); show("again", 0x44, 6);
  send(0x44, {0x20, 0x32}); delay(20); send(0x44, {0xE0, 0x00}); show("often", 0x44, 6); send(0x44, {0x30, 0x93});
  send(0x38, {0xBE, 0x08, 0x00}); show("aht", 0x38, 1); send(0x38, {0xAC, 0x33, 0x00}); show("busy", 0x38, 1); delay(100); show("ready", 0x38, 7);
  bool wrong = bme.begin(0x77), right = bme.begin(0x76); Serial.printf("bme %d %d\n", wrong, right);   // SDO is at GND: 0x76
  bme.setGasHeater(0, 0); bme.performReading(); Serial.printf("no heater: gas %d, %.1f C\n", bme.gas_resistance, bme.temperature);
  bme.setGasHeater(320, 150); for (int i = 0; i < 2; i++) bme.performReading(); Serial.printf("heater: gas %d kOhm\n", (bme.gas_resistance + 500) / 1000);
  Serial.println("Ready");
}
void loop() { if (Serial.read() == 'g') { bme.performReading(); Serial.printf("gas %.0f kOhm\n", bme.gas_resistance / 1000.0); } }
