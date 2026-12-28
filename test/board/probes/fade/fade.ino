// A light that becomes brighter by itself. The software 3.3.7 for the ESP32 has a mistake: a fade waits without an end and its core is
// stuck, so everything here is watched from the other core.
#include "probe.h"
#ifdef ESP32_SIMULATOR
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#endif
static struct { int from, to, ms; } job; static volatile int started = 0, done = 0; static volatile uint32_t rounds = 0;
void IRAM_ATTR faded() { done = 1; }
static void watch(void *) {   // on core 0
  num("attach", ledcAttach(PIN_A, 5000, 12)); num("read", ledcRead(PIN_A)); ledcWrite(PIN_A, 100); delay(5); num("read.100", ledcRead(PIN_A)); ledcDetach(PIN_A);
  ledcAttach(PIN_C, 5000, 8); ledcWrite(PIN_C, 0); delay(5); num("read.0", ledcRead(PIN_C)); ledcWrite(PIN_C, 255); delay(5); num("read.255", ledcRead(PIN_C)); ledcDetach(PIN_C);
  const int cases[][3] = {{0, 4095, 300}, {100, 3000, 300}, {3000, 0, 200}, {4095, 0, 300}};
  for (auto &c : cases) {
    job = {c[0], c[1], c[2]}; started = done = 0; TaskHandle_t task; char name[40]; snprintf(name, sizeof name, "fade.%d.%d", c[0], c[1]);
    xTaskCreatePinnedToCore([](void *) { ledcAttach(PIN_A, 5000, 12); vTaskDelay(5); started = ledcFadeWithInterrupt(PIN_A, job.from, job.to, job.ms, faded) ? 1 : 2; for (;;) vTaskDelay(1000); }, "fade", 4000, NULL, 2, &task, 1);
    uint32_t t = millis(), before = rounds; while (!done && millis() - t < 1000) vTaskDelay(1); uint32_t ms = millis() - t;
    if (!started) { say(name, "hangs"); num("loop.goes.on", rounds != before && (delay(50), before = rounds, delay(50), rounds != before)); break; }
    say(name, "%s, %s", started == 1 ? "started" : "refused", done ? "ended" : "did not end"); num((String(name) + ".ms").c_str(), ms); num((String(name) + ".value").c_str(), ledcRead(PIN_A)); vTaskDelete(task); ledcDetach(PIN_A);
  }
  finish(); for (;;) vTaskDelay(1000);
}
void setup() { begin(); xTaskCreatePinnedToCore(watch, "watch", 6000, NULL, 3, NULL, 0); }
void loop() { rounds = rounds + 1; delay(1); }
