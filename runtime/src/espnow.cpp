// ESP-NOW: messages from board to board without a router. Every open window of the simulator is one board.
// Lines: n D <from> <to> <channel> <number> <data> is a message, n A <from> <to> <number> says that it arrived. Addresses and data are in hex.
// The server gives each line to all other boards.
#include <map>
#include <mutex>
#include <vector>

#include "../include/Arduino.h"
#include "../include/WiFi.h"
#include "../include/esp_mac.h"
#include "../include/esp_now.h"
#include "../include/esp_wifi.h"
#include "../include/freertos/queue.h"
#include "sim.h"

using sim::hint;

struct Address { uint8_t b[6]; bool operator<(const Address &o) const { return memcmp(b, o.b, 6) < 0; } bool all() const { for (uint8_t x : b) if (x != 0xff) return false; return true; } };
struct Job { bool sent; Address from, to; bool ok; std::string data; };   // sent: the own message has arrived or got lost. Otherwise: somebody sent one.
static std::recursive_mutex m;
typedef std::lock_guard<std::recursive_mutex> Lock;
static bool on = false;
static std::vector<esp_now_peer_info_t> peers;
static size_t fetchAt = 0;
static esp_now_recv_cb_t receiveCall = nullptr;
static esp_now_send_cb_t sendCall = nullptr;
static sim_old_send_cb_t oldSendCall = nullptr;
static QueueHandle_t jobs = nullptr;
struct Unanswered { Address to; uint64_t until; size_t length; };
static std::map<unsigned, Unanswered> waiting;
static unsigned number = 0;

static Address own(wifi_interface_t which = WIFI_IF_STA) { Address a; esp_wifi_get_mac(which, a.b); return a; }
static bool mine(const Address &a) { return !memcmp(a.b, own().b, 6) || !memcmp(a.b, own(WIFI_IF_AP).b, 6); }
static std::vector<esp_now_peer_info_t>::iterator find(const uint8_t *address) { return std::find_if(peers.begin(), peers.end(), [=](const esp_now_peer_info_t &p) { return !memcmp(p.peer_addr, address, 6); }); }

/** The functions of the sketch run in a task of their own, as on the board. */
static void work(void *) {
  for (Job *j;;) {
    if (xQueueReceive(jobs, &j, portMAX_DELAY) != pdTRUE) continue;
    if (j->sent) {
      wifi_tx_info_t info = {};
      info.des_addr = j->to.b; info.src_addr = j->from.b; info.data_len = static_cast<uint8_t>(j->data.size());
      if (sendCall) sendCall(&info, j->ok ? ESP_NOW_SEND_SUCCESS : ESP_NOW_SEND_FAIL);
      if (oldSendCall) oldSendCall(j->to.b, j->ok ? ESP_NOW_SEND_SUCCESS : ESP_NOW_SEND_FAIL);
    } else if (receiveCall) {
      wifi_pkt_rx_ctrl_t how = {};
      how.rssi = -45; how.channel = static_cast<unsigned>(WiFi.channel()); how.timestamp = micros(); how.sig_len = static_cast<unsigned>(j->data.size());
      esp_now_recv_info_t info = {j->from.b, j->to.b, &how};
      receiveCall(&info, reinterpret_cast<const uint8_t *>(j->data.data()), static_cast<int>(j->data.size()));
    }
    delete j;
  }
}
static void give(Job *j) { if (!jobs || xQueueSend(jobs, &j, 0) != pdTRUE) delete j; }
static void finished(unsigned id, bool ok) {
  auto w = waiting.find(id);
  if (w == waiting.end()) return;
  give(new Job{true, own(), w->second.to, ok, std::string(w->second.length, '\0')});
  waiting.erase(w);
}

void sim::boardLine(const char *line) {
  char kind, from[13], to[13];
  int channel, used = 0;
  unsigned id;
  Lock lock(m);
  if (!on) return;
  if (sscanf(line, " %c %12s %12s", &kind, from, to) != 3) return;
  Address a, b;
  std::string x = unhex(from), y = unhex(to);
  if (x.size() != 6 || y.size() != 6) return;
  memcpy(a.b, x.data(), 6); memcpy(b.b, y.data(), 6);
  if (!mine(b) && !b.all()) return;
  if (kind == 'A') { if (sscanf(line, " A %*s %*s %u", &id) == 1) finished(id, true); return; }
  if (kind != 'D' || sscanf(line, " D %*s %*s %d %u %n", &channel, &id, &used) < 2) return;
  if (channel != WiFi.channel()) { hint("An ESP-NOW message came on the Wi-Fi channel %d, but this board listens on channel %d. Both boards need the same channel.", channel, static_cast<int>(WiFi.channel())); return; }
  if (!b.all()) send("n A %s %s %u", hex(b.b, 6).c_str(), hex(a.b, 6).c_str(), id);
  give(new Job{false, a, b, true, unhex(line + used)});
}
/** Nobody answered in time: the message got lost. */
void sim::boardTick() {
  Lock lock(m);
  for (auto w = waiting.begin(); w != waiting.end();) { auto next = std::next(w); if (realMicros() > w->second.until) finished(w->first, w->second.to.all()); w = next; }
}

