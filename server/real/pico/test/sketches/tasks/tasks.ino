// FreeRTOS, which is a part of the Arduino package: two tasks that count, one of them only on the second core. And an interrupt that has to wait
#include <FreeRTOS.h>
#include <task.h>
#include <hardware/irq.h>
volatile int fast = 0, slow = 0, core = 0, heard = 0;
void hear() { heard++; }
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
  if (c == 'i') {   // inside of a critical section, no usual interrupt may come. It comes directly after it. delayMicroseconds() would sleep there for ever, on a real board too: it waits for an interrupt
    static int n = -1;
    if (n < 0) { n = user_irq_claim_unused(true); irq_set_exclusive_handler(n, hear); irq_set_enabled(n, true); }
    heard = 0;
    taskENTER_CRITICAL(); irq_set_pending(n); busy_wait_us(50); int inside = heard; taskEXIT_CRITICAL();
    delay(2); Serial.printf("interrupt %d %d level %d\n", inside, heard, irq_get_priority(n));
  }
  if (c == 'r') rp2040.reboot();
  delay(1);
}
