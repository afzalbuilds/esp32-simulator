// A melody from a real speaker. The amplifier MAX98357A gets the sound as numbers,
// over three wires (I2S): BCLK is the clock, LRC says left or right, and DIN has the
// numbers. Each number says where the speaker is at this moment.
#include <ESP_I2S.h>

const int BCLK = 26, LRC = 25, DIN = 22, BUTTON = 4, VOLUME = 34;
const int RATE = 16000;   // so many numbers in one second, for each side
I2SClass i2s;

const int melody[][2] = {   // hertz and milliseconds: "Ode to Joy" by Beethoven
  {330, 400}, {330, 400}, {349, 400}, {392, 400}, {392, 400}, {349, 400}, {330, 400}, {294, 400},
  {262, 400}, {262, 400}, {294, 400}, {330, 400}, {330, 600}, {294, 200}, {294, 800} };

void play(int hertz, int ms) {
  float angle = 0;
  int16_t wave[2 * 160];                         // 10 ms of sound: left, right, left, right ...
  for (int t = 0; t < ms; t += 10) {
    int top = 20000 * analogRead(VOLUME) / 4095;   // a higher wave is louder
    top = top * (ms - t) / ms;                   // each note gets quieter, like a bell
    for (int i = 0; i < 160; i++) {
      wave[2 * i] = wave[2 * i + 1] = top * sin(angle);
      angle += 2 * PI * hertz / RATE;
      if (angle > 2 * PI) angle -= 2 * PI;
    }
    i2s.write((uint8_t *)wave, sizeof(wave));    // it waits until there is room again
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  i2s.setPins(BCLK, LRC, DIN);
  if (!i2s.begin(I2S_MODE_STD, RATE, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO)) {
    Serial.println("I2S does not work");
    while (true) delay(1000);
  }
  Serial.println("Press the button");
}

void loop() {
  if (digitalRead(BUTTON) == LOW) {
    for (auto &note : melody) {
      Serial.printf("%d Hz\n", note[0]);
      play(note[0], note[1]);
    }
    Serial.println("The end");
  }
  delay(10);
}
