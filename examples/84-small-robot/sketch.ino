// A very small robot: XIAO ESP32C3 and the driver L9110S (HG7881). It needs only two pins for
// each motor. One pin gets the speed, the other one is LOW. For the other way, swap them.
const int LEFT_A = D0, LEFT_B = D1, RIGHT_A = D2, RIGHT_B = D3;

void motor(int a, int b, int speed) {   // -255 (fast back) to 255 (fast forward)
  analogWrite(a, speed > 0 ? speed : 0);
  analogWrite(b, speed < 0 ? -speed : 0);
}

void drive(const char *text, int left, int right) {
  Serial.println(text);
  motor(LEFT_A, LEFT_B, left);
  motor(RIGHT_A, RIGHT_B, right);
}

void setup() {
  Serial.begin(115200);
  drive("Type f, b, l, r or s", 0, 0);
}

void loop() {
  if (!Serial.available()) return;
  switch (Serial.read()) {
    case 'f': drive("Forward", 255, 255); break;
    case 'b': drive("Back", -200, -200); break;
    case 'l': drive("Left", 120, 255); break;
    case 'r': drive("Right", 255, 120); break;
    case 's': drive("Stop", 0, 0); break;
  }
}
