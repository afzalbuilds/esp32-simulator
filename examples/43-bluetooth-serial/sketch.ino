// Bluetooth Serial works like a cable between phone and board, only without the cable.
#include <BluetoothSerial.h>

const int LAMP = 4;
BluetoothSerial phone;

void setup() {
  Serial.begin(115200);
  pinMode(LAMP, OUTPUT);
  phone.begin("ESP32-Lamp");   // the phone shows this name
  Serial.println("Connect a phone with ESP32-Lamp");
}

void loop() {
  if (phone.available()) {
    String word = phone.readStringUntil('\n');
    word.trim();
    Serial.println("The phone says: " + word);
    if (word == "on" || word == "off") {
      digitalWrite(LAMP, word == "on");
      phone.println("The lamp is " + word);
    } else {
      phone.println("I know only: on, off");
    }
  }
  delay(10);
}
