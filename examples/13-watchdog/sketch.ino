// The watchdog restarts the board when the sketch hangs.
#include <esp_task_wdt.h>

const int FREEZE = 18;

void setup() {
  Serial.begin(115200);
  pinMode(FREEZE, INPUT_PULLUP);
  if (esp_reset_reason() == ESP_RST_TASK_WDT) {
    Serial.println("The watchdog restarted the board");
  }

  esp_task_wdt_config_t config = {
    .timeout_ms = 4000, .idle_core_mask = 0, .trigger_panic = true
  };
  esp_task_wdt_reconfigure(&config);
  esp_task_wdt_add(NULL);     // watch this task
  Serial.println("Ready");
}

void loop() {
  esp_task_wdt_reset();       // "I am still alive"
  if (digitalRead(FREEZE) == LOW) {
    Serial.println("Now the sketch hangs");
    while (true) {}
  }
  delay(10);
}
