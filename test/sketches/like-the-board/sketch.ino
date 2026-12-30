// Things that are easy to get wrong in a simulator. The answers were measured on a real ESP32 DevKit V1 (version 3.3.7 of the core), see test/board.
#include <LittleFS.h>
#include <Preferences.h>
#include <driver/gpio.h>
#include <driver/pulse_cnt.h>

bool close(long is, long want, long by) { return labs(is - want) <= by; }

void setup() {
  String fresh;   // nobody called pinMode() yet
  for (int pin : {0, 2, 4, 5, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 26, 27, 32, 33}) if (digitalRead(pin)) fresh += String(pin) + " ";
  Serial.begin(115200);
  delay(300);
  Serial.printf("HIGH at the start: %s\n", fresh.c_str());

  // GPIO 25 is connected to GPIO 34. The converter of the ESP32 is not straight.
  const int volts[] = {0, 8, 64, 128, 192, 224, 255}, real[] = {13, 126, 934, 1885, 2816, 3415, 4095}, by[] = {30, 130, 130, 130, 130, 200, 0};
  for (int i = 0; i < 7; i++) {
    dacWrite(25, volts[i]);
    delay(100);
    int number = analogRead(34);
    Serial.printf("analog %d: %s\n", volts[i], close(number, real[i], by[i]) ? "right" : String(number).c_str());
  }
  analogSetPinAttenuation(34, ADC_0db);
  dacWrite(25, 64);
  delay(100);
  Serial.printf("0 dB: %s\n", close(analogRead(34), 3510, 400) ? "right" : String(analogRead(34)).c_str());
  dacDisable(25);

  Preferences p;
  p.begin("measured");
  p.clear();
  size_t new16 = p.putInt("1234567890123456", 7), new15 = p.putInt("123456789012345", 7), same16 = p.putInt("1234567890123456", 7), other16 = p.putInt("1234567890123456", 8);
  Serial.printf("keys: %u %u %u %u %d %d %u\n", new16, new15, same16, other16, p.getInt("1234567890123456"), p.isKey("1234567890123456"), p.putInt("with space", 5));
  p.end();
  p.begin("measured");
  Serial.printf("key with a space: %d\n", p.getInt("with space"));
  p.end();

  LittleFS.begin(true);
  LittleFS.format();
  size_t empty = LittleFS.usedBytes();
  File f = LittleFS.open("/a.txt", "w");
  for (int i = 0; i < 513; i++) f.write('x');
  size_t open = f.size();
  f.close();
  size_t one = LittleFS.usedBytes();
  LittleFS.mkdir("/d");
  Serial.printf("files: %u %u %u %u\n", empty, open, one, LittleFS.usedBytes());

  Serial.printf("speed: %lu\n", Serial.baudRate());
  bool slow = sigmaDeltaAttach(18, 100000), fast = sigmaDeltaAttach(18, 312500); Serial.printf("sigma-delta: %d %d\n", slow, fast);
  sigmaDeltaDetach(18);

  // A pin reads its own PWM, and the pulse counter counts what the sketch writes.
  ledcAttach(19, 1000, 10);
  ledcWrite(19, 256);
  gpio_input_enable(GPIO_NUM_19);
  delay(20);
  Serial.printf("own PWM: %s %s\n", close(pulseIn(19, HIGH, 100000), 250, 3) ? "right" : "wrong", close(pulseIn(19, LOW, 100000), 750, 3) ? "right" : "wrong");
  ledcDetach(19);
  pcnt_unit_handle_t unit;
  pcnt_channel_handle_t channel;
  pcnt_unit_config_t u = {};
  pcnt_chan_config_t c = {};
  u.low_limit = -1000; u.high_limit = 1000;
  c.edge_gpio_num = 21; c.level_gpio_num = -1;
  pcnt_new_unit(&u, &unit);
  pcnt_new_channel(unit, &c, &channel);
  pcnt_channel_set_edge_action(channel, PCNT_CHANNEL_EDGE_ACTION_INCREASE, PCNT_CHANNEL_EDGE_ACTION_HOLD);
  pcnt_unit_enable(unit);
  pcnt_unit_clear_count(unit);
  pcnt_unit_start(unit);
  gpio_set_direction(GPIO_NUM_21, GPIO_MODE_INPUT_OUTPUT);
  for (int i = 0; i < 70; i++) { gpio_set_level(GPIO_NUM_21, 1); delayMicroseconds(5); gpio_set_level(GPIO_NUM_21, 0); delayMicroseconds(5); }
  int count = 0;
  pcnt_unit_get_count(unit, &count);
  Serial.printf("counted: %d\n", count);

  pinMode(22, INPUT);
  Serial.printf("free pin: %d\n", digitalRead(22));
  int total = 5;
  Serial.println("now a mistake");
  delay(50);
  Serial.println(total / digitalRead(22));
}

void loop() {}
