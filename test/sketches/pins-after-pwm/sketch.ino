// PWM takes a pin away from digitalWrite(), and analogRead() takes its resistor. Only pinMode() brings them back. WATCH is connected with PIN and shows its level.
#include <driver/gpio.h>
#if ARDUINO_XIAO_ESP32C3           // the pins that parts/boards/change.mjs gives to the wire of circuit.json, and a free one for analog values
const int PIN = D2, WATCH = D3, FREE = D1;
#elif ARDUINO_XIAO_ESP32S3
const int PIN = D3, WATCH = D4, FREE = D1;
#elif ARDUINO_XIAO_ESP32C6
const int PIN = D3, WATCH = D0, FREE = D1;
#elif ARDUINO_NANO_ESP32
const int PIN = D4, WATCH = D5, FREE = A1;
#else
const int PIN = 4, WATCH = 5, FREE = 32;
#endif

void show(const char *what) {
  delay(20);
  Serial.printf("%s: %s\n", what, digitalRead(WATCH) ? "HIGH" : "LOW");
}

void setup() {
  Serial.begin(115200);
  pinMode(WATCH, INPUT);
  pinMode(PIN, OUTPUT);
  digitalWrite(PIN, HIGH);
  show("1 digitalWrite HIGH");
  analogWrite(PIN, 0);
  show("2 analogWrite 0");
  digitalWrite(PIN, HIGH);
  show("3 digitalWrite HIGH after PWM");
  delay(700);
  pinMode(PIN, OUTPUT);
  show("4 pinMode");
  digitalWrite(PIN, LOW);
  show("5 digitalWrite LOW");

  ledcAttach(PIN, 1000, 8);
  ledcWrite(PIN, 255);
  show("6 ledcWrite 255");
  gpio_set_level((gpio_num_t)digitalPinToGPIONumber(PIN), 0);
  show("7 gpio_set_level 0");
  ledcDetach(PIN);
  show("8 ledcDetach");
  digitalWrite(PIN, HIGH);
  show("9 digitalWrite HIGH after ledcDetach");
  pinMode(PIN, OUTPUT);
  digitalWrite(PIN, HIGH);
  show("10 pinMode and digitalWrite HIGH");

  tone(PIN, 1000);
  delay(30);
  noTone(PIN);
  show("11 noTone");
  digitalWrite(PIN, LOW);
  show("12 digitalWrite LOW after noTone");
  pinMode(PIN, OUTPUT);
  digitalWrite(PIN, LOW);
  show("13 pinMode and digitalWrite LOW");

  pinMode(FREE, INPUT_PULLUP);
  delay(5);
  Serial.printf("Resistor on: %d\n", digitalRead(FREE));
  analogRead(FREE);
  delay(5);
  Serial.printf("After analogRead: %d\n", digitalRead(FREE));
  pinMode(FREE, INPUT_PULLUP);
  delay(5);
  Serial.printf("After pinMode: %d\n", digitalRead(FREE));
}

void loop() { delay(100); }
