// Every kind of restart, one after the other. The number of the start is in the RTC memory.
#include "probe.h"
#include <esp_sleep.h>
#include <esp_task_wdt.h>
#include <sys/time.h>
RTC_NOINIT_ATTR uint32_t marker, step_, keep; RTC_DATA_ATTR int kept = 100; int normal = 5; RTC_NOINIT_ATTR int64_t slept;
static int64_t clock_() { struct timeval t; gettimeofday(&t, NULL); return t.tv_sec * 1000000LL + t.tv_usec; }
static void after(const char *what) { char n[40]; snprintf(n, sizeof n, "%s.reason", what); num(n, esp_reset_reason()); snprintf(n, sizeof n, "%s.wake", what); num(n, esp_sleep_get_wakeup_cause()); snprintf(n, sizeof n, "%s.data", what); num(n, kept); snprintf(n, sizeof n, "%s.noinit", what); num(n, keep); snprintf(n, sizeof n, "%s.pin", what); num(n, digitalRead(PIN_A)); }
void setup() {
  if (marker != 0x5AFE1234 || step_ > 20) { marker = 0x5AFE1234; step_ = 0; keep = 0; }
  if (!step_) begin(); else { Serial.begin(115200); delay(50); Serial.println(); }
  step_++; keep++; kept++; normal++; uint32_t up = millis();
  switch (step_) {
    case 1: num("normal", normal); pinMode(PIN_A, OUTPUT); digitalWrite(PIN_A, HIGH); Serial.println("#restart"); Serial.flush(); ESP.restart();
    case 2: after("restart"); Serial.println("#deep sleep"); Serial.flush(); kept = 200; esp_sleep_enable_timer_wakeup(2000000); slept = clock_(); esp_deep_sleep_start();
    case 3: after("deepsleep"); num("deepsleep.ms", (clock_() - slept) / 1000.0); num("deepsleep.millis", up); num("normal.after.sleep", normal); { esp_sleep_enable_timer_wakeup(300000); uint32_t t = millis(); esp_err_t e = esp_light_sleep_start(); num("lightsleep.ms", millis() - t); say("lightsleep.returns", "%s", esp_err_to_name(e)); num("lightsleep.wake", esp_sleep_get_wakeup_cause()); } Serial.println("#task watchdog"); Serial.flush(); { esp_task_wdt_config_t c = {.timeout_ms = 1000, .idle_core_mask = 0, .trigger_panic = true}; esp_task_wdt_reconfigure(&c); esp_task_wdt_add(NULL); } while (true) {}
    case 4: after("taskwatchdog"); Serial.println("#interrupt watchdog"); Serial.flush(); noInterrupts(); while (true) {}
    case 5: after("interruptwatchdog"); Serial.println("#abort"); Serial.flush(); abort();
    case 6: after("abort"); Serial.println("#sleep without a way to wake up is not tested"); { esp_err_t e = esp_sleep_enable_ext0_wakeup(GPIO_NUM_5, 1); say("ext0.wrong.pin", "%s", esp_err_to_name(e)); e = esp_sleep_enable_ext1_wakeup(1ULL << 18, ESP_EXT1_WAKEUP_ANY_HIGH); say("ext1.wrong.pin", "%s", esp_err_to_name(e)); } esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_ALL); pinMode(33, INPUT_PULLUP); esp_sleep_enable_ext0_wakeup(GPIO_NUM_33, 0); esp_sleep_enable_timer_wakeup(500000); Serial.println("#deep sleep with two ways"); Serial.flush(); esp_deep_sleep_start();
    default: after("two.ways"); marker = 0; finish();
  }
}
void loop() { delay(1000); }
