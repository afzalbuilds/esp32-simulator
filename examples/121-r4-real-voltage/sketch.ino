// The pin A0 of the Uno R4 can give a real voltage from 0 to 5 V, not only HIGH or LOW.
// This part of the chip is called a DAC (digital to analog converter).
// Turn the knob: it sets the voltage at A0. A wire goes from A0 to A1, and A1 measures the voltage again.
// The highest number is 255, one step below the end, so the highest voltage is 4.98 V and not 5.00 V.

const int OUT = A0;                  // only this pin has the DAC
const int BACK = A1;
const int KNOB = A2;

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  analogReadResolution(14);          // 0 to 16383 instead of 0 to 1023
}

void loop() {
  int knob = analogRead(KNOB);
  int wanted = knob / 64;            // 0 to 16383 becomes 0 to 255, as analogWrite() wants
  analogWrite(OUT, wanted);          // at A0 this is a real voltage, not PWM
  delay(10);

  float volts = analogRead(BACK) * 5.0 / 16383;
  Serial.print("A0 should give ");
  Serial.print(wanted * 5.0 / 256, 2);
  Serial.print(" V, A1 measures ");
  Serial.print(volts, 2);
  Serial.println(" V");
  delay(500);
}
