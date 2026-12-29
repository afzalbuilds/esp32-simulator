// Sending needs its time on every chip: 8 bytes with 9600 baud need 8333 microseconds, and flush() waits for them.
bool good(uint32_t time, uint32_t right) { return time > right * 9 / 10 && time < right * 15 / 10; }

void test(int port, HardwareSerial &serial, int rx, int tx) {
  serial.begin(9600, SERIAL_8N1, rx, tx);
  delay(5);
  uint32_t start = micros();
  serial.write((const uint8_t *)"12345678", 8);
  uint32_t written = micros() - start;
  serial.flush();
  uint32_t all = micros() - start;
  Serial.printf("Port %d: write %s, flush %s\n", port, written < 3000 ? "comes back at once" : "waits", good(all, 8333) ? "waits" : String(all).c_str());

  // More than the buffer of the chip: write() waits until the rest fits. The small port of the ESP32-C6 has 16 bytes, the others 128.
  static uint8_t much[200];
  start = micros();
  serial.write(much, sizeof(much));
  written = micros() - start;
  serial.flush();
  all = micros() - start;
  Serial.printf("Port %d: 200 bytes %s, write %s\n", port, good(all, 208333) ? "good" : String(all).c_str(), written > 50000 ? "waits" : "comes back too early");
  serial.end();
}

void setup() {
  Serial.begin(115200);
  delay(200);
#if CONFIG_IDF_TARGET_ESP32
  test(1, Serial1, 25, 26);
  test(2, Serial2, 16, 17);
#elif CONFIG_IDF_TARGET_ESP32S3
  test(1, Serial1, 4, 5);
  test(2, Serial2, 6, 7);
#elif CONFIG_IDF_TARGET_ESP32C6
  test(1, Serial1, 18, 19);
  test(2, Serial2, 4, 5);
#else
  test(1, Serial1, 4, 5);
#endif
  Serial.println("End");
}

void loop() {}
