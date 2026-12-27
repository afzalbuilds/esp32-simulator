// An MQ-2 sensor feels gas and smoke. The light sensor only says bright (LOW) or dark (HIGH): its limit is set on the module.
// The fan needs more current than a pin can give, so a transistor switches it. The diode takes the kick of the motor when it stops.
const int GAS = 34, LIGHT = 27, BUZZER = 19, FAN = 4;
const int LIMIT = 1500;
bool alarm_ = false, wasBright = false;

void setup() {
  Serial.begin(115200);
  pinMode(LIGHT, INPUT);
  pinMode(BUZZER, OUTPUT);
  pinMode(FAN, OUTPUT);
}

void loop() {
  int gas = analogRead(GAS);
  if (gas > LIMIT && !alarm_) {
    alarm_ = true;
    Serial.printf("ALARM! Gas %d\n", gas);
  } else if (gas < LIMIT - 200 && alarm_) {
    alarm_ = false;
    Serial.printf("The air is good again: %d\n", gas);
  }
  digitalWrite(BUZZER, alarm_);
  digitalWrite(FAN, alarm_);

  bool bright = digitalRead(LIGHT) == LOW;
  if (bright != wasBright) Serial.println(bright ? "The light is on" : "The light is off");
  wasBright = bright;
  delay(100);
}
