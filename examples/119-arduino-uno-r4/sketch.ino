// The Arduino Uno R4 Minima. It looks like the Uno R3, but its chip is much faster: an RA4M1 with 48 MHz.
// A sketch writes the numbers that are printed on the board: pin 8 is 8. HIGH is 5 V.
// A pin of this board can give only 8 mA. So the resistor of the LED is large: 560 Ohm.

const int LED = 8;

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  pinMode(LED_BUILTIN, OUTPUT);      // the light L on the board. It is at pin 13
  pinMode(LED, OUTPUT);
  Serial.println("Hello from the Arduino Uno R4");
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  digitalWrite(LED, LOW);
  Serial.println("L is on");
  delay(1000);

  digitalWrite(LED_BUILTIN, LOW);
  digitalWrite(LED, HIGH);
  Serial.println("The red light is on");
  delay(1000);
}
