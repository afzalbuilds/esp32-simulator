// An RGB light is three lights in one: red, green and blue.
const int RED = 27, GREEN = 26, BLUE = 25;

void setup() {
  Serial.begin(115200);
  pinMode(RED, OUTPUT);
  pinMode(GREEN, OUTPUT);
  pinMode(BLUE, OUTPUT);
}

void loop() {
  show("red", 255, 0, 0);
  show("green", 0, 255, 0);
  show("blue", 0, 0, 255);
  show("orange", 255, 60, 0);
}

void show(const char *name, int r, int g, int b) {
  analogWrite(RED, r);
  analogWrite(GREEN, g);
  analogWrite(BLUE, b);
  Serial.println(name);
  delay(1000);
}
