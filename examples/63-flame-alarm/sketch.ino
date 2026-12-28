// A flame sensor sees infrared light. Its board gives two answers:
// DO is LOW when there is more light than the limit. The blue screw sets it.
// AO is a number, and it falls with more light.
// The sun and some lamps make infrared light, too. So the alarm starts only
// when the sensor sees fire for half a second.
const int FIRE = 27, LIGHT = 34, BUZZER = 19;

int seen = 0;          // how many times in a row
bool alarmOn = false;

void setup() {
  Serial.begin(115200);
  pinMode(FIRE, INPUT);
  pinMode(BUZZER, OUTPUT);
  Serial.println("Watching for fire");
}

void loop() {
  bool fire = digitalRead(FIRE) == LOW;
  seen = fire ? seen + 1 : 0;

  if (seen == 5) {
    alarmOn = true;
    Serial.printf("FIRE! AO is %d\n", analogRead(LIGHT));
  } else if (!fire && alarmOn) {
    alarmOn = false;
    Serial.printf("The fire is out. AO is %d\n", analogRead(LIGHT));
  }
  digitalWrite(BUZZER, alarmOn);
  delay(100);
}
