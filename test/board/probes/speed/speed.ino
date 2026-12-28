// How fast is the chip? Real hardware mode says openly that it does less in the same time, so these numbers are only shown.
#include "probe.h"
static uint32_t table[4096];
void setup() {
  begin(); uint32_t c = ESP.getCycleCount(), x = 1; for (uint32_t i = 0; i < 1000000; i++) x = x * 1664525 + (x >> 7) + i; num("integer", (ESP.getCycleCount() - c) / 1000000.0, 2); float f = x ? 1 : 2; c = ESP.getCycleCount(); for (int i = 0; i < 1000000; i++) f = f * 0.999f + 0.5f; num("float", (ESP.getCycleCount() - c) / 1000000.0, 2); double d = f; c = ESP.getCycleCount(); for (int i = 0; i < 100000; i++) d = d * 0.999 + 0.5; num("double", (ESP.getCycleCount() - c) / 100000.0, 1); c = ESP.getCycleCount(); for (int r = 0; r < 100; r++) for (int i = 0; i < 4096; i++) table[i] = table[(i * 7) & 4095] + i; num("memory", (ESP.getCycleCount() - c) / 409600.0, 2); c = ESP.getCycleCount(); String s; for (int i = 0; i < 1000; i++) { s = String(i) + "," + String(i * 0.5f); } num("string", (ESP.getCycleCount() - c) / 1000.0); volatile float q = 0; c = ESP.getCycleCount(); for (int i = 0; i < 1000; i++) q = q + sinf(i); num("sinf", (ESP.getCycleCount() - c) / 1000.0); say("results", "%lu %.6f %.6f %lu %s %.4f", (unsigned long)x, (double)f, d, (unsigned long)table[5], s.c_str(), (double)q); finish();
}
void loop() { delay(1000); }
