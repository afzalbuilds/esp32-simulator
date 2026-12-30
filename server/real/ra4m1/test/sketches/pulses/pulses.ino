// Two servos, tone() and PWM at the same time
#include <Servo.h>
Servo one, two;
int n = 0;
void setup() { one.attach(7); two.attach(9, 700, 2300); tone(8, 1234); analogWrite(5, 100); }
void loop() {
  one.write(n * 7 % 180); two.write(n * 13 % 180);
  if (n % 5 == 0) tone(8, 300 + 37 * n);
  if (n % 5 == 4) noTone(8);
  n++; delay(37);
}
