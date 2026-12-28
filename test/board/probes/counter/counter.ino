// A pin that the sketch writes and reads at the same time: interrupts and the pulse counter must not miss one edge, whatever the pin did before.
#include "probe.h"
#include <driver/gpio.h>
#include <driver/pulse_cnt.h>
static volatile uint32_t rises = 0;
static void IRAM_ATTR rise() { rises++; }
static pcnt_unit_handle_t unit; static pcnt_channel_handle_t channel;
static void listen(int pin) {
  pcnt_unit_config_t uc = {}; uc.low_limit = -30000; uc.high_limit = 30000; pcnt_chan_config_t cc = {}; cc.edge_gpio_num = pin; cc.level_gpio_num = -1;
  pcnt_new_unit(&uc, &unit); pcnt_new_channel(unit, &cc, &channel);
  pcnt_channel_set_edge_action(channel, PCNT_CHANNEL_EDGE_ACTION_INCREASE, PCNT_CHANNEL_EDGE_ACTION_HOLD);
  pcnt_unit_enable(unit); pcnt_unit_clear_count(unit); pcnt_unit_start(unit);
}
static int counted() { int n = 0; pcnt_unit_get_count(unit, &n); pcnt_unit_stop(unit); pcnt_unit_disable(unit); pcnt_del_channel(channel); pcnt_del_unit(unit); return n; }
static int missed(void (*before)()) {
  int bad = 0;
  for (int round = 0; round < 100; round++) {
    before(); listen(PIN_A); gpio_set_direction((gpio_num_t)PIN_A, GPIO_MODE_INPUT_OUTPUT);
    for (int i = 0; i < 70; i++) { gpio_set_level((gpio_num_t)PIN_A, 1); delayMicroseconds(5); gpio_set_level((gpio_num_t)PIN_A, 0); delayMicroseconds(5); }
    if (counted() != 70) bad++;
  }
  return bad;
}
void setup() {
  begin();
  num("after.input", missed([] { pinMode(PIN_A, INPUT); }));
  num("after.reset", missed([] { gpio_reset_pin((gpio_num_t)PIN_A); }));
  num("after.pwm", missed([] { ledcAttach(PIN_A, 5000, 8); ledcWrite(PIN_A, 100); ledcDetach(PIN_A); }));
  num("after.sigma", missed([] { sigmaDeltaAttach(PIN_A, 312500); sigmaDeltaDetach(PIN_A); }));
  // The pin has a PWM signal of its own.
  for (uint32_t hz : {100, 1000, 5000, 20000}) {
    char name[30]; ledcAttach(PIN_B, hz, 8); ledcWrite(PIN_B, 64); gpio_input_enable((gpio_num_t)PIN_B); delay(20);
    listen(PIN_B); delay(200); snprintf(name, sizeof name, "pwm.counted.%lu", (unsigned long)hz); num(name, counted());
    if (hz <= 5000) { rises = 0; attachInterrupt(PIN_B, rise, RISING); delay(200); detachInterrupt(PIN_B); snprintf(name, sizeof name, "pwm.rises.%lu", (unsigned long)hz); num(name, rises); }
    int on = 0; for (int i = 0; i < 5000; i++) { on += gpio_get_level((gpio_num_t)PIN_B); delayMicroseconds(7); } snprintf(name, sizeof name, "pwm.high.%lu", (unsigned long)hz); num(name, on / 50.0, 0);
    ledcDetach(PIN_B);
  }
  finish();
}
void loop() { delay(1000); }
