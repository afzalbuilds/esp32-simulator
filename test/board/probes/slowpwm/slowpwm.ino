// PWM with one turn per second. The driver waits for the end of a turn, and it does that with the interrupts off.
#include "probe.h"
RTC_NOINIT_ATTR uint32_t marker;
void setup() {
  if (esp_reset_reason() != ESP_RST_POWERON && marker == 0x5AFE9ABC) { marker = 0; Serial.begin(115200); delay(50); Serial.printf("\n=restart.reason %d\n", esp_reset_reason()); finish(); return; }
  begin(); marker = 0x5AFE9ABC; num("attach", ledcAttach(PIN_C, 1, 20)); num("write", ledcWrite(PIN_C, 1)); num("freq", ledcReadFreq(PIN_C)); uint32_t t = millis(); num("write.again", ledcWrite(PIN_C, 500000)); num("write.ms", millis() - t); num("detach", ledcDetach(PIN_C)); num("low.bits", ledcAttach(PIN_C, 1, 10)); marker = 0; finish();
}
void loop() { delay(1000); }
