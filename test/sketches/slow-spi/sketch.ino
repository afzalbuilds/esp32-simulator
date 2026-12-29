// A sketch reads a chip bit by bit, and changes another pin in the middle of each byte. The bits must stay right.
const int CLOCK = 18, SELECT = 5, DATA = 19, OTHER = 26;
uint16_t get(bool other) {
  uint16_t v = 0;
  digitalWrite(SELECT, LOW);
  for (int i = 0; i < 16; i++) {
    digitalWrite(CLOCK, LOW);
    if (other) digitalWrite(OTHER, i & 1);
    v = v << 1 | digitalRead(DATA);
    digitalWrite(CLOCK, HIGH);
  }
  digitalWrite(SELECT, HIGH);
  return v;
}
void setup() {
  Serial.begin(115200);
  pinMode(SELECT, OUTPUT); digitalWrite(SELECT, HIGH); pinMode(CLOCK, OUTPUT); pinMode(OTHER, OUTPUT); pinMode(DATA, INPUT);
  delay(400);
  Serial.printf("alone %04X\n", get(false)); delay(300);
  Serial.printf("with another pin %04X\n", get(true)); delay(300);
  pinMode(DATA, INPUT_PULLUP);
  Serial.printf("with a pull-up %04X\n", get(true));
  Serial.printf("at rest %d\n", digitalRead(DATA));
}
void loop() { delay(10); }
