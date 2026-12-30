// The PIO with many programs at once: two servos, tone() and a serial port in software. pio.h jumps over the time where they only count
#include <Servo.h>
#include <SoftwareSerial.h>
Servo one, two;
SerialPIO soft(10, 11);
int n = 0;
void setup() { one.attach(7); two.attach(9, 700, 2300); tone(8, 1234); soft.begin(9600); }
void loop() {
  one.write(n * 7 % 180); two.write(n * 13 % 180);
  if (n % 5 == 0) tone(8, 300 + 37 * n);
  if (n % 5 == 4) noTone(8);
  soft.print("soft "); soft.println(n++);
  delay(37);
}
