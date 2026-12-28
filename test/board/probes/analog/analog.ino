// Analog inputs with nothing connected. For the curve see adc.ino.
#include "probe.h"
#include <driver/gpio.h>
static void pulls(const char *name, std::initializer_list<int> pins) {
  String up, down;
  for (int p : pins) { analogRead(p); gpio_pulldown_dis((gpio_num_t)p); gpio_pullup_en((gpio_num_t)p); delay(5); int h = analogRead(p); gpio_pullup_dis((gpio_num_t)p); gpio_pulldown_en((gpio_num_t)p); delay(5); int l = analogRead(p); up += String(h > 4000 ? "full " : h > 3000 ? "high " : "low "); down += String(l < 50 ? "zero " : "more "); gpio_pulldown_dis((gpio_num_t)p); } say((String(name) + ".pull.up").c_str(), "%s", up.c_str()); say((String(name) + ".pull.down").c_str(), "%s", down.c_str());
}
void setup() {
  begin(); pulls("adc1", {32, 33});
  uint32_t t = micros(); for (int i = 0; i < 100; i++) analogRead(32); num("read.us", (micros() - t) / 100.0, 1); analogReadResolution(10); say("resolution.10", "%d", analogRead(32) < 1024); analogReadResolution(12);
  pulls("adc2", {4, 13, 14, PIN_D}); pinMode(33, INPUT); int low = 9999, high = 0; for (int i = 0; i < 500; i++) { int v = analogRead(33); low = min(low, v); high = max(high, v); delayMicroseconds(200); } say("#open", "%d %d", low, high); num("millivolts.gnd", analogReadMilliVolts(PIN_D)); num("no.adc", analogRead(PIN_A));
  finish();
}
void loop() { delay(1000); }
