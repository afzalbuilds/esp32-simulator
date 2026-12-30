// Digital and analog pins, an interrupt, PWM, the DAC, tone() and a servo. One letter over Serial asks for one answer.
#include <Servo.h>
Servo servo;
volatile int edges = 0;
void pressed() { edges++; }
void setup() {
  Serial.begin(115200);
  pinMode(LED_BUILTIN, OUTPUT); pinMode(3, INPUT_PULLUP); pinMode(4, INPUT); pinMode(5, INPUT);
  attachInterrupt(digitalPinToInterrupt(3), pressed, FALLING);
  analogWrite(6, 64);
  servo.attach(9); servo.write(90);
  while (!Serial) delay(1);
  Serial.println("ready");
}
void three(const char* name, int a, int b, int c) { Serial.print(name); Serial.print(' '); Serial.print(a); Serial.print(' '); Serial.print(b); Serial.print(' '); Serial.println(c); }
void loop() {
  switch (Serial.read()) {
    case 'h': digitalWrite(LED_BUILTIN, HIGH); Serial.println("high"); break;
    case 'l': digitalWrite(LED_BUILTIN, LOW); Serial.println("low"); break;
    case 'd': three("pins", digitalRead(3), digitalRead(4), digitalRead(5)); break;
    case 'e': three("edges", edges, 0, 0); break;
    case 'a': analogReadResolution(10); three("analog", analogRead(A1), analogRead(A2), analogRead(A3)); break;
    case 'A': analogReadResolution(14); three("exact", analogRead(A1), analogRead(A2), analogRead(A3)); break;
    case 'i': analogReadResolution(12); analogReference(AR_INTERNAL); three("inside", analogRead(A1), 0, 0); analogReference(AR_DEFAULT); break;
    case 'v': analogWriteResolution(12); analogWrite(DAC, 2048); analogWriteResolution(8); Serial.println("voltage"); break;
    case 'w': analogWrite(6, 255); analogWrite(10, 128); Serial.println("more"); break;
    case 'n': tone(8, 440); Serial.println("tone"); break;
    case 'q': noTone(8); Serial.println("quiet"); break;
    case 's': servo.write(180); Serial.println("servo"); break;
    case 'm': { uint32_t from = micros(); delay(250); three("time", (micros() - from) / 1000, 0, 0); break; }
    case 'p': three("pulse", pulseIn(5, HIGH, 200000), 0, 0); break;
  }
}
