// L293D and L9110S: every row of their tables. Type for example "101 01 10": EN1 IN1 IN2, A-IA A-IB, B-IA B-IB. x is an open pin.
const int pins[] = {25, 26, 27, 18, 19, 22, 23};
void setup() { Serial.begin(115200); Serial.println("ready"); }
void loop() {
  if (!Serial.available()) { delay(5); return; }
  String s = Serial.readStringUntil('\n'); s.replace(" ", "");
  for (int i = 0; i < 7; i++) { if (s[i] == 'x') pinMode(pins[i], INPUT); else { pinMode(pins[i], OUTPUT); digitalWrite(pins[i], s[i] == '1'); } }
  Serial.println("set " + s);
}
