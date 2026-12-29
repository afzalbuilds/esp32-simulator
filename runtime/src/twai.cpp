// The CAN controller of the chip (driver/twai.h). It keeps the frames of the sketch, the filter, the two error counters and the news. The bus is in server/can.mjs, which also explains the lines.
#include <cstring>
#include <deque>
#include <mutex>

#include "../include/Arduino.h"
#include "../include/driver/twai.h"
#include "../include/freertos/queue.h"
#include "../include/freertos/semphr.h"
#include "sim.h"

using sim::hint;

struct twai_obj_t {
  int id, tx, rx; char mode; uint32_t rate; twai_filter_config_t filter;
  std::deque<bool> out; uint32_t length;           // the frames that wait: has it only one try? The first one is in the controller, and the others in the queue. The bus has all of them already
  SemaphoreHandle_t room, news; QueueHandle_t in;  // room: free places in the queue
  uint32_t alerts, wanted;
  twai_state_t state;
  unsigned tec, rec; uint32_t failed, missed, lost, errors;
};
static std::recursive_mutex m;
typedef std::lock_guard<std::recursive_mutex> Lock;
static twai_obj_t *all[2];

static void tell(twai_obj_t *c, uint32_t what) { if (what &= c->wanted) { c->alerts |= what; xSemaphoreGive(c->news); } }
static void counters(twai_obj_t *c, unsigned tec, unsigned rec) {
  auto high = [](unsigned a, unsigned b, unsigned limit) { return a >= limit || b >= limit; };
  bool warned = high(c->tec, c->rec, 96), warn = high(tec, rec, 96), passive = high(c->tec, c->rec, 128), pass = high(tec, rec, 128);
  c->tec = tec; c->rec = rec;
  if (warn != warned) tell(c, warn ? TWAI_ALERT_ABOVE_ERR_WARN : TWAI_ALERT_BELOW_ERR_WARN);
  if (pass != passive) tell(c, pass ? TWAI_ALERT_ERR_PASS : TWAI_ALERT_ERR_ACTIVE);
}
static void give(twai_obj_t *c, const twai_message_t &f) {
  c->out.push_back(f.ss);
  size_t size = f.rtr ? 0 : std::min<size_t>(f.data_length_code, 8);
  sim::send("t %d > %u %u %u %s", c->id, static_cast<unsigned>((f.extd ? 1 : 0) | (f.rtr ? 2 : 0) | (f.ss ? 4 : 0) | (f.self ? 8 : 0)), static_cast<unsigned>(f.identifier & (f.extd ? TWAI_EXTD_ID_MASK : TWAI_STD_ID_MASK)),
    static_cast<unsigned>(f.data_length_code & 15), sim::hex(f.data, size).c_str());
}
/** The first one is done. */
static void next(twai_obj_t *c) {
  c->out.pop_front();
  if (c->out.empty()) tell(c, TWAI_ALERT_TX_IDLE); else xSemaphoreGive(c->room);
}
static void drop(twai_obj_t *c, size_t rest) { while (c->out.size() > rest) { c->out.pop_back(); if (!c->out.empty()) xSemaphoreGive(c->room); } }
/** The bits that the filter compares, as in the registers of the controller: an ID, the wish for data, and in short frames also the first bytes. */
static bool passes(const twai_filter_config_t &f, const twai_message_t &x) {
  uint32_t id = x.identifier, rtr = x.rtr, top = id >> 13;
  unsigned bytes = x.rtr ? 0 : x.data_length_code, a = bytes > 0 ? x.data[0] : 0, b = bytes > 1 ? x.data[1] : 0;
  auto same = [&](uint32_t bits, uint32_t which) { return !((bits ^ f.acceptance_code) & ~f.acceptance_mask & which); };
  if (f.single_filter && x.extd) return same(id << 3 | rtr << 2, 0xFFFFFFFC);
  if (f.single_filter) return same(id << 21 | rtr << 20 | a << 8 | b, 0xFFF00000 | (bytes > 0 ? 0xFF00 : 0) | (bytes > 1 ? 0xFF : 0));
  if (x.extd) return same(top << 16, 0xFFFF0000) || same(top, 0xFFFF);
  return same(id << 21 | rtr << 20 | (a >> 4) << 16 | (a & 15), 0xFFF00000 | (bytes > 0 ? 0xF000F : 0)) || same(id << 5 | rtr << 4, 0xFFF0);
}

