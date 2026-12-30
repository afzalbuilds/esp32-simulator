// A knob sets the brightness of a light.
// Only GP26, GP27 and GP28 can read analog values on the Pico.
// The knob gets 3.3 V, from the pin 3V3(OUT). Never give it 5 V.

const int KNOB = 26;
const int LED = 15;

void setup() {
  Serial.begin(115200);
  delay(1000);                       // the computer needs a moment to find the USB port
  analogReadResolution(12);          // 0 to 4095. Without this line it is 0 to 1023
  pinMode(LED, OUTPUT);
}

void loop() {
  int value = analogRead(KNOB);
  int brightness = map(value, 0, 4095, 0, 255);
  analogWrite(LED, brightness);      // 0 is off, 255 is the brightest

  Serial.printf("value %d, brightness %d\n", value, brightness);
  delay(200);
}
