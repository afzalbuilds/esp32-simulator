// PWM. The pin reads its own signal, so nothing has to be connected.
#include "probe.h"
#include <driver/gpio.h>
static void measure(const char *name, int pin) {
  gpio_input_enable((gpio_num_t)pin); delay(20);
  uint32_t high = pulseIn(pin, HIGH, 200000), low = pulseIn(pin, LOW, 200000); num((String(name) + ".high").c_str(), high); num((String(name) + ".low").c_str(), low);
}
void setup() {
  begin();
  num("attach", ledcAttach(PIN_A, 1000, 10)); ledcWrite(PIN_A, 256); num("read", ledcRead(PIN_A)); num("freq", ledcReadFreq(PIN_A)); measure("quarter", PIN_A);
  ledcWrite(PIN_A, 1023); num("duty.1023", ledcRead(PIN_A)); ledcWrite(PIN_A, 1024); num("duty.1024", ledcRead(PIN_A)); ledcWrite(PIN_A, 5000); num("duty.5000", ledcRead(PIN_A)); ledcWrite(PIN_A, 0); num("duty.0", ledcRead(PIN_A));
  num("change", ledcChangeFrequency(PIN_A, 500, 8)); ledcWrite(PIN_A, 128); num("change.freq", ledcReadFreq(PIN_A)); measure("half", PIN_A);
  num("tone.returns", ledcWriteTone(PIN_A, 440)); num("tone.duty", ledcRead(PIN_A)); num("tone.freq", ledcReadFreq(PIN_A)); measure("tone", PIN_A); num("note.returns", ledcWriteNote(PIN_A, NOTE_A, 4)); num("tone.0", ledcWriteTone(PIN_A, 0));
  num("detach", ledcDetach(PIN_A)); num("detach.again", ledcDetach(PIN_A)); num("write.detached", ledcWrite(PIN_A, 10)); num("read.detached", ledcRead(PIN_A)); num("freq.detached", ledcReadFreq(PIN_A));
  analogWrite(PIN_B, 64); num("analogWrite.freq", ledcReadFreq(PIN_B)); num("analogWrite.duty", ledcRead(PIN_B)); measure("analogWrite", PIN_B); analogWrite(PIN_B, 255); num("analogWrite.255", ledcRead(PIN_B)); int on = 0; for (int i = 0; i < 2000; i++) { on += gpio_get_level((gpio_num_t)PIN_B); delayMicroseconds(3); } num("analogWrite.255.on", on); analogWriteResolution(PIN_B, 10); analogWriteFrequency(PIN_B, 2000); analogWrite(PIN_B, 512); num("analogWrite.10bit", ledcReadFreq(PIN_B)); ledcDetach(PIN_B);
  for (auto [f, bits] : {std::pair<uint32_t, int>{5000, 8}, {5000, 13}, {5000, 14}, {5000, 16}, {40000, 10}, {40000, 11}, {40000, 12}, {50, 16}, {50, 20}, {20000000, 2}, {40000000, 1}, {80000000, 1}, {1000, 21}, {1000, 0}}) { char name[40]; snprintf(name, sizeof name, "limit.%lu.%d", (unsigned long)f, bits); bool ok = ledcAttach(PIN_C, f, bits); num(name, ok); if (ok) { snprintf(name, sizeof name, "limit.%lu.%d.freq", (unsigned long)f, bits); ledcWrite(PIN_C, 1); num(name, ledcReadFreq(PIN_C)); ledcDetach(PIN_C); } }
  int n = 0; const int many[] = {4, 13, 14, 16, 17, 18, 19, 21, 22, 23, 25, 26, 27, 32, 33, 2, 12, 15}; for (int p : many) n += ledcAttach(p, 5000, 8); num("channels", n); for (int p : many) ledcDetach(p); n = 0; for (int i = 0; i < 6; i++) n += ledcAttach(many[i], 1000 + i * 100, 8); num("frequencies", n); for (int i = 0; i < 6; i++) { char name[30]; snprintf(name, sizeof name, "frequency.%d", i); num(name, ledcReadFreq(many[i])); } for (int i = 0; i < 6; i++) ledcDetach(many[i]);
  tone(PIN_A, 1000); delay(5); measure("arduino.tone", PIN_A); noTone(PIN_A); delay(5); uint32_t t = millis(); tone(PIN_A, 1000, 100); num("tone.waits", millis() - t); delay(150); noTone(PIN_A); finish();
}
void loop() { delay(1000); }
