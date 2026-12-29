// The PCA9685 in its other ways: brightness, always on, asleep, the address for all, two of them.
#include <Adafruit_PWMServoDriver.h>
#include <Wire.h>

Adafruit_PWMServoDriver one(0x40), two(0x41);
int find(int address) { Wire.beginTransmission(address); return Wire.endTransmission(); }
int volts() { delay(100); return analogReadMilliVolts(34); }

void setup() {
  Serial.begin(115200);
  Wire.begin();
  Serial.printf("40 %d 41 %d 42 %d\n", find(0x40), find(0x41), find(0x42));
  Serial.printf("begin %d %d\n", one.begin(), two.begin());
  one.setPWMFreq(50);
  two.setPWMFreq(1000);
  Serial.printf("steps %d %d\n", one.readPrescale(), two.readPrescale());
  one.writeMicroseconds(15, 1472);
  two.setPin(1, 4095);
  two.setPin(0, 1024);
  Serial.printf("a quarter %s\n", abs(volts() - 830) < 120 ? "yes" : "no");
  two.setPin(0, 4095);
  Serial.printf("always on %s\n", volts() > 2900 ? "yes" : "no");
  two.setPin(0, 1024, true);
  Serial.printf("three quarters %s\n", abs(volts() - 2480) < 220 ? "yes" : "no");
  two.sleep();
  Serial.printf("asleep %s\n", volts() < 200 ? "yes" : "no");
  two.wakeup();
  Serial.printf("awake %s\n", abs(volts() - 2480) < 220 ? "yes" : "no");
  Serial.println("done");
}
void loop() {}
