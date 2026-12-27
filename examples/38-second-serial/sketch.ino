// The ESP32 has three serial ports. Serial goes to the computer. Here Serial2 goes to another device.
// TX of one side belongs to RX of the other side.
void setup() {
  Serial.begin(115200);
  Serial2.begin(9600, SERIAL_8N1, 16, 17);   // RX2, TX2
  Serial.println("Write something");
  Serial2.println("Hello device!");
}

void loop() {
  if (Serial2.available()) {
    String text = Serial2.readStringUntil('\n');
    Serial.println("The device says: " + text);
  }
  if (Serial.available()) {
    String text = Serial.readStringUntil('\n');
    Serial2.println("The board says: " + text);
  }
}
