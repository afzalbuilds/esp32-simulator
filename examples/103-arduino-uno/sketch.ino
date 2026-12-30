// The Arduino Uno R3. A sketch writes the numbers that are printed on the board: pin 8 is 8.
// The Uno has no Wi-Fi and no Bluetooth, and its memory is small: 32 KB for the program and 2 KB for the variables.

const int LED = 8;

void setup() {
  Serial.begin(9600);
  pinMode(LED_BUILTIN, OUTPUT);   // the light L on the board. It is at pin 13
  pinMode(LED, OUTPUT);
  Serial.println(F("Hello from the Arduino Uno"));   // F(): the text stays in the program memory
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  digitalWrite(LED, LOW);
  Serial.println(F("L is on"));
  delay(1000);

  digitalWrite(LED_BUILTIN, LOW);
  digitalWrite(LED, HIGH);
  Serial.println(F("The red light is on"));
  delay(1000);
}
