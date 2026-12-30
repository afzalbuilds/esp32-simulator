// The library Servo comes with the Arduino IDE. For the ESP32 it is another one: ESP32Servo.
#include <Servo.h>

Servo arm;

void setup() {
  Serial.begin(9600);
  Serial.setTimeout(50);
  arm.attach(9);
  arm.write(90);
  Serial.println(F("Write an angle from 0 to 180"));
}

void loop() {
  if (Serial.available()) {
    int angle = Serial.parseInt();
    angle = constrain(angle, 0, 180);           // not constrain(Serial.parseInt(), 0, 180): on the Uno, that reads up to three numbers
    while (Serial.available()) Serial.read();   // the end of the line
    arm.write(angle);
    Serial.print(F("Angle "));
    Serial.println(angle);
  }
}
