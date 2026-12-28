// The XIAO ESP32C3 is a small board. It can run from a battery for a long time, because it sleeps until somebody rings.
// Its pins have names: D1 is GPIO 3 here, not GPIO 1. So write the names.
const int BELL = D1;    // D0 to D3 can wake this board up
const int LAMP = D10;   // this board has no light of its own for the sketch

RTC_DATA_ATTR int visits = 0;   // stays there while the board sleeps

void setup() {
  Serial.begin(115200);
  pinMode(BELL, INPUT_PULLUP);
  pinMode(LAMP, OUTPUT);

  if (esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_GPIO) {
    visits++;
    digitalWrite(LAMP, HIGH);
    delay(1500);   // the USB socket slept, too: the computer needs a moment to find a real board again
    digitalWrite(LAMP, LOW);
    Serial.printf("Somebody is at the door. Visit number %d\n", visits);
  } else {
    Serial.println("Hello from the XIAO ESP32C3");
  }

  while (digitalRead(BELL) == LOW) delay(10);   // wait until nobody presses any more
  esp_deep_sleep_enable_gpio_wakeup(1ULL << BELL, ESP_GPIO_WAKEUP_GPIO_LOW);
  Serial.println("Good night");
  Serial.flush();
  esp_deep_sleep_start();
}

void loop() {
  // The board never comes here.
}

// A real board that sleeps does not take a new sketch. Hold its button B, press R, let B go, and upload again.
