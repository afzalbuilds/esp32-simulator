// Two motors and the driver L298N. IN1 to IN4 say the direction, ENA and ENB the speed.
const int ENA = 23, IN1 = 22, IN2 = 21, IN3 = 19, IN4 = 18, ENB = 5;

void drive(int left, int right) {   // -255 (fast back) to 255 (fast forward)
  digitalWrite(IN1, left > 0);
  digitalWrite(IN2, left < 0);
  digitalWrite(IN3, right > 0);
  digitalWrite(IN4, right < 0);
  analogWrite(ENA, abs(left));
  analogWrite(ENB, abs(right));
}

void setup() {
  Serial.begin(115200);
  for (int pin : {IN1, IN2, IN3, IN4, ENA, ENB}) pinMode(pin, OUTPUT);
  Serial.println("Type f, b, l, r or s");
}

void loop() {
  if (!Serial.available()) return;
  switch (Serial.read()) {
    case 'f': drive(255, 255); Serial.println("Forward"); break;
    case 'b': drive(-180, -180); Serial.println("Back"); break;
    case 'l': drive(80, 200); Serial.println("Left"); break;
    case 'r': drive(200, 80); Serial.println("Right"); break;
    case 's': drive(0, 0); Serial.println("Stop"); break;
  }
}
