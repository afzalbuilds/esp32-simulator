// The laser sensor: long distances, measuring all the time, and GPIO1 that says "too near".
#include <Adafruit_VL53L0X.h>
Adafruit_VL53L0X laser; volatile int falls = 0;
void IRAM_ATTR fell() { falls = falls + 1; }
void once(const char *name) { VL53L0X_RangingMeasurementData_t r; laser.rangingTest(&r); Serial.printf("%s %d %d\n", name, r.RangeStatus, r.RangeMilliMeter); }
void setup() {
  Serial.begin(115200); pinMode(19, INPUT_PULLUP); attachInterrupt(19, fell, FALLING); pinMode(18, OUTPUT); digitalWrite(18, HIGH); delay(10);
  Serial.printf("begin %d\n", laser.begin()); once("usual");
  Serial.printf("long %d\n", laser.configSensor(Adafruit_VL53L0X::VL53L0X_SENSE_LONG_RANGE)); once("far");
  Serial.printf("new address %d\n", laser.setAddress(0x42)); Wire.beginTransmission(0x29); Serial.printf("old %d", Wire.endTransmission()); Wire.beginTransmission(0x42); Serial.printf(" new %d\n", Wire.endTransmission());
  digitalWrite(18, LOW); delay(10); Wire.beginTransmission(0x42); Serial.printf("asleep %d\n", Wire.endTransmission()); digitalWrite(18, HIGH); delay(10);
  Serial.printf("again %d\n", laser.begin());                          // it forgot the address 0x42
  laser.startRangeContinuous(100); int count = 0; uint32_t start = millis(); while (millis() - start < 1050) if (laser.isRangeComplete()) { laser.readRangeResult(); count++; }
  Serial.printf("ten in a second: %s\n", count >= 7 && count <= 11 ? "yes" : String(count).c_str()); laser.stopRangeContinuous();
  laser.setGpioConfig(VL53L0X_DEVICEMODE_CONTINUOUS_RANGING, VL53L0X_GPIOFUNCTIONALITY_THRESHOLD_CROSSED_LOW, VL53L0X_INTERRUPTPOLARITY_LOW);
  laser.setInterruptThresholds(200 * 65536, 300 * 65536); laser.setDeviceMode(VL53L0X_DEVICEMODE_CONTINUOUS_RANGING); laser.clearInterruptMask(); laser.startMeasurement(); falls = 0;
  Serial.println("Watching");
}
void loop() { if (falls) { VL53L0X_RangingMeasurementData_t r; laser.getRangingMeasurement(&r); Serial.printf("Too near: %d\n", r.RangeMilliMeter); delay(300); falls = 0; laser.clearInterruptMask(); } delay(5); }
