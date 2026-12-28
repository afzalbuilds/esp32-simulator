// A keypad without a library: the columns are always outputs, and one of them is LOW. It is scanned 200 times per second.
const int ROWS[4] = {13, 12, 14, 27}, COLUMNS[4] = {26, 25, 33, 32};
const char *KEYS = "123A456B789C*0#D";

void setup() {
  Serial.begin(115200);
  for (int pin : COLUMNS) { pinMode(pin, OUTPUT); digitalWrite(pin, HIGH); }
  for (int pin : ROWS) pinMode(pin, INPUT_PULLUP);
  delay(700);   // long enough to see a fast pin as a fast pin
  Serial.println("Ready");
}

void loop() {
  static char last = 0;
  char key = 0;
  for (int c = 0; c < 4; c++) {
    digitalWrite(COLUMNS[c], LOW);
    for (int r = 0; r < 4; r++) if (digitalRead(ROWS[r]) == LOW) key = KEYS[r * 4 + c];
    digitalWrite(COLUMNS[c], HIGH);
  }
  if (key != last) { if (key) Serial.printf("Key %c\n", key); last = key; }
  delay(5);
}
