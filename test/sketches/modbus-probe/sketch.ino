// The probe and the pump, one after the other.
#include <ModbusMaster.h>

const int RX_PIN = 16;    // to RO
const int TX_PIN = 17;    // to DI
const int DIR_PIN = 5;    // to DE and RE
const int RELAY_PIN = 18;
const int ADDRESS = 1;    // yours can be 17

ModbusMaster probe;

void talk()   { digitalWrite(DIR_PIN, HIGH); }
void listen() { digitalWrite(DIR_PIN, LOW); }

void setup() {
  pinMode(RELAY_PIN, OUTPUT);
  digitalWrite(RELAY_PIN, LOW);  // pump off

  Serial.begin(9600);
  pinMode(DIR_PIN, OUTPUT);
  listen();
  Serial2.begin(9600, SERIAL_8N1, RX_PIN, TX_PIN);
  probe.begin(ADDRESS, Serial2);
  probe.preTransmission(talk);
  probe.postTransmission(listen);
  delay(3000);              // time for the monitor

  Serial.println("Pump on");
  digitalWrite(RELAY_PIN, HIGH);
  delay(2000);              // two seconds of water
  digitalWrite(RELAY_PIN, LOW);
  Serial.println("Pump off");
}

void loop() {
  uint8_t result =
    probe.readHoldingRegisters(0, 2);
  if (result == probe.ku8MBSuccess) {
    // int16_t, because it can be below zero
    int16_t raw = probe.getResponseBuffer(0);
    float t = raw / 100.0;
    uint16_t wet = probe.getResponseBuffer(1);
    float m = wet / 100.0;
    Serial.printf("Water %.2f %%, ", m);
    Serial.printf("soil %.2f C\n", t);
  } else {
    Serial.print("No answer, code ");
    Serial.printf("%02X\n", result);
  }
  delay(2000);
}
