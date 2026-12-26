// Motion starts an alarm. The button makes it silent.
const int MOTION = 27;
const int BUZZER = 5;
const int SILENCE = 15;

bool alarmOn = false;
bool lastMotion = false;

void setup() {
  Serial.begin(115200);
  pinMode(MOTION, INPUT);
  pinMode(BUZZER, OUTPUT);
  pinMode(SILENCE, INPUT_PULLUP);
  Serial.println("Waiting for motion");
}

void loop() {
  bool motion = digitalRead(MOTION);
  if (motion && !lastMotion) {
    alarmOn = true;
    Serial.println("Motion! Alarm is ON");
  }
  lastMotion = motion;

  if (alarmOn && digitalRead(SILENCE) == LOW) {
    alarmOn = false;
    Serial.println("Alarm is OFF");
  }
  // Beep without delay(): half a second on, half a second off
  digitalWrite(BUZZER, alarmOn && (millis() / 500) % 2 == 0);
}
