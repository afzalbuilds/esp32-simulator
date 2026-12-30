// FreeRTOS: a task that waits for another one, and a task with a light
#include <Arduino_FreeRTOS.h>
QueueHandle_t box;
void sender(void *) { for (int n = 1; ; n++) { xQueueSend(box, &n, portMAX_DELAY); vTaskDelay(pdMS_TO_TICKS(200)); } }
void reader(void *) { int n; for (;;) if (xQueueReceive(box, &n, portMAX_DELAY)) { Serial.print("got "); Serial.print(n); Serial.print(" at "); Serial.println(millis()); } }
void light(void *) { for (;;) { digitalWrite(4, !digitalRead(4)); vTaskDelay(pdMS_TO_TICKS(100)); } }

void setup() {
  Serial.begin(115200); delay(1000); pinMode(4, OUTPUT);
  box = xQueueCreate(4, sizeof(int));
  xTaskCreate(sender, "sender", 256, NULL, 1, NULL); xTaskCreate(light, "light", 128, NULL, 1, NULL); xTaskCreate(reader, "reader", 256, NULL, 2, NULL);
  Serial.println("ready"); vTaskStartScheduler();
}
void loop() {}
