// What the board says when a sketch makes a usual mistake.
#include "probe.h"
RTC_NOINIT_ATTR uint32_t marker, step_;
struct Lamp { virtual void on() { Serial.println("on"); } int pin; }; static int deep(int n) { volatile char fill[64]; fill[0] = n; return deep(n + 1) + fill[0]; }
void small(void *) { volatile char a[3000]; for (int i = 0; i < 3000; i++) a[i] = i; Serial.println(a[5]); vTaskDelete(NULL); }
void ends(void *) { delay(10); }
void setup() {
  if (marker != 0x5AFE5678 || step_ > 30) { marker = 0x5AFE5678; step_ = 0; }
  if (!step_) begin(); else { Serial.begin(115200); delay(50); Serial.println(); char n[30]; snprintf(n, sizeof n, "reason.%d", (int)step_); num(n, esp_reset_reason()); }
  step_++; Serial.printf("#mistake %d\n", (int)step_); Serial.flush(); volatile int zero = 0; volatile int *bad = nullptr;
  switch (step_) {
    case 1: *bad = 1; break;
    case 2: Serial.println(*bad); break;
    case 3: Serial.println(10 / zero); break;
    case 4: { Lamp *l = nullptr; l->on(); break; }
    case 5: { void (*f)() = nullptr; f(); break; }
    case 6: Serial.println(deep(1)); break;
    case 7: xTaskCreate(small, "small", 1500, NULL, 1, NULL); delay(500); break;
    case 8: xTaskCreate(ends, "ends", 3000, NULL, 1, NULL); delay(500); break;
    case 9: { char *a = (char *)malloc(20); for (int i = 0; i < 60; i++) a[i] = 'x'; free(a); delay(100); break; }
    case 10: { void *a = malloc(20); free(a); free(a); delay(100); break; }
    case 11: assert(zero == 1); break;
    case 12: ESP_ERROR_CHECK(ESP_ERR_NO_MEM); break;
    case 13: Serial.printf("%s\n", (const char *)nullptr); break;
    case 14: { volatile int *odd = (int *)0x3ffb0001; *odd = 5; Serial.printf("=unaligned %d\n", *odd == 5); marker = 0; Serial.println("=crash.14 survives"); finish(); return; }
  }
  Serial.printf("=crash.%d survives\n", (int)step_); Serial.flush(); ESP.restart();
}
void loop() { delay(1000); }
