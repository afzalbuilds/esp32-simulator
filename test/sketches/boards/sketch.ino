// What a sketch knows about its board. test.json runs it on every board and compares the answers.
#include <SPI.h>
#include <Wire.h>

void setup() {
#if ARDUINO_ESP32_2432S028R        // it has only names for the pins that lead somewhere
  const int A0 = A6, T4 = T7;
#endif
  Serial.begin(115200);
  Serial.printf("Chip %s, %d core(s), %lu MHz, %lu MB flash, target %s, board %s\n", ESP.getChipModel(), ESP.getChipCores(), (unsigned long)getCpuFrequencyMhz(), (unsigned long)(ESP.getFlashChipSize() >> 20), CONFIG_IDF_TARGET, ARDUINO_BOARD);
  Serial.printf("Pins SDA %d SCL %d, SCK %d MISO %d MOSI %d SS %d, TX %d RX %d, A0 %d, loop on core %d\n", SDA, SCL, SCK, MISO, MOSI, SS, TX, RX, A0, xPortGetCoreID());
#ifdef LED_BUILTIN
  Serial.printf("LED_BUILTIN %d\n", LED_BUILTIN);
#elif ARDUINO_NANO_ESP32           // #ifdef does not find it, but the name is there
  Serial.printf("LED_BUILTIN %d, and it is no macro\n", LED_BUILTIN);
#else
  Serial.println("No LED_BUILTIN");
#endif
#if defined(LED_BUILTIN) || ARDUINO_NANO_ESP32
  digitalWrite(LED_BUILTIN, LOW);
  pinMode(LED_BUILTIN, OUTPUT);
#endif
#ifdef RGB_BUILTIN
  Serial.printf("RGB_BUILTIN %d\n", RGB_BUILTIN);
#endif
#if ARDUINO_XIAO_ESP32C3 || ARDUINO_XIAO_ESP32S3 || ARDUINO_XIAO_ESP32C6 || ARDUINO_NANO_ESP32   // these boards have names for their pins
  Serial.printf("D0 %d D3 %d D6 %d D7 %d D10 %d\n", D0, D3, D6, D7, D10);
#endif
#if ARDUINO_ESP32_DEV              // FIRST: the pin that parts/boards/change.mjs gives to the wire of circuit.json. SECOND: a free one
  const int FIRST = 34, SECOND = 32;
#elif ARDUINO_ESP32_2432S028R
  const int FIRST = 35, SECOND = 22;
#elif ARDUINO_ESP32S3_DEV
  const int FIRST = 5, SECOND = 4;
#elif ARDUINO_ESP32C6_DEV
  const int FIRST = 6, SECOND = 4;
#elif ARDUINO_XIAO_ESP32C3
  const int FIRST = D1, SECOND = D2;
#elif ARDUINO_NANO_ESP32
  const int FIRST = A0, SECOND = D2;
#elif CONFIG_IDF_TARGET_ESP32C3
  const int FIRST = 3, SECOND = 4;
#else
  const int FIRST = D0, SECOND = D1;
#endif
  pinMode(SECOND, INPUT);            // nothing is connected there
  int nothing = digitalRead(SECOND);
  pinMode(SECOND, INPUT_PULLUP);
  int up = digitalRead(SECOND);
  pinMode(SECOND, INPUT);
  Serial.printf("A free pin is %d, with INPUT_PULLUP %d, and then %d\n", nothing, up, digitalRead(SECOND));
  bool bits14 = ledcAttach(SECOND, 500, 14); ledcDetach(SECOND); bool bits16 = ledcAttach(SECOND, 500, 16);
  Serial.printf("PWM with 14 bits %s, with 16 bits %s\n", bits14 ? "works" : "does not work", bits16 ? "works" : "does not work");
  Serial.printf("Slider %d\n", (int)round(analogRead(FIRST) / 409.5));
#if SOC_TOUCH_SENSOR_NUM
#if ARDUINO_NANO_ESP32             // it has no names like T4
  const int T4 = A1;
#endif
  uint32_t rest = touchRead(T4);
  Serial.printf("Touch %s\n", rest > 10000 ? "has big numbers" : "has small numbers");
#else
  Serial.println("No touch");
#endif
  Serial.printf("I2C %s\n", Wire.begin() ? "works" : "does not work");
#if !ARDUINO_NANO_ESP32            // it has no such button
  pinMode(BOOT_PIN, INPUT_PULLUP);          // the button BOOT, or B on a XIAO
#endif
}

void loop() {
#if !ARDUINO_NANO_ESP32
  static bool was = false;
  bool down = digitalRead(BOOT_PIN) == LOW;
  if (down != was) Serial.printf("BOOT_PIN %d is %s\n", BOOT_PIN, down ? "LOW" : "HIGH");
  was = down;
#endif
  delay(10);
}
