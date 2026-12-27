// In deep sleep the ESP32 needs almost no current. Then it starts again from the beginning.
// It forgets everything, except variables with RTC_DATA_ATTR.
#include <driver/rtc_io.h>

const gpio_num_t BUTTON = GPIO_NUM_33;   // these pins can wake the board: 0, 2, 4, 12 to 15, 25 to 27, 32 to 39
RTC_DATA_ATTR int starts = 0;

void setup() {
  Serial.begin(115200);
  starts++;
  Serial.printf("Start number %d: ", starts);
  switch (esp_sleep_get_wakeup_cause()) {
    case ESP_SLEEP_WAKEUP_TIMER: Serial.println("the timer woke me up"); break;
    case ESP_SLEEP_WAKEUP_EXT0: Serial.println("the button woke me up"); break;
    default: Serial.println("power on"); break;
  }

  delay(1000);   // here the board would measure something and send it

  esp_sleep_enable_timer_wakeup(5 * 1000000ULL);   // microseconds
  esp_sleep_enable_ext0_wakeup(BUTTON, 0);         // LOW wakes it up
  rtc_gpio_pullup_en(BUTTON);                      // the pull-up for the time of the sleep
  Serial.println("Good night");
  Serial.flush();
  esp_deep_sleep_start();
}

void loop() {
  // The board never comes here.
}
