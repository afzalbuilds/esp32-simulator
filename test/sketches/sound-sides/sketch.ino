// Which number of the sketch goes to which side, and which side comes in at which place?
// Type three numbers, for example 16 2 3: the bits, how many numbers each step has (1 or 2), and the sides (1 left, 2 right, 3 both).
// Out: the first number of a step has 500 Hz, the second one 1000 Hz. In: the left microphone hears a loud sound, the right one a quiet sound.
#include "port.h"

const int RATE = 16000, STEPS = 320;
int bits = 16, words = 2, sides = 3;
uint8_t out[STEPS * 8], in[STEPS * 8];

/** Every chip keeps the numbers in its own way: 24 bits need 4 bytes on the first ESP32, and 3 on the newer chips. */
#if CONFIG_IDF_TARGET_ESP32
int bytes() { return bits > 16 ? 4 : 2; }
#else
int bytes() { return bits / 8; }
#endif
// The value has its first bit at the top of 32 bits
void put(int place, int32_t value) { for (int i = 0; i < bytes(); i++) out[place * bytes() + i] = value >> (8 * (4 - bytes() + i)); }
int32_t get(int place) { uint32_t v = 0; for (int i = 0; i < bytes(); i++) v |= (uint32_t)in[place * bytes() + i] << (8 * (4 - bytes() + i)); return v; }

float sum[2];
int count, silent;
void change() {
  for (int n = 0; n < STEPS; n++) for (int w = 0; w < words; w++) put(n * words + w, sin(2 * PI * n * (w ? 1000 : 500) / RATE) * 6e8);
  soundOff();
  if (!soundOn(RATE, bits, words, sides)) Serial.println("This does not work.");
  sum[0] = sum[1] = count = 0;
  silent = 9600;   // steps. The microphones need up to 8192 of them after the clock starts, and a busy computer makes fewer in the same time
}
const char *who(float level) { return level < 1e-5 ? "nothing" : level < 0.01 ? "right" : "left"; }

void setup() {
  Serial.begin(115200);
  change();
  Serial.println("Type three numbers.");
}
void loop() {
  if (Serial.available()) {
    bits = Serial.parseInt(); words = Serial.parseInt(); sides = Serial.parseInt();
    Serial.readStringUntil('\n');
    change();
  }
  size_t n = 0;
  soundOut(out, STEPS * words * bytes());
  n = soundIn(in, STEPS * 2 * bytes()) / bytes();
  if (silent > 0) { silent -= n / 2; return; }
  for (size_t i = 0; i < n; i++) sum[i & 1] += sq(get(i) / 2147483648.0f);
  if (count < 3200 && (count += n) >= 3200) Serial.printf("%d %d %d: the first is %s, the second is %s\n", bits, words, sides, who(sqrt(sum[0] / count)), who(sqrt(sum[1] / count)));
}
