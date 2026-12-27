// A lamp that goes on when it gets dark. A transistor switches it, so the lamp may need more current than a pin can give.
const int LIGHT = 34, SWITCH = 27, LAMP = 4;
const int DARK = 1200, BRIGHT = 1800;   // two limits: between them nothing changes, so the lamp does not flicker
bool on = false;

void setup() {
  Serial.begin(115200);
  pinMode(SWITCH, INPUT);
  pinMode(LAMP, OUTPUT);
}

void loop() {
  int light = analogRead(LIGHT);
  bool always = digitalRead(SWITCH) == HIGH;
  bool before = on;

  if (always || light < DARK) on = true;
  else if (light > BRIGHT) on = false;

  digitalWrite(LAMP, on);
  if (on != before) Serial.printf("Lamp %s, light %d\n", on ? "on" : "off", light);
  delay(50);
}
