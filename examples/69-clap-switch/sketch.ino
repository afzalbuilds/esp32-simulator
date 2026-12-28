// Clap your hands, and the lamp goes on or off. The microphone INMP441 sends the sound
// as numbers, over three wires (I2S): SCK and WS are clocks, and SD has the numbers.
#include <ESP_I2S.h>

const int MIC_SCK = 32, MIC_WS = 25, MIC_SD = 33, LAMP = 4;
const int RATE = 16000;            // so many numbers in one second
I2SClass mic;
float before = 0;                  // how loud it was a moment ago

float loudness() {                 // in decibels: 40 is a quiet room, 60 somebody talks, 94 is loud
  int32_t sound[256];              // 16 ms of sound
  mic.readBytes((char *)sound, sizeof(sound));    // it waits until they are there
  double sum = 0;
  for (int32_t v : sound) sum += pow(v / 2147483648.0, 2);
  // From the data sheet: 120 dB give the highest number. The microphone itself makes a noise of 33 dB,
  // so a quiet room of 40 dB comes out as 41.
  return 120 + 10 * log10(2 * sum / 256 + 1e-12);
}

void setup() {
  Serial.begin(115200);
  pinMode(LAMP, OUTPUT);
  mic.setPins(MIC_SCK, MIC_WS, -1, MIC_SD);       // -1: nothing goes out
  // The pin L/R is at GND: this microphone speaks on the left side.
  if (!mic.begin(I2S_MODE_STD, RATE, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO, I2S_STD_SLOT_LEFT)) {
    Serial.println("The microphone does not work");
    while (true) delay(1000);
  }
}

void loop() {
  float now = loudness();
  if (now > 80 && before < 65) {   // suddenly loud: that was a clap
    digitalWrite(LAMP, !digitalRead(LAMP));
    Serial.println(digitalRead(LAMP) ? "Clap! The lamp is on" : "Clap! The lamp is off");
  }
  before = now;

  static unsigned long last = 0;
  if (millis() - last > 500) {
    last = millis();
    Serial.printf("%.0f dB\n", now);
  }
}
