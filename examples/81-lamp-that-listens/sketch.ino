// A lamp without buttons: it hears your hands, answers with a melody, and dances to music.
// The tab "Guide" explains it.
#include <Adafruit_NeoPixel.h>
#include <ESP_I2S.h>

const int MIC_CLOCK = 42, MIC_DATA = 41;           // the microphone on the board
const int RING = D0, BCLK = D1, LRC = D2, DIN = D3;
const int LEDS = 16, RATE = 16000;
const float CLAP = 85, QUIET = 70;                 // decibels. Change them for your room
const unsigned long GAP = 600;                     // so long the lamp waits for one more clap
const unsigned long ALONE = 600000;                // 10 minutes without a sound: off

Adafruit_NeoPixel ring(LEDS, RING, NEO_GRB + NEO_KHZ800);
I2SClass mic, speaker;

struct Scene { const char *name; uint8_t red, green, blue; };
const Scene scenes[] = {
  {"Candle", 255, 120, 20}, {"Sea", 0, 90, 255}, {"Forest", 30, 200, 40}, {"Berry", 220, 0, 110}
};
int scene = 0;
bool on = false, dancing = false;

// ---------- hear ----------
/** How loud the last 16 milliseconds were, in decibels: 40 is a quiet room, 60 somebody talks. */
float loudness() {
  int16_t sound[256];
  mic.readBytes((char *)sound, sizeof(sound));     // it waits until they are there
  float middle = 0, sum = 0;
  for (int v : sound) middle += v / 256.0;         // the middle of this microphone is not 0
  for (int v : sound) sum += (v - middle) * (v - middle);
  return 20 * log10(sqrt(sum / 256) + 0.01) + 32;  // 32 fits to this microphone
}

/** The lamp must not hear its own melody. So it reads the last sound and throws it away. */
void forget() {
  for (int i = 0; i < 25; i++) loudness();
}

// ---------- answer ----------
void tone(int hertz, int ms) {
  int16_t wave[2 * 160];                           // 10 ms of sound: left, right, left, right ...
  float angle = 0;
  for (int t = 0; t < ms; t += 10) {
    float top = 9000.0 * (ms - t) / ms;            // gets quieter, like a bell
    for (int i = 0; i < 160; i++) {
      wave[2 * i] = wave[2 * i + 1] = top * sin(angle);
      angle += 2 * PI * hertz / RATE;
    }
    speaker.write((uint8_t *)wave, sizeof(wave));
  }
}

void melody(std::initializer_list<int> notes) {
  for (int hertz : notes) tone(hertz, 140);
  int16_t silence[320] = {};
  for (int i = 0; i < 6; i++) speaker.write((uint8_t *)silence, sizeof(silence));
  forget();
}

// ---------- light ----------
/** part: how much of the light, 0 to 1. */
void light(float part) {
  const Scene &s = scenes[scene];
  for (int i = 0; i < LEDS; i++) ring.setPixelColor(i, s.red * part, s.green * part, s.blue * part);
  ring.show();
}

void act(int claps) {
  if (claps == 1) {
    on = !on;
    dancing = false;
    Serial.println(on ? "On" : "Off");
    light(on ? 1 : 0);
    if (on) melody({523, 659, 784});               // up
    else melody({784, 659, 523});                  // down
  } else if (claps == 2) {
    on = true;
    dancing = false;
    scene = (scene + 1) % (sizeof(scenes) / sizeof(scenes[0]));
    Serial.printf("Scene %s\n", scenes[scene].name);
    light(1);
    melody({659, 659});
  } else {
    on = dancing = true;
    Serial.println("Dancing");
    melody({523, 784, 523, 784});
  }
}

void setup() {
  Serial.begin(115200);
  ring.begin();
  ring.setBrightness(80);                          // 16 LEDs at full light need more than USB gives
  light(0);
  // The microphone first: PDM works only with the first I2S unit of the chip. The speaker takes the second one.
  mic.setPinsPdmRx(MIC_CLOCK, MIC_DATA);
  if (!mic.begin(I2S_MODE_PDM_RX, RATE, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO)) {
    Serial.println("The microphone does not work");
  }
  speaker.setPins(BCLK, LRC, DIN);
  if (!speaker.begin(I2S_MODE_STD, RATE, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO)) {
    Serial.println("The speaker does not work");
  }
  forget();                                        // the first sound of a microphone is only noise
  Serial.println("Clap once: on and off. Twice: another color. Three times: dance");
}

void loop() {
  static float before = 0;
  static int claps = 0;
  static unsigned long lastClap = 0, lastSound = 0;

  float now = loudness();
  if (now > CLAP && before < QUIET) {              // suddenly loud: that was a clap
    claps++;
    lastClap = millis();
  }
  before = now;
  if (now > 55) lastSound = millis();

  if (claps && millis() - lastClap > GAP) {
    act(claps);
    claps = 0;
  } else if (dancing) {
    static float level = 0;
    float wish = constrain((now - 45) / 35, 0.03, 1.0);
    level = max(wish, level * 0.85f);              // up at once, down slowly
    light(level);
  }

  if (on && millis() - lastSound > ALONE) {
    Serial.println("Nobody is here");
    act(1);
  }
}
