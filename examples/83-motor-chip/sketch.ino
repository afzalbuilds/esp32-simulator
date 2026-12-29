// One motor and the chip L293D. The knob says where and how fast: in the middle the motor
// stands still, to the left it turns back, to the right forward.
const int KNOB = 34, SPEED = 25, FORWARD = 26, BACK = 27;

void setup() {
  Serial.begin(115200);
  for (int pin : {SPEED, FORWARD, BACK}) pinMode(pin, OUTPUT);
}

void loop() {
  int wish = map(analogRead(KNOB), 0, 4095, -255, 255);
  if (abs(wish) < 40) wish = 0;   // a small place in the middle for "stop"

  digitalWrite(FORWARD, wish > 0);   // both LOW: both ends of the motor at the same voltage
  digitalWrite(BACK, wish < 0);
  analogWrite(SPEED, abs(wish));

  static int told = 999;
  if (abs(wish - told) > 25 || (wish == 0 && told != 0)) {
    told = wish;
    Serial.println(wish == 0 ? "Stop" : wish > 0 ? "Forward" : "Back");
  }
  delay(20);
}
