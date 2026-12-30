// The chip has a temperature sensor inside. You need no parts.
// It measures the chip, and the chip is often a little warmer than the air. It is not exact.
// Wi-Fi of this board does not work in the simulator yet.
// On the Pico W, the light hangs on the Wi-Fi chip. So write LED_BUILTIN, not a number.

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  digitalWrite(LED_BUILTIN, HIGH);   // the light shows: now it measures
  float celsius = analogReadTemp();
  Serial.printf("Chip: %.1f C\n", celsius);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(1500);
}
