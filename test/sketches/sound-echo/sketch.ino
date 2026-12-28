// A speaker and a microphone at the same time.
// Way 1: one object for both, with the same wires for the clock. What the microphone hears goes out of the speaker.
// Way 2: two objects, each with its own wires and its own speed. Type 1 or 2 to choose.
#include <ESP_I2S.h>

I2SClass both, speaker, mic;
int way = 0;
int32_t in[160];              // 10 thousandths of a second at 16000 Hz
int16_t tone1000[441 * 2];    // the same time at 44100 Hz
int ups = 0, count = 0;
int32_t before = 0;

void choose(int w) {
  both.end();
  speaker.end();
  mic.end();
  way = w;
  bool ok;
  if (way == 1) {
    both.setPins(4, 5, 18, 19);
    ok = both.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO);
  } else {
    speaker.setPins(4, 5, 18);
    mic.setPins(14, 27, -1, 35);
    ok = speaker.begin(I2S_MODE_STD, 44100, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO)
         && mic.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO);
  }
  Serial.printf("Way %d: %s\n", way, ok ? "on" : "failed");
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < 441; i++) tone1000[2 * i] = tone1000[2 * i + 1] = 8000 * sin(2 * PI * i / 44.1);
  choose(1);
}

void loop() {
  if (Serial.available()) {
    int c = Serial.read();
    if (c == '1' || c == '2') choose(c - '0');
  }
  size_t n = (way == 1 ? both : mic).readBytes((char *)in, sizeof in);
  if (way == 1) both.write((uint8_t *)in, n);
  else speaker.write((uint8_t *)tone1000, sizeof tone1000);
  for (size_t i = 0; i < n / 4; i++) {   // how often does the sound go up through zero?
    if (before < 0 && in[i] >= 0) ups++;
    before = in[i];
    if (++count == 8000) {
      Serial.printf("Way %d: about %d Hz\n", way, (2 * ups + 25) / 50 * 50);
      ups = count = 0;
    }
  }
}
