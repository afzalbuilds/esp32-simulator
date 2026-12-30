// Digital and analog pins, an interrupt, PWM, tone(), a servo, the temperature of the chip and the second core. One letter over USB asks for one answer.
#include <Servo.h>
Servo servo;
volatile int edges = 0;
volatile uint32_t turns = 0;
void setup1() { pinMode(9, OUTPUT); }
void loop1() { turns++; digitalWrite(9, turns & 1); delay(50); }
void pressed() { edges++; }
void setup() {
  Serial.begin(115200);
  pinMode(2, OUTPUT); pinMode(3, INPUT_PULLUP); pinMode(4, INPUT_PULLDOWN); pinMode(5, INPUT);
  attachInterrupt(digitalPinToInterrupt(3), pressed, FALLING);
  analogReadResolution(12);
  analogWriteFreq(1000); analogWrite(6, 64);
  servo.attach(7); servo.write(90);
  while (!Serial) delay(1);
  Serial.println("ready");
}
void loop() {
  switch (Serial.read()) {
    case 'h': digitalWrite(2, HIGH); Serial.println("high"); break;
    case 'l': digitalWrite(2, LOW); Serial.println("low"); break;
    case 'd': Serial.printf("pins %d %d %d\n", digitalRead(3), digitalRead(4), digitalRead(5)); break;
    case 'e': Serial.printf("edges %d\n", edges); break;
    case 'a': Serial.printf("analog %d %d %d\n", analogRead(A0), analogRead(A1), analogRead(A2)); break;
    case 't': Serial.printf("degrees %.1f\n", analogReadTemp()); break;
    case 'c': Serial.printf("core %d\n", turns > 2); break;
    case 'n': tone(8, 440); Serial.println("tone"); break;
    case 'q': noTone(8); Serial.println("quiet"); break;
    case 's': servo.write(180); Serial.println("servo"); break;
    case 'm': { uint32_t from = micros(); delay(250); Serial.printf("time %lu\n", (micros() - from) / 1000); break; }
  }
}
