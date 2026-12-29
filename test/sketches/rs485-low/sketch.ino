// DE was never HIGH before the first question, so the RS485 module must not send it. The second question is right.
const int RX_PIN = 16, TX_PIN = 17, DIR_PIN = 5;
const byte question[] = { 0x01, 0x03, 0x00, 0x00, 0x00, 0x02, 0xC4, 0x0B };

void answer(const char *name) {
  delay(300);
  int count = 0;
  while (Serial2.available()) { Serial2.read(); count++; }
  Serial.printf("%s question: %d bytes\n", name, count);
}

void setup() {
  Serial.begin(115200);
  Serial2.begin(9600, SERIAL_8N1, RX_PIN, TX_PIN);
  digitalWrite(DIR_PIN, LOW);
  pinMode(DIR_PIN, OUTPUT);
  Serial2.write(question, sizeof(question));
  Serial2.flush();
  answer("First");
  digitalWrite(DIR_PIN, HIGH);
  Serial2.write(question, sizeof(question));
  Serial2.flush();
  digitalWrite(DIR_PIN, LOW);
  answer("Second");
}

void loop() {}
