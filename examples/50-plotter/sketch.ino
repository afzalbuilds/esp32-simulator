// The plotter draws every number that has a name: "name:value", with a comma between them.
const int OUTPUT_PIN = 25;   // DAC1: this pin can give any voltage from 0 to 3.3 V
const int INPUT_PIN = 34;    // a wire connects it with pin 25
const int SLIDER = 35;

void setup() {
  Serial.begin(115200);
}

void loop() {
  static float angle = 0;
  int slider = analogRead(SLIDER);           // 0 to 4095
  angle += 0.03 + slider / 4095.0 * 0.4;     // a bigger step makes a faster wave

  dacWrite(OUTPUT_PIN, 128 + 120 * sin(angle));
  delay(20);

  float wave = analogReadMilliVolts(INPUT_PIN) / 1000.0;
  Serial.printf("wave:%.2f,slider:%.2f\n", wave, slider / 4095.0 * 3.3);
}
