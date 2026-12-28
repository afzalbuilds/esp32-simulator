// One question to the probe, byte by byte, without a library.
const int RX_PIN = 16;    // to RO
const int TX_PIN = 17;    // to DI
const int DIR_PIN = 5;    // to DE and RE

// address 1, function 3, from register 0, 2 registers,
// and the checksum
const byte question[] = {
  0x01, 0x03, 0x00, 0x00, 0x00, 0x02, 0xC4, 0x0B
};

void setup() {
  Serial.begin(9600);
  pinMode(DIR_PIN, OUTPUT);
  digitalWrite(DIR_PIN, LOW);    // listen
  Serial2.begin(9600, SERIAL_8N1, RX_PIN, TX_PIN);
  delay(3000);
}

void loop() {
  digitalWrite(DIR_PIN, HIGH);   // talk
  Serial2.write(question, sizeof(question));
  Serial2.flush();               // wait
  digitalWrite(DIR_PIN, LOW);    // listen
  delay(200);

  Serial.print("Answer:");
  while (Serial2.available()) {
    Serial.printf(" %02X", Serial2.read());
  }
  Serial.println();
  delay(3000);
}
