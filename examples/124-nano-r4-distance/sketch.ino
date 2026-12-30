// Measures the distance with ultrasound, as a car does when it parks. Closer means faster beeps.
// The sensor works with 5 V, and HIGH of this board is 5 V, too. So ECHO goes straight to the pin.
// The buzzer has a resistor of 560 Ohm: a pin of this board can give only 8 mA.

const int TRIG = 4;                  // D4
const int ECHO = 5;                  // D5
const int BUZZER = 6;                // D6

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
  delay(1000);                       // the computer needs a moment to find the USB port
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
  if (cm < 150) {
    int pause = 60 + cm * 5;         // the pause between two beeps, in milliseconds
    Serial.print(cm, 0);             // Serial.printf() does not exist here. Print one piece after the other
    Serial.print(" cm, beep every ");
    Serial.print(pause);
    Serial.println(" ms");
    tone(BUZZER, 1000, 60);
    delay(pause);
  } else {
    Serial.print(cm, 0);
    Serial.println(" cm, no beep");
    delay(500);
  }
}
