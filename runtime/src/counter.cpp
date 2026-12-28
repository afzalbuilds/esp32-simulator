// The pulse counter of the chip (PCNT): 8 units (the newer chips have 4, or none) with 2 channels each. It counts when a change of a pin arrives,
// and it does not need the sketch for that. Only its messages run in the sketch, like other interrupts.
#include <algorithm>
#include <mutex>
#include <vector>

#include "../include/Arduino.h"
#include "../include/driver/pulse_cnt.h"
#include "sim.h"
#include "tasks.h"

using namespace sim;

struct pcnt_chan_t {
  pcnt_unit_t *unit = nullptr;
  pcnt_chan_config_t c = {};
  int last = -1;   // the level of the edge pin
  uint64_t seen = 0;   // the pulses of an own PWM are counted until this time
  pcnt_channel_edge_action_t rise = PCNT_CHANNEL_EDGE_ACTION_HOLD, fall = PCNT_CHANNEL_EDGE_ACTION_HOLD;
  pcnt_channel_level_action_t high = PCNT_CHANNEL_LEVEL_ACTION_KEEP, low = PCNT_CHANNEL_LEVEL_ACTION_KEEP;
};
struct pcnt_unit_t {
  pcnt_unit_config_t c = {};
  int count = 0, sum = 0;
  bool enabled = false, running = false;
  std::vector<int> watch;
  pcnt_watch_cb_t reached = nullptr;
  void *user = nullptr;
  std::vector<pcnt_chan_t *> channels;
};
static std::mutex mutex;
static std::vector<pcnt_unit_t *> units;
#define ALONE std::lock_guard<std::mutex> lock(mutex)

static int levelOf(int pin, bool invert, bool fixed) {
  int v = pin < 0 ? fixed ? kHigh : kLow : (pins[pin].mode & 2) && !(pins[pin].mode & OPEN_DRAIN) ? (pins[pin].output ? kHigh : kLow) : pins[pin].input.load();
  if (pin >= 0) pulsesRead(pin, &v);
  return (v == kHigh) ^ invert;   // a free pin reads LOW
}
static void tell(pcnt_unit_t *u, int value, pcnt_unit_zero_cross_mode_t zero) {
  if (!u->reached || std::find(u->watch.begin(), u->watch.end(), value) == u->watch.end()) return;
  interrupt([=, f = u->reached, user = u->user] { pcnt_watch_event_data_t data = {value, zero}; f(u, &data, user); });
}
static void step(pcnt_unit_t *u, int by) {
  int limit = by > 0 ? u->c.high_limit : u->c.low_limit, before = u->count;
  u->count += by;
  if (u->count == limit) {   // the chip starts again at 0
    bool watched = std::find(u->watch.begin(), u->watch.end(), limit) != u->watch.end();
    if (u->c.flags.accum_count && watched) u->sum += limit;
    u->count = 0;
    tell(u, limit, PCNT_UNIT_ZERO_CROSS_INVALID);
  } else tell(u, u->count, u->count ? PCNT_UNIT_ZERO_CROSS_INVALID : before > 0 ? PCNT_UNIT_ZERO_CROSS_POS_ZERO : PCNT_UNIT_ZERO_CROSS_NEG_ZERO);
}
/** The PWM of the sketch itself has no single changes here, so its pulses are counted when somebody asks. */
static void countPwm(pcnt_unit_t *u) {
  uint64_t time = sim::now();
  for (pcnt_chan_t *ch : u->channels) {
    int64_t up, down;
    if (ownPulses(ch->c.edge_gpio_num, ch->seen, time, &up, &down) && u->running) {
      if (ch->c.flags.invert_edge_input) std::swap(up, down);
      bool high = levelOf(ch->c.level_gpio_num, ch->c.flags.invert_level_input, ch->c.flags.virt_level_io_level) != 0;
      auto how = high ? ch->high : ch->low;
      if (how != PCNT_CHANNEL_LEVEL_ACTION_HOLD) for (auto [action, n] : {std::pair{ch->rise, up}, std::pair{ch->fall, down}}) {
        if (action == PCNT_CHANNEL_EDGE_ACTION_HOLD) continue;
        int by = (action == PCNT_CHANNEL_EDGE_ACTION_INCREASE) == (how == PCNT_CHANNEL_LEVEL_ACTION_KEEP) ? 1 : -1;
        for (int64_t i = 0; i < n; i++) step(u, by);
      }
    }
    ch->seen = time;
  }
}
void sim::countOwnPwm(int pin) {
  ALONE;
  for (pcnt_unit_t *u : units) for (pcnt_chan_t *ch : u->channels) if (ch->c.edge_gpio_num == pin) { countPwm(u); break; }
}
bool sim::isCounted(int pin) {
  ALONE;
  for (pcnt_unit_t *u : units) for (pcnt_chan_t *ch : u->channels) if (ch->c.edge_gpio_num == pin) return true;
  return false;
}
void sim::countPulse(int pin, int level) {
  if (level == kFloating) return;
  ALONE;
  for (pcnt_unit_t *u : units) for (pcnt_chan_t *ch : u->channels) {
    if (ch->c.edge_gpio_num != pin) continue;
    int now = (level == kHigh) ^ ch->c.flags.invert_edge_input, before = ch->last;
    if (now == before) continue;
    ch->last = now;
    if (before < 0 || !u->running) continue;
    auto action = now ? ch->rise : ch->fall;
    auto how = levelOf(ch->c.level_gpio_num, ch->c.flags.invert_level_input, ch->c.flags.virt_level_io_level) == 0 ? ch->low : ch->high;
    if (action == PCNT_CHANNEL_EDGE_ACTION_HOLD || how == PCNT_CHANNEL_LEVEL_ACTION_HOLD) continue;
    step(u, (action == PCNT_CHANNEL_EDGE_ACTION_INCREASE) == (how == PCNT_CHANNEL_LEVEL_ACTION_KEEP) ? 1 : -1);
  }
}

