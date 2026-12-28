// The ways out of deep sleep. Not every chip has all of them.
#include <driver/rtc_io.h>

#if ARDUINO_ESP32_DEV              // the pins that parts/boards/change.mjs gives to the wires of circuit.json
const int LOW_PIN = 33, HIGH_PIN = 32;
#elif ARDUINO_ESP32S3_DEV
const int LOW_PIN = 4, HIGH_PIN = 7;
#elif ARDUINO_ESP32C6_DEV
const int LOW_PIN = 6, HIGH_PIN = 0;
#elif ARDUINO_ESP32C3_DEV
const int LOW_PIN = 3, HIGH_PIN = 0;
#elif ARDUINO_XIAO_ESP32C3
const int LOW_PIN = D1, HIGH_PIN = D2;
#elif ARDUINO_XIAO_ESP32S3
const int LOW_PIN = D0, HIGH_PIN = D1;
#elif ARDUINO_NANO_ESP32
const int LOW_PIN = A0, HIGH_PIN = A3;
#else
const int LOW_PIN = D0, HIGH_PIN = D2;
#endif
const gpio_num_t LOW_GPIO = (gpio_num_t)digitalPinToGPIONumber(LOW_PIN), HIGH_GPIO = (gpio_num_t)digitalPinToGPIONumber(HIGH_PIN);   // the functions for the sleep want the GPIO. On most boards that is the same number
RTC_DATA_ATTR int starts = 0;

void setup() {
  Serial.begin(115200);
  pinMode(LOW_PIN, INPUT_PULLUP);
  pinMode(HIGH_PIN, INPUT_PULLDOWN);
  delay(100);
  int why = esp_sleep_get_wakeup_cause();
  Serial.printf("Start %d: %s\n", ++starts, why == ESP_SLEEP_WAKEUP_EXT0 ? "ext0" : why == ESP_SLEEP_WAKEUP_EXT1 ? "ext1" : why == ESP_SLEEP_WAKEUP_GPIO ? "gpio" : why == ESP_SLEEP_WAKEUP_TIMER ? "timer" : "power");
#if SOC_PM_SUPPORT_EXT1_WAKEUP
  if (why == ESP_SLEEP_WAKEUP_EXT1) Serial.printf("ext1 pin %s\n", esp_sleep_get_ext1_wakeup_status() == 1ULL << LOW_GPIO ? "low" : "high");
#endif
#if SOC_GPIO_SUPPORT_DEEPSLEEP_WAKEUP
  if (why == ESP_SLEEP_WAKEUP_GPIO) Serial.printf("gpio pin %s\n", esp_sleep_get_gpio_wakeup_status() == 1ULL << LOW_GPIO ? "low" : "high");
#endif
  while (digitalRead(LOW_PIN) == LOW || digitalRead(HIGH_PIN) == HIGH) delay(5);

  switch (starts) {   // every start tries another way
    case 1: esp_sleep_enable_timer_wakeup(300000); break;
#if CONFIG_IDF_TARGET_ESP32
    case 2: esp_sleep_enable_ext0_wakeup(LOW_GPIO, 0); break;
    default: esp_sleep_enable_ext1_wakeup(1ULL << HIGH_GPIO, ESP_EXT1_WAKEUP_ANY_HIGH);
#elif CONFIG_IDF_TARGET_ESP32S3
    case 2: esp_sleep_enable_ext0_wakeup(HIGH_GPIO, 1); break;
    default: esp_sleep_enable_ext1_wakeup(1ULL << LOW_GPIO, ESP_EXT1_WAKEUP_ANY_LOW);
#elif CONFIG_IDF_TARGET_ESP32C6
    case 2: esp_deep_sleep_enable_gpio_wakeup(1ULL << LOW_GPIO, ESP_GPIO_WAKEUP_GPIO_LOW); break;
    default: esp_sleep_enable_ext1_wakeup_io(1ULL << LOW_GPIO, ESP_EXT1_WAKEUP_ANY_LOW); esp_sleep_enable_ext1_wakeup_io(1ULL << HIGH_GPIO, ESP_EXT1_WAKEUP_ANY_HIGH);
#else
    case 2: esp_deep_sleep_enable_gpio_wakeup(1ULL << LOW_GPIO, ESP_GPIO_WAKEUP_GPIO_LOW); break;
    default: esp_deep_sleep_enable_gpio_wakeup(1ULL << HIGH_GPIO, ESP_GPIO_WAKEUP_GPIO_HIGH);
#endif
  }
#if !CONFIG_IDF_TARGET_ESP32C3
  esp_sleep_pd_config(ESP_PD_DOMAIN_RTC_PERIPH, ESP_PD_OPTION_ON);   // the pull resistors work during the sleep, too
  rtc_gpio_pullup_en(LOW_GPIO);
  rtc_gpio_pulldown_en(HIGH_GPIO);
#endif
  Serial.println("Good night");
  Serial.flush();
  esp_deep_sleep_start();
}

void loop() {}
