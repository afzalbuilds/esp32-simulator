// The PCA9685 drives up to 16 servos, and the board needs only two pins for it.
// The servos get their power from a supply of their own. The board alone is too weak for many servos.
#include <Adafruit_PWMServoDriver.h>

Adafruit_PWMServoDriver driver;        // SDA is 21, SCL is 22

void turn(int servo, int angle) {
  driver.writeMicroseconds(servo, map(angle, 0, 180, 544, 2400));   // the length of the pulse is the angle
}

void setup() {
  Serial.begin(115200);
  if (!driver.begin()) {
    Serial.println("No PCA9685 found. Check the wires.");
    while (true) delay(1000);
  }
  driver.setPWMFreq(50);               // servos want 50 pulses in a second
}

void loop() {
  for (int angle : { 0, 90, 180, 90 }) {
    for (int servo = 0; servo < 3; servo++) {
      turn(servo, angle);              // one after the other, like a wave
      delay(300);
    }
    Serial.printf("All at %d degrees\n", angle);
    delay(700);
  }
}
