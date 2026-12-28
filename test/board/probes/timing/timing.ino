// Time, timers and Ticker.
#include "probe.h"
#include <Ticker.h>
#include <esp_timer.h>
volatile uint32_t ticks = 0, first = 0; void IRAM_ATTR onTick() { if (!ticks++) first = micros(); } volatile int soft = 0; Ticker ticker; int loops = 0; uint32_t loopStart;
void setup() {
  begin(); uint32_t t;
  Serial.flush(); delay(1); t = micros(); delay(1); num("delay.1", micros() - t); t = micros(); delay(10); num("delay.10", micros() - t); t = micros(); delay(100); num("delay.100", micros() - t); t = micros(); delay(0); num("delay.0", micros() - t);
  uint32_t low = 99999, high = 0; for (int i = 0; i < 50; i++) { t = micros(); delay(5); uint32_t d = micros() - t; low = min(low, d); high = max(high, d); } num("delay.5.shortest", low); num("delay.5.longest", high);
  for (int us : {1, 10, 50, 100, 1000}) { Serial.flush(); delay(1); delayMicroseconds(us); t = ESP.getCycleCount(); delayMicroseconds(us); char n[30]; snprintf(n, sizeof n, "delayMicroseconds.%d", us); num(n, (ESP.getCycleCount() - t) / 240.0, 1); }
  t = micros(); vTaskDelay(1); num("vTaskDelay.1", micros() - t); num("tick.hz", configTICK_RATE_HZ); uint32_t m = millis(); int64_t e = esp_timer_get_time(); say("clocks.agree", "%d", llabs(e / 1000 - m) <= 1); t = micros(); for (volatile int i = 0; i < 1000; i++) micros(); num("micros.cost", (micros() - t) / 1000.0, 2);
  hw_timer_t *h = timerBegin(1000000); num("timer.freq", timerGetFrequency(h)); timerAttachInterrupt(h, onTick); t = micros(); timerAlarm(h, 5000, true, 0); delay(103); num("timer.ticks", ticks); num("timer.first", first - t); ticks = 0; timerAlarm(h, 5000, false, 0); timerWrite(h, 0); delay(30); num("timer.once", ticks); timerRestart(h); delay(10); num("timer.read", timerReadMillis(h)); timerStop(h); uint64_t a = timerRead(h); delay(5); num("timer.stopped", timerRead(h) - a); timerEnd(h);
  hw_timer_t *many[6]; int n = 0; for (int i = 0; i < 6; i++) if ((many[i] = timerBegin(1000000))) n++; num("timers", n); for (int i = 0; i < 6; i++) if (many[i]) timerEnd(many[i]); String could; for (uint32_t f : {1, 500, 1000, 1220, 1221, 10000, 3000000, 40000000, 40000001, 80000000}) { hw_timer_t *odd = timerBegin(f); could += odd ? "1" : "0"; if (odd) timerEnd(odd); } say("timer.frequencies", "%s", could.c_str());
  ticker.attach_ms(20, [] { soft++; }); delay(205); num("ticker", soft); ticker.detach(); soft = 0; delay(50); num("ticker.detached", soft); ticker.once_ms(30, [] { soft++; }); say("ticker.active", "%d", ticker.active()); delay(100); num("ticker.once", soft); say("ticker.over", "%d", ticker.active());
  t = micros(); Serial.print("#"); for (int i = 0; i < 100; i++) Serial.print("0123456789"); uint32_t queued = micros() - t; Serial.flush(); uint32_t sent = micros() - t; Serial.println(); num("serial.1000.queued", queued); num("serial.1000.sent", sent); loopStart = millis();
}
void loop() { if (loops >= 0) { loops++; if (millis() - loopStart >= 200) { num("loops.per.second", loops * 5.0); loops = -1; finish(); } } }
