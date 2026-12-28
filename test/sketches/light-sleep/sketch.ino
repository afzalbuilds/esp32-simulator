// In light sleep the sketch stands still, and then it goes on at the same line. Every chip can do that with the timer and with a pin.
#include <driver/gpio.h>
#include <driver/rtc_io.h>

#if CONFIG_IDF_TARGET_ESP32        // the pin that parts/boards/change.mjs gives to the wire of circuit.json
const int PIN = 33;
#elif CONFIG_IDF_TARGET_ESP32C3
const int PIN = D1;
#elif ARDUINO_NANO_ESP32
const int PIN = A0;
#else
const int PIN = D0;
#endif
const gpio_num_t BUTTON = (gpio_num_t)digitalPinToGPIONumber(PIN);   // the functions for the sleep want the GPIO. On most boards that is the same number

void sleep(const char *how, esp_sleep_source_t reason) {
  Serial.printf("Sleep: %s\n", how);
  Serial.flush();
  uint32_t t = millis();
  esp_err_t answer = esp_light_sleep_start();
  t = millis() - t;
  delay(300);   // the USB port of a real board needs a moment to come back
  Serial.printf("Awake: %s, %s, %lu ms\n", esp_err_to_name(answer), esp_sleep_get_wakeup_cause() == reason ? how : "another reason", (unsigned long)t);
  esp_sleep_disable_wakeup_source(ESP_SLEEP_WAKEUP_ALL);
#if SOC_PM_SUPPORT_EXT1_WAKEUP
  if (reason == ESP_SLEEP_WAKEUP_EXT1) { rtc_gpio_deinit(BUTTON); pinMode(PIN, INPUT_PULLUP); }   // the chip took the pin for the sleep, and digitalRead() gives LOW until it is back
#endif
  while (digitalRead(PIN) == LOW) delay(5);
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN, INPUT_PULLUP);
  delay(200);

  esp_sleep_enable_timer_wakeup(1500000);   // longer than a second: ESP-IDF sets a watchdog to one second, and it must wait during the sleep
  uint32_t t = millis();
  sleep("timer", ESP_SLEEP_WAKEUP_TIMER);
  t = millis() - t;
  Serial.println(t >= 1700 && t < 2100 ? "millis() went on" : "millis() is wrong");

  gpio_wakeup_enable(BUTTON, GPIO_INTR_LOW_LEVEL);
  esp_sleep_enable_gpio_wakeup();
  sleep("gpio", ESP_SLEEP_WAKEUP_GPIO);
  gpio_wakeup_disable(BUTTON);

#if SOC_PM_SUPPORT_EXT1_WAKEUP   // not the ESP32-C3
#if CONFIG_IDF_TARGET_ESP32
  esp_sleep_enable_ext1_wakeup(1ULL << BUTTON, ESP_EXT1_WAKEUP_ALL_LOW);
#else
  esp_sleep_enable_ext1_wakeup(1ULL << BUTTON, ESP_EXT1_WAKEUP_ANY_LOW);
#endif
  esp_sleep_pd_config(ESP_PD_DOMAIN_RTC_PERIPH, ESP_PD_OPTION_ON);   // the pull-up works during the sleep, too
  rtc_gpio_pullup_en(BUTTON);
  sleep("ext1", ESP_SLEEP_WAKEUP_EXT1);
#endif
  Serial.println("End");
}

void loop() { delay(100); }
