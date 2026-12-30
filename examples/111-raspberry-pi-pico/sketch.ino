// The Raspberry Pi Pico. A sketch writes the number of the GP pin: GP15 is 15.
// The Arduino IDE needs the package "Raspberry Pi Pico/RP2040/RP2350" of Earle F. Philhower for this board.
// Its pins work with 3.3 V. Never connect 5 V to a pin.

const int LED = 15;

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  pinMode(LED_BUILTIN, OUTPUT);      // the light on the board
  pinMode(LED, OUTPUT);
  Serial.println("Hello from the Raspberry Pi Pico");
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  digitalWrite(LED, LOW);
  Serial.println("The light on the board is on");
  delay(1000);

  digitalWrite(LED_BUILTIN, LOW);
  digitalWrite(LED, HIGH);
  Serial.println("The red light is on");
  delay(1000);
}
