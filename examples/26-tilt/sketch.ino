// Reads the motion sensor MPU-6050 without a library, only with the numbers from its data sheet.
#include <Wire.h>

const int SENSOR = 0x68, LED = 4;

void writeRegister(byte number, byte value) {
  Wire.beginTransmission(SENSOR);
  Wire.write(number);
  Wire.write(value);
  Wire.endTransmission();
}

int16_t readTwoBytes() {
  int high = Wire.read();
  return high << 8 | Wire.read();
}

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
  Wire.begin();
  writeRegister(0x6B, 0);   // the sensor sleeps after the start: wake it up
}

void loop() {
  Wire.beginTransmission(SENSOR);
  Wire.write(0x3B);              // the first of six bytes with the acceleration
  Wire.endTransmission(false);
  Wire.requestFrom(SENSOR, 6);
  float x = readTwoBytes() / 16384.0;   // 1.0 is the pull of the earth
  float y = readTwoBytes() / 16384.0;
  float z = readTwoBytes() / 16384.0;

  float pitch = atan2(-x, sqrt(y * y + z * z)) * RAD_TO_DEG;
  float roll = atan2(y, z) * RAD_TO_DEG;
  Serial.printf("Pitch %.0f, roll %.0f\n", pitch, roll);
  digitalWrite(LED, abs(pitch) > 30 || abs(roll) > 30);   // too much
  delay(200);
}