extern "C" {
esp_err_t esp_now_init(void) {
  if (WiFi.getMode() == WIFI_MODE_NULL) { hint("ESP-NOW needs the radio. Write WiFi.mode(WIFI_STA) before esp_now_init()."); return ESP_ERR_ESPNOW_INTERNAL; }
  Lock lock(m);
  if (!jobs) { jobs = xQueueCreate(64, sizeof(Job *)); xTaskCreate(work, "esp_now", 4096, nullptr, 20, nullptr); }
  on = true;
  return ESP_OK;
}
esp_err_t esp_now_deinit(void) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; on = false; peers.clear(); waiting.clear(); return ESP_OK; }
esp_err_t esp_now_get_version(uint32_t *version) { *version = 2; return ESP_OK; }
esp_err_t esp_now_register_recv_cb(esp_now_recv_cb_t f) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; receiveCall = f; return ESP_OK; }
esp_err_t esp_now_unregister_recv_cb(void) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; receiveCall = nullptr; return ESP_OK; }
esp_err_t esp_now_register_send_cb(esp_now_send_cb_t f) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; sendCall = f; oldSendCall = nullptr; return ESP_OK; }
esp_err_t esp_now_unregister_send_cb(void) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; sendCall = nullptr; oldSendCall = nullptr; return ESP_OK; }

static esp_err_t sendTo(const esp_now_peer_info_t &peer, const uint8_t *data, size_t length) {
  Address to, from = own(peer.ifidx);
  memcpy(to.b, peer.peer_addr, 6);
  if (peer.channel && peer.channel != WiFi.channel()) { hint("esp_now_send: the other board was added with channel %d, but this board uses channel %d. Write peer.channel = 0 for the present channel.", peer.channel, static_cast<int>(WiFi.channel())); return ESP_ERR_ESPNOW_CHAN; }
  wifi_mode_t mode = WiFi.getMode();
  if (!(mode & (peer.ifidx == WIFI_IF_AP ? WIFI_MODE_AP : WIFI_MODE_STA))) { hint("esp_now_send: peer.ifidx names a part of the radio that is off. Use WIFI_IF_STA together with WiFi.mode(WIFI_STA)."); return ESP_ERR_ESPNOW_IF; }
  if (waiting.size() >= 32) return ESP_ERR_ESPNOW_NO_MEM;
  waiting[++number] = {to, sim::realMicros() + (to.all() ? 1000 : 120000), length};
  sim::queue("n D " + sim::hex(from.b, 6) + " " + sim::hex(to.b, 6) + " " + std::to_string(WiFi.channel()) + " " + std::to_string(number) + " " + sim::hex(data, length));
  sim::flushQueue();
  return ESP_OK;
}
esp_err_t esp_now_send(const uint8_t *address, const uint8_t *data, size_t length) {
  Lock lock(m);
  if (!on) { hint("esp_now_send needs esp_now_init() first."); return ESP_ERR_ESPNOW_NOT_INIT; }
  if (!data || !length || length > ESP_NOW_MAX_DATA_LEN_V2) { hint("An ESP-NOW message can have 1 to 1470 bytes (250 when a board with an older version listens). This one has %u.", static_cast<unsigned>(length)); return ESP_ERR_ESPNOW_ARG; }
  if (!address) { if (peers.empty()) return ESP_ERR_ESPNOW_NOT_FOUND; for (auto &p : peers) sendTo(p, data, length); return ESP_OK; }   // without an address: to all boards that were added
  auto p = find(address);
  if (p == peers.end()) { hint("esp_now_send: this address is not known. Call esp_now_add_peer() with it first."); return ESP_ERR_ESPNOW_NOT_FOUND; }
  return sendTo(*p, data, length);
}
esp_err_t esp_now_add_peer(const esp_now_peer_info_t *peer) {
  Lock lock(m);
  if (!on) return ESP_ERR_ESPNOW_NOT_INIT;
  if (!peer) return ESP_ERR_ESPNOW_ARG;
  if (find(peer->peer_addr) != peers.end()) return ESP_ERR_ESPNOW_EXIST;
  if (peers.size() >= ESP_NOW_MAX_TOTAL_PEER_NUM) return ESP_ERR_ESPNOW_FULL;
  peers.push_back(*peer);
  return ESP_OK;
}
esp_err_t esp_now_del_peer(const uint8_t *address) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; auto p = find(address); if (p == peers.end()) return ESP_ERR_ESPNOW_NOT_FOUND; peers.erase(p); return ESP_OK; }
esp_err_t esp_now_mod_peer(const esp_now_peer_info_t *peer) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; auto p = find(peer->peer_addr); if (p == peers.end()) return ESP_ERR_ESPNOW_NOT_FOUND; *p = *peer; return ESP_OK; }
esp_err_t esp_now_get_peer(const uint8_t *address, esp_now_peer_info_t *peer) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; auto p = find(address); if (p == peers.end()) return ESP_ERR_ESPNOW_NOT_FOUND; *peer = *p; return ESP_OK; }
esp_err_t esp_now_fetch_peer(bool first, esp_now_peer_info_t *peer) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; if (first) fetchAt = 0; while (fetchAt < peers.size() && peers[fetchAt].peer_addr[0] & 1) fetchAt++; if (fetchAt >= peers.size()) return ESP_ERR_ESPNOW_NOT_FOUND; *peer = peers[fetchAt++]; return ESP_OK; }
bool esp_now_is_peer_exist(const uint8_t *address) { Lock lock(m); return on && address && find(address) != peers.end(); }
esp_err_t esp_now_get_peer_num(esp_now_peer_num_t *n) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; n->total_num = static_cast<int>(peers.size()); n->encrypt_num = static_cast<int>(std::count_if(peers.begin(), peers.end(), [](const esp_now_peer_info_t &p) { return p.encrypt; })); return ESP_OK; }
esp_err_t esp_now_set_pmk(const uint8_t *key) { if (!on) return ESP_ERR_ESPNOW_NOT_INIT; return key ? ESP_OK : ESP_ERR_ESPNOW_ARG; }
}
esp_err_t esp_now_register_send_cb(sim_old_send_cb_t f) { Lock lock(m); if (!on) return ESP_ERR_ESPNOW_NOT_INIT; oldSendCall = f; sendCall = nullptr; return ESP_OK; }
