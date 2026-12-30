// Measures the distance with ultrasound, as a car does when it parks. Closer means faster beeps.
// The sensor needs 5 V, from the pin VBUS (the USB cable). So ECHO gives 5 V.
// A pin of the Pico takes only 3.3 V. Two resistors of 1 kOhm make 2.5 V of the 5 V:
// ECHO, then the first resistor, then GP16, then the second resistor, then GND.
// The buzzer has a resistor of 220 Ohm, too: a pin of the Pico can carry only 12 mA.

const int TRIG = 17, ECHO = 16, BUZZER = 15;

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
    int wait = 60 + cm * 5;                 // the pause between two beeps, in milliseconds
    Serial.printf("%.0f cm, beep every %d ms\n", cm, wait);
    tone(BUZZER, 1000, 60);
    delay(wait);
  } else {
    Serial.printf("%.0f cm, no beep\n", cm);
    delay(500);
  }
}
