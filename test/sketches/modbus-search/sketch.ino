// Which address does the probe have?
#include <ModbusMaster.h>

const int RX_PIN = 16;    // to RO
const int TX_PIN = 17;    // to DI
const int DIR_PIN = 5;    // to DE and RE

ModbusMaster probe;

void talk()   { digitalWrite(DIR_PIN, HIGH); }
void listen() { digitalWrite(DIR_PIN, LOW); }

void setup() {
  Serial.begin(9600);
  pinMode(DIR_PIN, OUTPUT);
  listen();
  Serial2.begin(9600, SERIAL_8N1, RX_PIN, TX_PIN);
  probe.preTransmission(talk);
  probe.postTransmission(listen);
  delay(3000);

  for (int n = 1; n <= 20; n++) {
    probe.begin(n, Serial2);
    uint8_t result =
      probe.readHoldingRegisters(0, 2);
    Serial.printf("Address %d: ", n);
    if (result == probe.ku8MBSuccess) {
      Serial.println("here I am");
    } else {
      Serial.println("nobody");
    }
  }
  Serial.println("Done");
}

void loop() {}
