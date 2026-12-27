// Measures the distance with ultrasound, as a car does when it parks.
// ECHO gives 5 V. The two resistors make 3.4 V of it, because a pin of the ESP32 must not get 5 V.
const int TRIG = 5, ECHO = 18, BUZZER = 19;

float distance() {
  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  long time = pulseIn(ECHO, HIGH, 30000);   // microseconds, or 0 without an echo
  return time * 0.0343 / 2;                 // sound: 343 meters per second, there and back
}

void setup() {
  Serial.begin(115200);
  pinMode(TRIG, OUTPUT);
  pinMode(ECHO, INPUT);
}

void loop() {
  float cm = distance();
  if (cm == 0) {
    Serial.println("Nothing there");
    delay(500);
    return;
  }
  Serial.printf("%.0f cm\n", cm);
  if (cm < 150) {
    tone(BUZZER, 1000, 60);
    delay(60 + cm * 5);
  } else {
    delay(500);
  }
}
