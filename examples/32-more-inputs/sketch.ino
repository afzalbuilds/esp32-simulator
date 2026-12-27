// The chip 74HC165 takes a picture of eight inputs, and then sends them one after the other.
// Inputs that nobody needs (D4 to D7) are connected with GND. Without a wire they would give any value.
const int LOAD = 4, CLOCK = 5, DATA = 18;   // PL, CP and Q7 of the chip

byte readInputs() {
  digitalWrite(LOAD, LOW);    // take the picture
  digitalWrite(LOAD, HIGH);
  byte value = 0;
  for (int i = 0; i < 8; i++) {                     // input 7 comes first
    value = value << 1 | digitalRead(DATA);
    digitalWrite(CLOCK, HIGH);                      // the next one
    digitalWrite(CLOCK, LOW);
  }
  return value;
}

void setup() {
  Serial.begin(115200);
  pinMode(LOAD, OUTPUT);
  pinMode(CLOCK, OUTPUT);
  pinMode(DATA, INPUT);
  digitalWrite(LOAD, HIGH);
  Serial.println("Move the switches");
}

void loop() {
  static byte before = 0;
  byte now = readInputs();
  for (int i = 0; i < 8; i++) {
    if (bitRead(now, i) != bitRead(before, i)) Serial.printf("Input %d is %s\n", i, bitRead(now, i) ? "on" : "off");
  }
  before = now;
  delay(20);
}
