// The third serial port of the ESP32-C6 belongs to its small second processor. It works only at GPIO 4 (RX) and GPIO 5 (TX).
void setup() {
  Serial.begin(115200);
  delay(100);
  Serial2.begin(9600, SERIAL_8N1, 16, 17);
  Serial.printf("Wrong pins: %d\n", (bool)Serial2);
  Serial2.begin(9600, SERIAL_8N1, 4, 5);
  Serial.printf("Right pins: %d\n", (bool)Serial2);
  Serial2.println("Hello device!");
}

void loop() {
  if (Serial2.available()) Serial.println("The device says: " + Serial2.readStringUntil('\n'));
  if (Serial.available()) Serial2.println("The board says: " + Serial.readStringUntil('\n'));
}