esp_err_t pcnt_new_unit(const pcnt_unit_config_t *config, pcnt_unit_handle_t *unit) {
  if (!config || !unit || config->low_limit >= 0 || config->high_limit <= 0 || config->low_limit < -32768 || config->high_limit > 32767) return ESP_ERR_INVALID_ARG;
  ALONE;
  if (units.size() >= static_cast<size_t>(board.counters)) return ESP_ERR_NOT_FOUND;
  auto *u = new pcnt_unit_t;
  u->c = *config;
  units.push_back(u);
  *unit = u;
  return ESP_OK;
}
esp_err_t pcnt_del_unit(pcnt_unit_handle_t u) {
  if (!u) return ESP_ERR_INVALID_ARG;
  { ALONE; if (u->enabled || !u->channels.empty()) return ESP_ERR_INVALID_STATE; units.erase(std::remove(units.begin(), units.end(), u), units.end()); }
  sync();   // no message of this unit is on its way any more
  delete u;
  return ESP_OK;
}
esp_err_t pcnt_unit_set_glitch_filter(pcnt_unit_handle_t u, const pcnt_glitch_filter_config_t *config) {   // the parts of the simulator make no such short pulses
  if (!u || (config && config->max_glitch_ns > 12787)) return ESP_ERR_INVALID_ARG;
  ALONE;
  return u->enabled ? ESP_ERR_INVALID_STATE : ESP_OK;
}
esp_err_t pcnt_unit_enable(pcnt_unit_handle_t u) { if (!u) return ESP_ERR_INVALID_ARG; ALONE; if (u->enabled) return ESP_ERR_INVALID_STATE; u->enabled = true; return ESP_OK; }
esp_err_t pcnt_unit_disable(pcnt_unit_handle_t u) { if (!u) return ESP_ERR_INVALID_ARG; ALONE; if (!u->enabled) return ESP_ERR_INVALID_STATE; u->enabled = u->running = false; return ESP_OK; }
static esp_err_t running(pcnt_unit_t *u, bool on) { if (!u) return ESP_ERR_INVALID_ARG; sync(); ALONE; if (!u->enabled) return ESP_ERR_INVALID_STATE; countPwm(u); u->running = on; return ESP_OK; }
esp_err_t pcnt_unit_start(pcnt_unit_handle_t u) { return running(u, true); }
esp_err_t pcnt_unit_stop(pcnt_unit_handle_t u) { return running(u, false); }
esp_err_t pcnt_unit_clear_count(pcnt_unit_handle_t u) { if (!u) return ESP_ERR_INVALID_ARG; ALONE; countPwm(u); u->count = u->sum = 0; return ESP_OK; }
esp_err_t pcnt_unit_get_count(pcnt_unit_handle_t u, int *value) { checkpoint(); if (!u || !value) return ESP_ERR_INVALID_ARG; ALONE; countPwm(u); *value = u->count + u->sum; return ESP_OK; }
esp_err_t pcnt_unit_register_event_callbacks(pcnt_unit_handle_t u, const pcnt_event_callbacks_t *callbacks, void *user) {
  if (!u || !callbacks) return ESP_ERR_INVALID_ARG;
  ALONE;
  if (u->enabled) return ESP_ERR_INVALID_STATE;
  u->reached = callbacks->on_reach; u->user = user;
  return ESP_OK;
}
esp_err_t pcnt_unit_add_watch_point(pcnt_unit_handle_t u, int value) {
  if (!u || value > u->c.high_limit || value < u->c.low_limit) return ESP_ERR_INVALID_ARG;
  ALONE;
  if (std::find(u->watch.begin(), u->watch.end(), value) != u->watch.end()) return ESP_ERR_INVALID_STATE;
  auto usual = [u](int v) { return v == 0 || v == u->c.high_limit || v == u->c.low_limit; };   // the chip has room for two others
  if (!usual(value) && std::count_if(u->watch.begin(), u->watch.end(), [&](int v) { return !usual(v); }) >= 2) return ESP_ERR_NOT_FOUND;
  u->watch.push_back(value);
  return ESP_OK;
}
esp_err_t pcnt_unit_remove_watch_point(pcnt_unit_handle_t u, int value) {
  if (!u) return ESP_ERR_INVALID_ARG;
  ALONE;
  auto it = std::find(u->watch.begin(), u->watch.end(), value);
  if (it == u->watch.end()) return ESP_ERR_INVALID_STATE;
  u->watch.erase(it);
  return ESP_OK;
}
esp_err_t pcnt_unit_add_watch_step(pcnt_unit_handle_t, int) { return ESP_ERR_NOT_SUPPORTED; }
esp_err_t pcnt_unit_remove_all_watch_step(pcnt_unit_handle_t) { return ESP_ERR_NOT_SUPPORTED; }
esp_err_t pcnt_unit_remove_single_watch_step(pcnt_unit_handle_t, int) { return ESP_ERR_NOT_SUPPORTED; }
esp_err_t pcnt_new_channel(pcnt_unit_handle_t u, const pcnt_chan_config_t *config, pcnt_channel_handle_t *channel) {
  if (!u || !config || !channel) return ESP_ERR_INVALID_ARG;
  for (int pin : {config->edge_gpio_num, config->level_gpio_num}) if (pin >= 0) {
    if (!among(board.gpio, pin)) return ESP_ERR_INVALID_ARG;
    if (!(pins[pin].mode & 2)) pinMode(static_cast<uint8_t>(pin), among(board.readOnly, pin) ? INPUT : INPUT_PULLUP);   // the real driver switches these resistors on, too
  }
  sync();
  ALONE;
  if (u->enabled) return ESP_ERR_INVALID_STATE;
  if (u->channels.size() >= 2) return ESP_ERR_NOT_FOUND;
  auto *ch = new pcnt_chan_t;
  ch->unit = u; ch->c = *config;
  ch->last = levelOf(config->edge_gpio_num, config->flags.invert_edge_input, config->flags.virt_edge_io_level);
  u->channels.push_back(ch);
  *channel = ch;
  return ESP_OK;
}
esp_err_t pcnt_del_channel(pcnt_channel_handle_t ch) {
  if (!ch) return ESP_ERR_INVALID_ARG;
  ALONE;
  if (ch->unit->enabled) return ESP_ERR_INVALID_STATE;
  auto &all = ch->unit->channels;
  all.erase(std::remove(all.begin(), all.end(), ch), all.end());
  delete ch;
  return ESP_OK;
}
esp_err_t pcnt_channel_set_edge_action(pcnt_channel_handle_t ch, pcnt_channel_edge_action_t rise, pcnt_channel_edge_action_t fall) { if (!ch) return ESP_ERR_INVALID_ARG; ALONE; ch->rise = rise; ch->fall = fall; return ESP_OK; }
esp_err_t pcnt_channel_set_level_action(pcnt_channel_handle_t ch, pcnt_channel_level_action_t high, pcnt_channel_level_action_t low) { if (!ch) return ESP_ERR_INVALID_ARG; ALONE; ch->high = high; ch->low = low; return ESP_OK; }
