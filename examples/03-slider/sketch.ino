// An analog value (0 to 4095) sets the brightness (0 to 255).
const int SLIDER = 34;        // an analog input
const int LED = 5;

void setup() {
  Serial.begin(115200);
  pinMode(LED, OUTPUT);
}

void loop() {
  int value = analogRead(SLIDER);
  int brightness = map(value, 0, 4095, 0, 255);
  analogWrite(LED, brightness);

  Serial.printf("value %d, brightness %d\n", value, brightness);
  delay(500);
}
