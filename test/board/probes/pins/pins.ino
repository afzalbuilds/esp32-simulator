// Digital pins, with nothing connected.
#include "probe.h"
#include <driver/gpio.h>
volatile int edges = 0, lows = 0; volatile uint32_t firstAt = 0;
void IRAM_ATTR onEdge() { if (!edges++) firstAt = micros(); }
void IRAM_ATTR onLow() { if (++lows >= 5) detachInterrupt(PIN_B); }
int pulses(int mode, int n) { edges = 0; attachInterrupt(PIN_A, onEdge, mode); for (int i = 0; i < n; i++) { digitalWrite(PIN_A, 1); delayMicroseconds(50); digitalWrite(PIN_A, 0); delayMicroseconds(50); } delay(5); detachInterrupt(PIN_A); return edges; }
void setup() {
  begin();
  const int all[] = {4, 13, 14, 16, 17, PIN_A, PIN_B, 21, 22, PIN_C, 25, 26, PIN_D, 32, 33};
  String up, down; for (int p : all) { pinMode(p, INPUT_PULLUP); delay(2); up += digitalRead(p); pinMode(p, INPUT_PULLDOWN); delay(2); down += digitalRead(p); pinMode(p, INPUT); } say("pull.up", "%s", up.c_str()); say("pull.down", "%s", down.c_str());
  say("strap.start", "GPIO0 %d GPIO5 %d", digitalRead(0), digitalRead(5));
  pinMode(PIN_A, OUTPUT); say("output.start", "%d", digitalRead(PIN_A)); digitalWrite(PIN_A, HIGH); say("output.read.high", "%d", digitalRead(PIN_A)); digitalWrite(PIN_A, LOW); say("output.read.low", "%d", digitalRead(PIN_A));
  digitalWrite(PIN_A, 5); say("output.write.5", "%d", digitalRead(PIN_A)); digitalWrite(PIN_A, !digitalRead(PIN_A)); say("output.toggle", "%d", digitalRead(PIN_A));
  pinMode(PIN_A, INPUT_PULLDOWN); delay(1); digitalWrite(PIN_A, HIGH); delay(1); say("input.write.high", "%d", digitalRead(PIN_A)); pinMode(PIN_A, OUTPUT); say("output.after.input.write", "%d", digitalRead(PIN_A));
  pinMode(PIN_A, OUTPUT_OPEN_DRAIN); digitalWrite(PIN_A, HIGH); gpio_pullup_en((gpio_num_t)PIN_A); delay(1); int h = digitalRead(PIN_A); digitalWrite(PIN_A, LOW); delay(1); say("open.drain.pullup", "%d %d", h, digitalRead(PIN_A));
  pinMode(PIN_A, INPUT_PULLUP | OUTPUT_OPEN_DRAIN); pinMode(PIN_A, OUTPUT);
  num("edges.rising", pulses(RISING, 20)); num("edges.falling", pulses(FALLING, 20)); num("edges.change", pulses(CHANGE, 20));
  edges = 0; digitalWrite(PIN_A, 0); attachInterrupt(PIN_A, onEdge, RISING); uint32_t t = micros(); digitalWrite(PIN_A, 1); delay(1); num("interrupt.latency", firstAt - t); detachInterrupt(PIN_A);
  pinMode(PIN_B, INPUT_PULLDOWN); delay(1); attachInterrupt(PIN_B, onLow, ONLOW); delay(2); say("interrupt.onlow", "%s", lows >= 5 ? "repeats" : "once"); detachInterrupt(PIN_B);
  uint32_t c = ESP.getCycleCount(); for (int i = 0; i < 1000; i++) digitalWrite(PIN_A, i & 1); num("cycles.write", (ESP.getCycleCount() - c) / 1000.0); c = ESP.getCycleCount(); for (int i = 0; i < 1000; i++) digitalRead(PIN_A); num("cycles.read", (ESP.getCycleCount() - c) / 1000.0);
  digitalWrite(PIN_A, 0); num("pulseIn.timeout", pulseIn(PIN_A, HIGH, 20000)); t = micros(); pulseIn(PIN_A, HIGH, 20000); num("pulseIn.waits", micros() - t);
  gpio_set_level(GPIO_NUM_2, 1); say("idf.level", "%d", gpio_get_level((gpio_num_t)PIN_A)); say("idf.invalid", "%s", esp_err_to_name(gpio_set_level((gpio_num_t)99, 1))); say("idf.input.only", "%s", esp_err_to_name(gpio_set_direction(GPIO_NUM_34, GPIO_MODE_OUTPUT)));
  Serial.println("#errors: what the core says about wrong pins"); Serial.flush();
  pinMode(34, OUTPUT); digitalWrite(34, HIGH); pinMode(60, OUTPUT); digitalWrite(60, HIGH); say("read.invalid", "%d", digitalRead(60)); digitalWrite(PIN_C, HIGH); say("write.without.mode", "%d", digitalRead(PIN_C)); say("read.without.mode", "%d", digitalRead(PIN_D));
  shiftOut(PIN_A, PIN_B, MSBFIRST, 0xA5); say("shiftOut", "ok"); finish();
}
void loop() { delay(1000); }
