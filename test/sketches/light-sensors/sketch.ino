// The pulse sensor and the gesture sensor in their other ways: oxygen, temperature, the pins for interrupts, colors.
#include <Adafruit_APDS9960.h>
#include <Wire.h>
#include "MAX30105.h"
#include "spo2_algorithm.h"

MAX30105 pulse;
Adafruit_APDS9960 eye;
uint32_t red[100], infrared[100];
volatile int near = 0, fresh = 0;
void IRAM_ATTR isNear() { near = near + 1; }
void IRAM_ATTR isFresh() { fresh = fresh + 1; }

void setup() {
  Serial.begin(115200);
  Wire.begin();
  pinMode(26, INPUT_PULLUP);
  pinMode(25, INPUT_PULLUP);
  Serial.printf("begin %d %d\n", pulse.begin(Wire, I2C_SPEED_FAST), eye.begin());
  eye.enableColor(true);
  while (!eye.colorDataReady()) delay(5);
  uint16_t r, g, b, c;
  eye.getColorData(&r, &g, &b, &c);
  Serial.printf("color %s\n", r > 2 * g && r > 2 * b && c > r ? "red" : "other");
  eye.enableProximity(true);
  eye.setProximityInterruptThreshold(0, 175);
  eye.enableProximityInterrupt();
  attachInterrupt(26, isNear, FALLING);

  pulse.setup(60, 4, 2, 100, 411, 4096);
  Serial.printf("temperature %.1f\n", pulse.readTemperature());
  pulse.enableDATARDY();
  attachInterrupt(25, isFresh, FALLING);
  delay(300);
  pulse.getINT1();
  delay(300);
  Serial.printf("signs %s\n", fresh > 0 ? "yes" : "no");
  pulse.disableDATARDY();
  pulse.clearFIFO();
}

void loop() {
  for (int i = -1; i < 100; i++) {                  // the first one is an old value of the library
    while (!pulse.available()) pulse.check();
    if (i >= 0) { red[i] = pulse.getFIFORed(); infrared[i] = pulse.getFIFOIR(); }
    pulse.nextSample();
  }
  int32_t oxygen, rate;
  int8_t oxygenGood, rateGood;
  maxim_heart_rate_and_oxygen_saturation(infrared, 100, red, &oxygen, &oxygenGood, &rate, &rateGood);
  Serial.printf("oxygen %ld %d\n", (long)oxygen, oxygenGood);
  if (near) { Serial.printf("near %d\n", eye.readProximity()); near = 0; eye.clearInterrupt(); }
}
