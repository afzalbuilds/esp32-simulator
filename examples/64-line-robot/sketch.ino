// A robot that drives alone. Two sensors look at the floor, left and right
// of a black line: LOW = white floor, HIGH = black line.
// One sensor looks to the front: LOW = something is near.
const int LEFT = 32, RIGHT = 33, FRONT = 27;
const int ENA = 23, IN1 = 22, IN2 = 21, IN3 = 19, IN4 = 18, ENB = 5;

String last;

void drive(const char *what, int left, int right) {   // speeds from 0 to 255
  digitalWrite(IN1, left > 0);
  digitalWrite(IN2, LOW);
  digitalWrite(IN3, right > 0);
  digitalWrite(IN4, LOW);
  analogWrite(ENA, left);
  analogWrite(ENB, right);
  if (last != what) Serial.println(what);
  last = what;
}

void setup() {
  Serial.begin(115200);
  for (int pin : {LEFT, RIGHT, FRONT}) pinMode(pin, INPUT);
  for (int pin : {IN1, IN2, IN3, IN4, ENA, ENB}) pinMode(pin, OUTPUT);
}

void loop() {
  bool left = digitalRead(LEFT), right = digitalRead(RIGHT);
  bool blocked = digitalRead(FRONT) == LOW;

  if (blocked) drive("Stop: something is in front", 0, 0);
  else if (left && right) drive("Stop: black on both sides", 0, 0);
  else if (left) drive("Turn left", 60, 200);    // the line is on the left
  else if (right) drive("Turn right", 200, 60);
  else drive("Straight on", 200, 200);           // the line is in the middle
  delay(10);
}
