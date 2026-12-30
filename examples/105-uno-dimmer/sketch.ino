// analogRead() on the Uno gives 0 to 1023, and not 0 to 4095 as on the ESP32. 1023 is 5 V.
// analogWrite() works at the pins with ~ : 3, 5, 6, 9, 10 and 11.

const int KNOB = A0;
const int LED = 9;

void setup() {
  Serial.begin(9600);
  pinMode(LED, OUTPUT);
}

void loop() {
  int value = analogRead(KNOB);
  int brightness = map(value, 0, 1023, 0, 255);
  analogWrite(LED, brightness);

  Serial.print(F("value "));
  Serial.print(value);
  Serial.print(F(", brightness "));
  Serial.println(brightness);
  delay(200);
}
