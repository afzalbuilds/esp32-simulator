// What a sketch knows about its board. test.json runs it on every board and compares the answers.
#include <SPI.h>
#include <Wire.h>

void setup() {
  Serial.begin(115200);
  Serial.printf("Chip %s, %d core(s), %lu MHz, %lu MB flash, target %s, board %s\n", ESP.getChipModel(), ESP.getChipCores(), (unsigned long)getCpuFrequencyMhz(), (unsigned long)(ESP.getFlashChipSize() >> 20), CONFIG_IDF_TARGET, ARDUINO_BOARD);
  Serial.printf("Pins SDA %d SCL %d, SCK %d MISO %d MOSI %d SS %d, TX %d RX %d, A0 %d, loop on core %d\n", SDA, SCL, SCK, MISO, MOSI, SS, TX, RX, A0, xPortGetCoreID());
#ifdef LED_BUILTIN
  Serial.printf("LED_BUILTIN %d\n", LED_BUILTIN);
  digitalWrite(LED_BUILTIN, LOW);
  pinMode(LED_BUILTIN, OUTPUT);
#else
  Serial.println("No LED_BUILTIN");
#endif
#if ARDUINO_USB_CDC_ON_BOOT   // these boards have names for their pins
  Serial.printf("D0 %d D3 %d D6 %d D7 %d D10 %d\n", D0, D3, D6, D7, D10);
#endif
#if CONFIG_IDF_TARGET_ESP32        // the pins that parts/boards/change.mjs gives to the wires of circuit.json
  const int FIRST = 34, SECOND = 32;
#elif CONFIG_IDF_TARGET_ESP32C3
  const int FIRST = D1, SECOND = D2;
#else
  const int FIRST = D0, SECOND = D1;
#endif
  Serial.printf("PWM with 14 bits %s, with 16 bits %s\n", ledcAttach(SECOND, 500, 14) ? "works" : "does not work", (ledcDetach(SECOND), ledcAttach(SECOND, 500, 16)) ? "works" : "does not work");
  Serial.printf("Slider %d\n", (int)round(analogRead(FIRST) / 409.5));
#if SOC_TOUCH_SENSOR_NUM
  uint32_t rest = touchRead(T4);
  Serial.printf("Touch %s\n", rest > 1000 ? "has big numbers" : "has small numbers");
#else
  Serial.println("No touch");
#endif
  Serial.printf("I2C %s\n", Wire.begin() ? "works" : "does not work");
  pinMode(BOOT_PIN, INPUT_PULLUP);          // the button BOOT, or B on a XIAO
}

void loop() {
  static bool was = false;
  bool down = digitalRead(BOOT_PIN) == LOW;
  if (down != was) Serial.printf("BOOT_PIN %d is %s\n", BOOT_PIN, down ? "LOW" : "HIGH");
  was = down;
  delay(10);
}