/** A line from the bus. */
void sim::canLine(const char *line) {
  int id, used = 0; char what; unsigned tec = 0, rec = 0;
  if (sscanf(line, " %d %c %n", &id, &what, &used) < 2 || id < 0 || id > 1) return;
  Lock lock(m);
  twai_obj_t *c = all[id];
  if (!c) return;
  line += used;
  if (what == 'R') { if (c->state == TWAI_STATE_RECOVERING) { c->state = TWAI_STATE_STOPPED; counters(c, 0, 0); tell(c, TWAI_ALERT_BUS_RECOVERED); } return; }
  if (c->state != TWAI_STATE_RUNNING) return;
  if (what == 'O') {
    counters(c, 255, 0); c->errors++; c->state = TWAI_STATE_BUS_OFF; tell(c, TWAI_ALERT_BUS_ERROR | TWAI_ALERT_BUS_OFF);
    // The chips differ here. On the first ESP32, the driver gives the frame up, and keeps the counter at 255. On the others, the frame stays, and the counter shows how far the recovery is, from 127 down to 0.
    if (strcmp(sim::board.chip, "ESP32")) c->tec = 127;
    else if (!c->out.empty()) { c->failed++; tell(c, TWAI_ALERT_TX_FAILED); next(c); }
    return;
  }
  if (sscanf(line, "%u %u %n", &tec, &rec, &used) < 2) return;
  line += used;
  counters(c, tec, rec);
  if (what == 'D') { if (!c->out.empty()) { tell(c, TWAI_ALERT_TX_SUCCESS); next(c); } }
  else if (what == 'N') { c->errors++; tell(c, TWAI_ALERT_BUS_ERROR); }
  else if (what == 'F') {
    unsigned count = 1; char kind[8];
    sscanf(line, "%7s %u", kind, &count);
    if (!strcmp(kind, "lost")) { c->lost++; tell(c, TWAI_ALERT_ARB_LOST); } else { c->errors += count; tell(c, TWAI_ALERT_BUS_ERROR); }
    if (!c->out.empty() && c->out.front()) { c->failed++; tell(c, TWAI_ALERT_TX_FAILED); next(c); }
  } else if (what == 'G') {
    unsigned flags, ident, dlc; twai_message_t f = {};
    if (sscanf(line, "%u %u %u %n", &flags, &ident, &dlc, &used) < 3) return;
    std::string data = unhex(line + used);
    f.extd = flags & 1; f.rtr = flags >> 1 & 1; f.identifier = ident; f.data_length_code = static_cast<uint8_t>(dlc); f.dlc_non_comp = dlc > 8;
    memcpy(f.data, data.data(), std::min<size_t>(data.size(), 8));
    if (!passes(c->filter, f)) return;
    if (xQueueSend(c->in, &f, 0) == pdTRUE) tell(c, TWAI_ALERT_RX_DATA);
    else { c->missed++; tell(c, TWAI_ALERT_RX_QUEUE_FULL); hint("More CAN frames come than the sketch reads, so some of them got lost. Call twai_receive() more often, or use a longer queue: rx_queue_len."); }
  }
}

static esp_err_t missing(const char *function) { hint("%s() needs the driver. Call twai_driver_install() first, and look at its answer.", function); return ESP_ERR_INVALID_ARG; }
/** Not running. Three different reasons, and the first one happens to nearly everybody. */
static esp_err_t silent(const twai_obj_t *c, const char *function) {
  if (c->state == TWAI_STATE_STOPPED) hint("%s() does nothing, because the CAN controller is stopped. Call twai_start() after twai_driver_install().", function);
  return ESP_ERR_INVALID_STATE;
}

