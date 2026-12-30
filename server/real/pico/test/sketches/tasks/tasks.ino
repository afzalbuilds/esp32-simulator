// FreeRTOS, which is a part of the Arduino package: two tasks that count, one of them only on the second core
#include <FreeRTOS.h>
#include <task.h>
volatile int fast = 0, slow = 0, core = 0;
void one(void*) { for (;;) { fast++; vTaskDelay(pdMS_TO_TICKS(10)); } }
void two(void*) { for (;;) { slow++; core = rp2040.cpuid(); vTaskDelay(pdMS_TO_TICKS(25)); } }
void setup() {
  Serial.begin(115200);
  while (!Serial) delay(10);
  xTaskCreate(one, "one", 512, 0, 1, 0);
  TaskHandle_t second; xTaskCreate(two, "two", 512, 0, 1, &second); vTaskCoreAffinitySet(second, 2);
  Serial.println("ready");
}
void loop() {
  int c = Serial.read();
  if (c == 't') { int a = fast, b = slow; delay(500); Serial.printf("tasks %d %d on %d\n", fast - a, slow - b, core); }
  if (c == 'r') rp2040.reboot();
  delay(1);
}
