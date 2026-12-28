// A finger calls a function of the sketch, and it wakes the board from light sleep and from deep sleep.
const int PAD = 4;                   // on the XIAO ESP32S3, this is D3
#if CONFIG_IDF_TARGET_ESP32
const touch_value_t LIMIT = 1000;    // on the first ESP32: a value below this is a finger
#else
const touch_value_t LIMIT = 10000;   // on the ESP32-S3: so much more than without a finger
#endif
RTC_DATA_ATTR int starts = 0;
volatile int changes = 0;
int seen = 0;

void changed() { changes = changes + 1; }

const char *reason() { return esp_sleep_get_wakeup_cause() == ESP_SLEEP_WAKEUP_TOUCHPAD ? "touch" : "no touch"; }

void setup() {
  Serial.begin(115200);
  delay(100);
  Serial.printf("Start %d: %s\n", ++starts, reason());
  touchAttachInterrupt(PAD, changed, LIMIT);
  Serial.println("Ready");
}

void loop() {
  if (seen != changes) {
    seen = changes;
    Serial.println(touchInterruptGetLastStatus(PAD) ? "Finger" : "No finger");
  }
  int key = Serial.read();
  if (key == 'l' || key == 'd') {
    touchDetachInterrupt(PAD);
    touchSleepWakeUpEnable(PAD, LIMIT);
    Serial.println(key == 'l' ? "Light sleep" : "Deep sleep");
    Serial.flush();
    if (key == 'd') esp_deep_sleep_start();
    esp_light_sleep_start();
    delay(300);   // the USB port of a real board needs a moment to come back
    Serial.printf("Awake: %s\n", reason());
  }
  delay(10);
}
