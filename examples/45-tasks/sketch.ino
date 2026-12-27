// The ESP32 has two processor cores, and the system FreeRTOS shares their time between tasks.
// A queue brings messages from one task to another one.
const int BUTTON = 4, LAMP = 18;
QueueHandle_t speeds;

void watchButton(void *) {
  int pause = 400;
  bool before = HIGH;
  for (;;) {   // a task never ends
    bool now = digitalRead(BUTTON);
    if (now == LOW && before == HIGH) {
      pause = pause > 100 ? pause / 2 : 400;
      xQueueSend(speeds, &pause, portMAX_DELAY);
    }
    before = now;
    vTaskDelay(pdMS_TO_TICKS(20));   // time for the other tasks
  }
}

void blink(void *) {
  int pause = 400;
  for (;;) {
    if (xQueueReceive(speeds, &pause, 0)) Serial.printf("Pause %d ms, core %d\n", pause, xPortGetCoreID());
    digitalWrite(LAMP, !digitalRead(LAMP));
    vTaskDelay(pdMS_TO_TICKS(pause));
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LAMP, OUTPUT);
  speeds = xQueueCreate(5, sizeof(int));
  xTaskCreatePinnedToCore(watchButton, "button", 4096, NULL, 2, NULL, 0);   // on core 0
  xTaskCreatePinnedToCore(blink, "blink", 4096, NULL, 1, NULL, 1);          // on core 1
  Serial.println("Both tasks are running");
}

void loop() {
  Serial.printf("loop() also works, since %lu s\n", millis() / 1000);
  delay(5000);
}