extern "C" {
esp_err_t twai_driver_install_v2(const twai_general_config_t *g, const twai_timing_config_t *t, const twai_filter_config_t *f, twai_handle_t *handle) {
  if (!g || !t || !f || g->rx_queue_len == 0 || g->controller_id < 0 || g->controller_id >= sim::board.cans) return ESP_ERR_INVALID_ARG;
  for (int pin : {static_cast<int>(g->tx_io), static_cast<int>(g->rx_io)}) if (!sim::among(sim::board.gpio, pin)) return ESP_ERR_INVALID_ARG;
  if (sim::among(sim::board.readOnly, g->tx_io)) { hint("GPIO %d can only read, so it cannot be TX of the CAN bus.", static_cast<int>(g->tx_io)); return ESP_ERR_INVALID_ARG; }
  uint32_t clock = sim::board.canClock, divider = t->quanta_resolution_hz ? clock / t->quanta_resolution_hz : t->brp, steps = 3u + ((t->tseg_1 - 1) & 15) + ((t->tseg_2 - 1) & 7);   // the chip has only 4 and 3 bits for them, and the driver does not look
  if (divider < SOC_TWAI_BRP_MIN || divider > static_cast<uint32_t>(sim::board.canDivider) || divider & 1 || (t->quanta_resolution_hz && clock % t->quanta_resolution_hz)) {
    hint("The %s cannot make this speed for the CAN bus. Use one of the lines TWAI_TIMING_CONFIG_...KBITS().", sim::board.chip);
    return ESP_ERR_INVALID_ARG;
  }
  if (t->tseg_1 < 1 || t->tseg_1 > 16 || t->tseg_2 < 1 || t->tseg_2 > 8) hint("The speed of the CAN bus is wrong: tseg_1 can be 1 to 16, and tseg_2 1 to 8. The driver takes your numbers without an error, but the chip then has another speed. Use one of the lines TWAI_TIMING_CONFIG_...KBITS().");
  Lock lock(m);
  if (all[g->controller_id]) { hint("twai_driver_install() is called twice. Stop the driver first: twai_stop(), and then twai_driver_uninstall()."); return ESP_ERR_INVALID_STATE; }
  auto c = new twai_obj_t{};
  c->id = g->controller_id; c->tx = g->tx_io; c->rx = g->rx_io; c->mode = "nal"[g->mode]; c->rate = clock / divider / steps; c->filter = *f;
  c->length = g->tx_queue_len; c->room = c->length ? xSemaphoreCreateCounting(c->length, c->length) : nullptr; c->in = xQueueCreate(g->rx_queue_len, sizeof(twai_message_t)); c->news = xSemaphoreCreateBinary();
  c->wanted = g->alerts_enabled & TWAI_ALERT_ALL; c->state = TWAI_STATE_STOPPED;
  all[c->id] = c;
  if (handle) *handle = c;
  if (c->tx != c->rx) sim::busTakes(static_cast<uint8_t>(c->tx), "CAN");
  sim::busTakes(static_cast<uint8_t>(c->rx), "CAN");
  return ESP_OK;
}
esp_err_t twai_driver_uninstall_v2(twai_handle_t c) {
  Lock lock(m);
  if (!c) return missing("twai_driver_uninstall");
  if (c->state != TWAI_STATE_STOPPED && c->state != TWAI_STATE_BUS_OFF) return ESP_ERR_INVALID_STATE;
  sim::send("t %d -", c->id);
  all[c->id] = nullptr;
  if (c->room) vSemaphoreDelete(c->room);
  vQueueDelete(c->in); vSemaphoreDelete(c->news);
  delete c;
  return ESP_OK;
}
esp_err_t twai_start_v2(twai_handle_t c) {
  Lock lock(m);
  if (!c) return missing("twai_start");
  if (c->state != TWAI_STATE_STOPPED) return ESP_ERR_INVALID_STATE;
  drop(c, 0); xQueueReset(c->in);
  c->tec = c->rec = 0; c->state = TWAI_STATE_RUNNING;
  sim::send("t %d + %d %d %u %c 0 0", c->id, c->tx, c->rx, static_cast<unsigned>(c->rate), c->mode);
  return ESP_OK;
}
esp_err_t twai_stop_v2(twai_handle_t c) {
  Lock lock(m);
  if (!c) return missing("twai_stop");
  if (c->state != TWAI_STATE_RUNNING) return ESP_ERR_INVALID_STATE;
  sim::send("t %d -", c->id);
  drop(c, 0); c->state = TWAI_STATE_STOPPED;
  return ESP_OK;
}
esp_err_t twai_transmit_v2(twai_handle_t c, const twai_message_t *f, TickType_t ticks) {
  if (!f) return ESP_ERR_INVALID_ARG;
  if (f->data_length_code > 8 && !f->dlc_non_comp) { hint("A CAN frame has at most 8 bytes, but data_length_code is %d.", f->data_length_code); return ESP_ERR_INVALID_ARG; }
  SemaphoreHandle_t room;
  {
    Lock lock(m);
    if (!c) return missing("twai_transmit");
    if (c->mode == 'l') { hint("The sketch uses TWAI_MODE_LISTEN_ONLY, so it cannot send. Use TWAI_MODE_NORMAL."); return ESP_ERR_NOT_SUPPORTED; }
    if (c->state != TWAI_STATE_RUNNING) return silent(c, "twai_transmit");
    if (!f->extd && f->identifier > TWAI_STD_ID_MASK) hint("The ID 0x%X needs 29 bits, so only its last 11 bits are sent. Set extd = 1 in the frame.", static_cast<unsigned>(f->identifier));
    if (c->out.empty()) { give(c, *f); return ESP_OK; }
    if (!(room = c->room)) return ESP_FAIL;
  }
  if (xSemaphoreTake(room, ticks) != pdTRUE) return ESP_ERR_TIMEOUT;
  Lock lock(m);
  if (c->state != TWAI_STATE_RUNNING || c->out.empty()) xSemaphoreGive(room);   // the frame before it went out in this moment, so this one needs no place in the queue
  if (c->state != TWAI_STATE_RUNNING) return ESP_ERR_INVALID_STATE;
  give(c, *f);
  return ESP_OK;
}
esp_err_t twai_receive_v2(twai_handle_t c, twai_message_t *f, TickType_t ticks) {
  if (!f) return ESP_ERR_INVALID_ARG;
  if (!c) return missing("twai_receive");
  if (c->state == TWAI_STATE_STOPPED && !uxQueueMessagesWaiting(c->in)) silent(c, "twai_receive");   // the board waits in this case, too
  return xQueueReceive(c->in, f, ticks) == pdTRUE ? ESP_OK : ESP_ERR_TIMEOUT;
}
esp_err_t twai_read_alerts_v2(twai_handle_t c, uint32_t *alerts, TickType_t ticks) {
  if (!alerts) return ESP_ERR_INVALID_ARG;
  if (!c) return missing("twai_read_alerts");
  bool there = xSemaphoreTake(c->news, ticks) == pdTRUE;
  Lock lock(m);
  *alerts = c->alerts; c->alerts = 0;
  return there ? ESP_OK : ESP_ERR_TIMEOUT;
}
esp_err_t twai_reconfigure_alerts_v2(twai_handle_t c, uint32_t alerts, uint32_t *before) {
  Lock lock(m);
  if (!c) return missing("twai_reconfigure_alerts");
  if (before) *before = c->alerts;
  c->alerts = 0; c->wanted = alerts & TWAI_ALERT_ALL;
  xSemaphoreTake(c->news, 0);
  return ESP_OK;
}
esp_err_t twai_initiate_recovery_v2(twai_handle_t c) {
  Lock lock(m);
  if (!c) return missing("twai_initiate_recovery");
  if (c->state != TWAI_STATE_BUS_OFF) return ESP_ERR_INVALID_STATE;
  drop(c, 0); c->state = TWAI_STATE_RECOVERING;
  tell(c, TWAI_ALERT_RECOVERY_IN_PROGRESS);
  sim::send("t %d r", c->id);
  return ESP_OK;
}
esp_err_t twai_get_status_info_v2(twai_handle_t c, twai_status_info_t *info) {
  if (!info) return ESP_ERR_INVALID_ARG;
  Lock lock(m);
  if (!c) return missing("twai_get_status_info");
  *info = {c->state, static_cast<uint32_t>(c->out.size()), static_cast<uint32_t>(uxQueueMessagesWaiting(c->in)), c->tec, c->rec, c->failed, c->missed, 0, c->lost, c->errors};
  return ESP_OK;
}
esp_err_t twai_clear_transmit_queue_v2(twai_handle_t c) { Lock lock(m); if (!c) return missing("twai_clear_transmit_queue"); if (!c->room) return ESP_ERR_NOT_SUPPORTED; if (c->out.size() > 1) { drop(c, 1); sim::send("t %d x", c->id); } return ESP_OK; }   // the frame that is on its way stays
esp_err_t twai_clear_receive_queue_v2(twai_handle_t c) { Lock lock(m); if (!c) return missing("twai_clear_receive_queue"); xQueueReset(c->in); return ESP_OK; }

esp_err_t twai_driver_install(const twai_general_config_t *g, const twai_timing_config_t *t, const twai_filter_config_t *f) { return twai_driver_install_v2(g, t, f, nullptr); }
esp_err_t twai_driver_uninstall(void) { return twai_driver_uninstall_v2(all[0]); }
esp_err_t twai_start(void) { return twai_start_v2(all[0]); }
esp_err_t twai_stop(void) { return twai_stop_v2(all[0]); }
esp_err_t twai_transmit(const twai_message_t *f, TickType_t ticks) { return twai_transmit_v2(all[0], f, ticks); }
esp_err_t twai_receive(twai_message_t *f, TickType_t ticks) { return twai_receive_v2(all[0], f, ticks); }
esp_err_t twai_read_alerts(uint32_t *alerts, TickType_t ticks) { return twai_read_alerts_v2(all[0], alerts, ticks); }
esp_err_t twai_reconfigure_alerts(uint32_t alerts, uint32_t *before) { return twai_reconfigure_alerts_v2(all[0], alerts, before); }
esp_err_t twai_initiate_recovery(void) { return twai_initiate_recovery_v2(all[0]); }
esp_err_t twai_get_status_info(twai_status_info_t *info) { return twai_get_status_info_v2(all[0], info); }
esp_err_t twai_clear_transmit_queue(void) { return twai_clear_transmit_queue_v2(all[0]); }
esp_err_t twai_clear_receive_queue(void) { return twai_clear_receive_queue_v2(all[0]); }
}
