// The pulse counter of the chip counts the four changes of every step of a rotary knob, while the sketch sleeps.
#include <driver/pulse_cnt.h>

const int CLK = 25, DT = 33, SW = 32;
pcnt_unit_handle_t unit;
QueueHandle_t reached;

bool onReach(pcnt_unit_handle_t u, const pcnt_watch_event_data_t *data, void *user) {
  BaseType_t woken = pdFALSE;
  xQueueSendFromISR((QueueHandle_t)user, data, &woken);
  return woken == pdTRUE;
}

void setup() {
  Serial.begin(115200);
  pinMode(SW, INPUT_PULLUP);
  reached = xQueueCreate(10, sizeof(pcnt_watch_event_data_t));

  pcnt_unit_config_t config = {};
  config.low_limit = -20;
  config.high_limit = 20;
  config.flags.accum_count = true;
  ESP_ERROR_CHECK(pcnt_new_unit(&config, &unit));
  pcnt_glitch_filter_config_t filter = {};
  filter.max_glitch_ns = 1000;
  ESP_ERROR_CHECK(pcnt_unit_set_glitch_filter(unit, &filter));

  pcnt_chan_config_t a = {}, b = {};
  a.edge_gpio_num = CLK; a.level_gpio_num = DT;
  b.edge_gpio_num = DT; b.level_gpio_num = CLK;
  pcnt_channel_handle_t channelA, channelB;
  ESP_ERROR_CHECK(pcnt_new_channel(unit, &a, &channelA));
  ESP_ERROR_CHECK(pcnt_new_channel(unit, &b, &channelB));
  pcnt_channel_set_edge_action(channelA, PCNT_CHANNEL_EDGE_ACTION_DECREASE, PCNT_CHANNEL_EDGE_ACTION_INCREASE);
  pcnt_channel_set_level_action(channelA, PCNT_CHANNEL_LEVEL_ACTION_KEEP, PCNT_CHANNEL_LEVEL_ACTION_INVERSE);
  pcnt_channel_set_edge_action(channelB, PCNT_CHANNEL_EDGE_ACTION_INCREASE, PCNT_CHANNEL_EDGE_ACTION_DECREASE);
  pcnt_channel_set_level_action(channelB, PCNT_CHANNEL_LEVEL_ACTION_KEEP, PCNT_CHANNEL_LEVEL_ACTION_INVERSE);

  for (int value : {-20, 0, 10, 20}) ESP_ERROR_CHECK(pcnt_unit_add_watch_point(unit, value));
  pcnt_event_callbacks_t callbacks = {};
  callbacks.on_reach = onReach;
  ESP_ERROR_CHECK(pcnt_unit_register_event_callbacks(unit, &callbacks, reached));
  esp_err_t tooEarly = pcnt_unit_start(unit);   // 259 is ESP_ERR_INVALID_STATE
  int first = pcnt_unit_enable(unit), second = pcnt_unit_clear_count(unit);
  ESP_ERROR_CHECK(pcnt_unit_start(unit));
  Serial.printf("Ready: %d %d %d\n", first, second, tooEarly);
}

void loop() {
  static int before = 0;
  delay(400);
  pcnt_watch_event_data_t data;
  while (xQueueReceive(reached, &data, 0)) Serial.printf("Reached %d (%d %d)\n", data.watch_point_value, data.zero_cross_mode == PCNT_UNIT_ZERO_CROSS_NEG_ZERO, data.zero_cross_mode == PCNT_UNIT_ZERO_CROSS_POS_ZERO);
  if (digitalRead(SW) == LOW) pcnt_unit_clear_count(unit);
  int count = 0;
  pcnt_unit_get_count(unit, &count);
  if (count != before) Serial.printf("Count %d\n", count);
  before = count;
}
