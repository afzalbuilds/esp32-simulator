// The usual ways to crash an ESP32. A letter from the Serial Monitor chooses one.
#include <LittleFS.h>
#include <SPIFFS.h>

void useNothing() {
  int *nothing = nullptr;
  *nothing = 5;
}

int divide(int a, int b) {
  return a / b;
}

int deeper(int n) {   // it never comes back
  char text[40];
  snprintf(text, sizeof text, "step %d", n);
  return deeper(n + 1) + strlen(text);
}

void fill(char *text, int length) {
  for (int i = 0; i < length; i++) text[i] = 'x';
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println(esp_reset_reason() == ESP_RST_POWERON ? "Ready" : "Ready again");
}

void loop() {
  switch (Serial.read()) {
    case 'm': useNothing(); break;
    case 'd': Serial.println(divide(10, random(1))); break;
    case 's': Serial.println(deeper(1)); break;
    case 'a': abort(); break;
    case 'f': {
      char *text = (char *)malloc(10);
      strcpy(text, "Hello");
      Serial.println(text);
      free(text);
      free(text);
      break;
    }
    case 'o': {
      char *text = (char *)malloc(10);
      fill(text, 40 + digitalRead(4));   // much more than 10
      Serial.println(text[0]);
      free(text);
      break;
    }
    case 'i': noInterrupts(); while (true) {} break;
    case 'l': Serial.printf("LittleFS: %d\n", LittleFS.begin()); break;
    case 'p': Serial.printf("SPIFFS: %d\n", SPIFFS.begin()); break;
    case 'z': Serial.println(millis() % 0); break;   // the compiler sees it, warns, and puts a stop sign there
  }
  delay(10);
}
