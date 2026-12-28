// Wi-Fi, TCP, TLS and UDP.
#include <chrono>
#include <deque>
#include <map>
#include <mutex>
#include <set>
#include <vector>

#include "../include/Arduino.h"
#include "../include/ArduinoOTA.h"
#include "../include/DNSServer.h"
#include "../include/ESPmDNS.h"
#include "../include/Network.h"
#include "../include/Preferences.h"
#include "../include/Update.h"
#include "../include/WiFi.h"
#include "../include/WiFiClientSecure.h"
#include "../include/WiFiMulti.h"
#include "../include/esp_mac.h"
#include "../include/esp_wifi.h"
#include "../include/freertos/queue.h"
#include "port.h"
#include "sim.h"
#include "tasks.h"

using sim::hint;
using sim::router;

WiFiClass WiFi;
NetworkManager Network;
static std::recursive_mutex m;
typedef std::lock_guard<std::recursive_mutex> Lock;
static std::string wantedSsid, wantedPassword, boardName, tlsError;
static int tlsCode = 0;
static wifi_mode_t modeNow = WIFI_MODE_NULL;
static wl_status_t statusNow = WL_STOPPED;
static bool wanted = false, autoReconnect = true;
static uint64_t stationAt = 0;   // the radio needs a moment. Until then the status is WL_STOPPED (254)
static bool stationMade = false;
// How a board joins a network, measured on one: after 0.25 s it has found the router, and the status is 0. The router needs about one second more
// to give it an address, and only then the status is 3. With a wrong password, the router stops the talk after 3 seconds. The status stays 6.
static uint64_t tryAt = 0, refusedAt = 0, addressAt = 0, clearAt = 0, forgetAt = 0, leaveAt = 0;   // 0: nothing is waiting. clearAt: WL_NO_SSID_AVAIL ends. forgetAt: the event LOST_IP. leaveAt: reconnect() leaves
static const uint64_t kFind = 250000, kFindAgain = 60000, kLeaveAndFind = 110000, kAddress = 1010000, kRefuse = 3050000, kSearch = 2415000, kScan = 2400000;
static bool joined = false;   // the router has accepted the board
static std::string missing, refused, joinedPassword, known;   // the network that the last hint was about, and the password. known: where the board was the last time, it finds that sooner
static struct { bool on = false, guest = false; std::string ssid, password; IPAddress ip{192, 168, 4, 1}, subnet{255, 255, 255, 0}; int channel = 1; } ap;   // the own network
static const uint8_t routerMac[6] = {0x02, 0x5a, 0x5e, 0x00, 0xff, 0x01}, guestMac[6] = {0x02, 0x5a, 0x5e, 0x00, 0xff, 0x02};

// ---------- events ----------
struct Listener { size_t id; arduino_event_id_t event; std::function<void(arduino_event_t *)> f; void *plain; };
static std::vector<Listener> listeners;
static QueueHandle_t events = nullptr;
/** The functions run in a task of their own, as on the board. */
static void eventTask(void *) {
  for (arduino_event_t *e;;) {
    if (xQueueReceive(events, &e, portMAX_DELAY) != pdTRUE) continue;
    std::vector<Listener> now;
    { Lock lock(m); now = listeners; }
    for (auto &l : now) if (l.event == ARDUINO_EVENT_MAX || l.event == e->event_id) l.f(e);
    delete e;
  }
}
static size_t listen(arduino_event_id_t event, std::function<void(arduino_event_t *)> f, void *plain) {
  static size_t number = 0;
  Lock lock(m);
  if (!events) { events = xQueueCreate(32, sizeof(arduino_event_t *)); xTaskCreate(eventTask, "arduino_events", 4096, nullptr, 19, nullptr); }
  listeners.push_back({++number, event, std::move(f), plain});
  return number;
}
static void tell(arduino_event_id_t id, std::function<void(arduino_event_info_t &)> fill = nullptr) {
  if (!events) return;
  auto *e = new arduino_event_t();
  e->event_id = id;
  if (fill) fill(e->event_info);
  if (xQueueSend(events, &e, 0) != pdTRUE) delete e;
}
network_event_handle_t NetworkEvents::onEvent(NetworkEventCb f, arduino_event_id_t event) { return f ? listen(event, [f](arduino_event_t *e) { f(e->event_id); }, reinterpret_cast<void *>(f)) : 0; }
network_event_handle_t NetworkEvents::onEvent(NetworkEventFuncCb f, arduino_event_id_t event) { return f ? listen(event, [f](arduino_event_t *e) { f(e->event_id, e->event_info); }, nullptr) : 0; }
network_event_handle_t NetworkEvents::onEvent(NetworkEventSysCb f, arduino_event_id_t event) { return f ? listen(event, [f](arduino_event_t *e) { f(e); }, reinterpret_cast<void *>(f)) : 0; }
static void unlisten(std::function<bool(const Listener &)> which) { Lock lock(m); listeners.erase(std::remove_if(listeners.begin(), listeners.end(), which), listeners.end()); }
void NetworkEvents::removeEvent(NetworkEventCb f, arduino_event_id_t event) { unlisten([=](const Listener &l) { return l.plain == reinterpret_cast<void *>(f) && l.event == event; }); }
void NetworkEvents::removeEvent(NetworkEventSysCb f, arduino_event_id_t event) { unlisten([=](const Listener &l) { return l.plain == reinterpret_cast<void *>(f) && l.event == event; }); }
void NetworkEvents::removeEvent(network_event_handle_t id) { unlisten([=](const Listener &l) { return l.id == id; }); }
const char *NetworkEvents::eventName(arduino_event_id_t event) {
  switch (event) {
    case ARDUINO_EVENT_WIFI_OFF: return "WIFI_OFF";
    case ARDUINO_EVENT_WIFI_READY: return "WIFI_READY";
    case ARDUINO_EVENT_WIFI_SCAN_DONE: return "SCAN_DONE";
    case ARDUINO_EVENT_WIFI_STA_START: return "STA_START";
    case ARDUINO_EVENT_WIFI_STA_STOP: return "STA_STOP";
    case ARDUINO_EVENT_WIFI_STA_CONNECTED: return "STA_CONNECTED";
    case ARDUINO_EVENT_WIFI_STA_DISCONNECTED: return "STA_DISCONNECTED";
    case ARDUINO_EVENT_WIFI_STA_GOT_IP: return "STA_GOT_IP";
    case ARDUINO_EVENT_WIFI_STA_LOST_IP: return "STA_LOST_IP";
    case ARDUINO_EVENT_WIFI_AP_START: return "AP_START";
    case ARDUINO_EVENT_WIFI_AP_STOP: return "AP_STOP";
    case ARDUINO_EVENT_WIFI_AP_STACONNECTED: return "AP_STACONNECTED";
    case ARDUINO_EVENT_WIFI_AP_STADISCONNECTED: return "AP_STADISCONNECTED";
    case ARDUINO_EVENT_WIFI_AP_STAIPASSIGNED: return "AP_STAIPASSIGNED";
    default: return "UNKNOWN";
  }
}

// ---------- the router ----------
static void show(int s) { static int shown = WL_STOPPED; if (s != shown) sim::send("L %d", shown = s); }   // for the page. It says more than the board: why there is no connection
static void set(wl_status_t s) { statusNow = s; show(s); }
static bool reachable() { sim::Router r = router(); return WiFi.status() == WL_CONNECTED && r.internet; }
static void lost(int reason) {
  if (joined && !addressAt) forgetAt = sim::realMicros() + 120000000;   // the board waits two minutes: perhaps it comes back with the same address
  joined = false; addressAt = refusedAt = leaveAt = 0;
  tell(ARDUINO_EVENT_WIFI_STA_DISCONNECTED, [&](arduino_event_info_t &i) {
    auto &d = i.wifi_sta_disconnected;
    d.ssid_len = static_cast<uint8_t>(min<size_t>(wantedSsid.size(), 32));
    memcpy(d.ssid, wantedSsid.data(), d.ssid_len); memcpy(d.bssid, routerMac, 6);
    d.reason = static_cast<uint8_t>(reason); d.rssi = static_cast<int8_t>(router().rssi);
  });
}
/** The sketch leaves the network, or stops to look for one. */
static void leave() { if (joined || wanted) lost(joined || refusedAt || missing.empty() ? WIFI_REASON_ASSOC_LEAVE : WIFI_REASON_STA_LEAVING); }
/** When the next try has its answer. For a name that is not there, the board looks on all channels first. */
static uint64_t answerAt(uint64_t found) { sim::Router r = router(); return sim::realMicros() + (r.on && r.ssid == wantedSsid ? found : kSearch); }
static void gotAddress() {
  addressAt = forgetAt = 0;
  set(WL_CONNECTED);
  tell(ARDUINO_EVENT_WIFI_STA_GOT_IP, [&](arduino_event_info_t &i) { i.got_ip.ip_info.ip.addr = WiFi.localIP(); i.got_ip.ip_info.gw.addr = WiFi.gatewayIP(); i.got_ip.ip_info.netmask.addr = WiFi.subnetMask(); i.got_ip.ip_changed = true; });
}

static void forgotten();
void sim::wifiTick() {
  Lock lock(m);
  forgotten();
  sim::clockTick(statusNow == WL_CONNECTED && router().internet);
  if (statusNow == WL_STOPPED && (modeNow & WIFI_MODE_STA) && realMicros() >= stationAt) set(WL_DISCONNECTED);
  uint64_t now = realMicros();
  if (forgetAt && now >= forgetAt) { forgetAt = 0; tell(ARDUINO_EVENT_WIFI_STA_LOST_IP); }
  if (statusNow == WL_NO_SSID_AVAIL && now >= clearAt) { statusNow = WL_DISCONNECTED; }   // the page goes on showing the reason
  if (leaveAt && now >= leaveAt) { leave(); set(WL_DISCONNECTED); wanted = true; tryAt = answerAt(kLeaveAndFind); }
  if (!wanted) return;
  sim::Router r = router();
  bool there = r.on && r.ssid == wantedSsid;
  if (joined) {
    if (there && (r.password.empty() || r.password == joinedPassword)) { if (addressAt && now >= addressAt) gotAddress(); return; }
    // The router is gone, or it has another name or password now. Then it starts again, and sends everybody away.
    if (!r.on) { bool had = statusNow == WL_CONNECTED; set(had ? WL_CONNECTION_LOST : WL_DISCONNECTED); lost(WIFI_REASON_BEACON_TIMEOUT); }
    else { set(WL_DISCONNECTED); lost(WIFI_REASON_AUTH_LEAVE); }
    wanted = autoReconnect; tryAt = now + (there ? kFindAgain : kSearch);
    return;
  }
  if (refusedAt) {
    if (now < refusedAt) return;
    lost(WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT); tryAt = now + 30000;
    return;
  }
  if (now < tryAt) return;
  if (!there) {   // measured on a board: it says "no such network" for some milliseconds, and starts again
    tryAt = now + kSearch;
    if (missing != wantedSsid) { missing = wantedSsid; hint("There is no Wi-Fi network with the name \"%s\" here. WiFi.status() says 6 nearly all the time, as on the board.", wantedSsid.c_str()); }
    set(WL_NO_SSID_AVAIL); clearAt = now + 10000; lost(WIFI_REASON_NO_AP_FOUND); lost(WIFI_REASON_STA_LEAVING);
    return;
  }
  missing.clear();
  if (r.password != wantedPassword && !r.password.empty()) {
    refusedAt = now + kRefuse; show(WL_CONNECT_FAILED);
    if (refused != wantedPassword) { refused = wantedPassword; hint("The Wi-Fi password in the sketch is not the password of the router. WiFi.status() says 6 then, the same number as for a wrong name, as on the board."); }
    return;
  }
  refused.clear();
  joined = true; joinedPassword = r.password; known = wantedSsid;
  tell(ARDUINO_EVENT_WIFI_STA_CONNECTED, [&](arduino_event_info_t &i) {
    auto &c = i.wifi_sta_connected;
    c.ssid_len = static_cast<uint8_t>(min<size_t>(wantedSsid.size(), 32));
    memcpy(c.ssid, wantedSsid.data(), c.ssid_len); memcpy(c.bssid, routerMac, 6);
    c.channel = 6; c.authmode = r.password.empty() ? WIFI_AUTH_OPEN : WIFI_AUTH_WPA2_PSK;
  });
  if (WiFi.localIP()) return gotAddress();   // the sketch has chosen the address: WiFi.config()
  statusNow = WL_IDLE_STATUS; show(WL_DISCONNECTED); addressAt = now + kAddress;
}

// The board keeps the last network in its flash, for WiFi.begin() without a name.
static const char *const kSpace = "nvs.net80211";
static void remember() { Preferences p; if (p.begin(kSpace)) { p.putString("sta.ssid", wantedSsid.c_str()); p.putString("sta.pswd", wantedPassword.c_str()); } }
static bool recall() {
  if (!wantedSsid.empty()) return true;
  Preferences p;
  if (!p.begin(kSpace, true)) return false;
  wantedSsid = p.getString("sta.ssid").c_str(); wantedPassword = p.getString("sta.pswd").c_str();
  return !wantedSsid.empty();
}
/** The first start of the radio takes 0.1 s on a board, and the sketch waits. Never call it with the lock. */
static void warmUp() { static bool warm = false; if (!warm) { warm = true; delay(95); } }
static void on(int part) { if (!modeNow) tell(ARDUINO_EVENT_WIFI_READY); modeNow = static_cast<wifi_mode_t>(modeNow | part); }
static void off(int part) { if (!modeNow) return; modeNow = static_cast<wifi_mode_t>(modeNow & ~part); if (!modeNow) tell(ARDUINO_EVENT_WIFI_OFF); }
static void station() {   // the mode includes the station from now on
  sim::radio(1);
  if (modeNow & WIFI_MODE_STA) return;
  on(WIFI_MODE_STA);
  stationAt = sim::realMicros() + 3000; stationMade = true;
  tell(ARDUINO_EVENT_WIFI_STA_START);
}

wl_status_t WiFiClass::begin(const char *ssid, const char *password, int32_t, const uint8_t *, bool connect) {
  warmUp();
  Lock lock(m);
  if (!ssid || !*ssid || strlen(ssid) > 32) { hint(ssid && *ssid ? "The name of a Wi-Fi network has at most 32 letters." : "WiFi.begin() needs the name of a network."); return WL_CONNECT_FAILED; }
  station();
  std::string p = password ? password : "";
  if (!p.empty() && p.size() < 8) hint("A Wi-Fi password has at least 8 letters.");
  // Also with the same name and password the board leaves the network and joins it again.
  bool again = joined && wantedSsid == ssid;
  leave();
  wantedSsid = ssid; wantedPassword = p; missing.clear();
  if (persistent_) remember();
  set(WL_DISCONNECTED);
  wanted = connect;
  tryAt = answerAt(again ? kLeaveAndFind : known == wantedSsid ? kFindAgain : kFind);
  return WL_DISCONNECTED;
}
wl_status_t WiFiClass::begin() {
  warmUp();
  Lock lock(m);
  station();
  if (!recall()) return statusNow;
  bool again = joined;
  leave(); missing.clear();
  set(WL_DISCONNECTED);
  wanted = true; tryAt = answerAt(again ? kLeaveAndFind : known == wantedSsid ? kFindAgain : kFind);
  return WL_DISCONNECTED;
}
bool WiFiClass::config(IPAddress local, IPAddress gateway, IPAddress subnet, IPAddress dns1, IPAddress dns2) { Lock lock(m); ip_ = local; gateway_ = gateway; subnet_ = subnet; dns_ = dns1; dns2_ = dns2; return true; }
bool WiFiClass::disconnect(bool off, bool erase, unsigned long) {
  Lock lock(m);
  leave();
  wanted = false;
  if (erase) eraseAP();
  if (!(modeNow & WIFI_MODE_STA)) return false;
  if (off) { tell(ARDUINO_EVENT_WIFI_STA_STOP); ::off(WIFI_MODE_STA); }
  set(off ? WL_STOPPED : WL_DISCONNECTED);
  return true;
}
bool WiFiClass::eraseAP() { Lock lock(m); wantedSsid.clear(); wantedPassword.clear(); Preferences p; return p.begin(kSpace) && p.clear(); }
bool WiFiClass::reconnect() { Lock lock(m); if (!recall()) return false; station(); if (joined) { leaveAt = sim::realMicros() + 4000; return true; } leave(); set(WL_DISCONNECTED); wanted = true; tryAt = answerAt(kFindAgain); return true; }
bool WiFiClass::mode(wifi_mode_t mode) {
  if (mode != WIFI_MODE_NULL) { sim::radio(1); warmUp(); }
  Lock lock(m);
  if (mode & WIFI_MODE_STA) station();
  if (mode & WIFI_MODE_AP) on(WIFI_MODE_AP);
  if (!(mode & WIFI_MODE_STA) && (modeNow & WIFI_MODE_STA)) disconnect(true);
  if (!(mode & WIFI_MODE_AP)) { if (ap.on) softAPdisconnect(); else off(WIFI_MODE_AP); }
  return true;
}
wifi_mode_t WiFiClass::getMode() { Lock lock(m); return modeNow; }
wl_status_t WiFiClass::status() { sim::checkpoint(); Lock lock(m); return statusNow; }
uint8_t WiFiClass::waitForConnectResult(unsigned long timeout) { uint32_t t = millis(); if (!(getMode() & WIFI_MODE_STA)) return WL_DISCONNECTED; while (status() != WL_CONNECTED && status() != WL_CONNECT_FAILED && millis() - t < timeout) delay(50); return status(); }
bool WiFiClass::setAutoReconnect(bool on) { ::autoReconnect = on; return true; }
bool WiFiClass::getAutoReconnect() { return autoReconnect; }
bool WiFiClass::setHostname(const char *name) { boardName = name ? name : ""; return true; }
const char *WiFiClass::getHostname() {
  Lock lock(m);
  if (boardName.empty()) { uint8_t mac[6]; char t[16]; esp_read_mac(mac, ESP_MAC_WIFI_STA); snprintf(t, sizeof t, "esp32-%02X%02X%02X", mac[3], mac[4], mac[5]); boardName = t; }
  return boardName.c_str();
}
String WiFiClass::SSID() const { Lock lock(m); return joined ? String(wantedSsid) : String(); }
String WiFiClass::psk() const { Lock lock(m); return String(wantedPassword); }
static String text(const uint8_t *mac) { char t[18]; snprintf(t, sizeof t, "%02X:%02X:%02X:%02X:%02X:%02X", mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]); return String(t); }
static uint8_t *copy(const uint8_t *mac, uint8_t *out) { static uint8_t own[6]; if (!out) out = own; memcpy(out, mac, 6); return out; }
uint8_t *WiFiClass::BSSID(uint8_t *out) { return isConnected() ? copy(routerMac, out) : nullptr; }
String WiFiClass::BSSIDstr() { return isConnected() ? text(routerMac) : String(); }
int8_t WiFiClass::RSSI() { return status() == WL_CONNECTED ? static_cast<int8_t>(router().rssi) : 0; }
int32_t WiFiClass::channel() { return isConnected() ? 6 : ap.on ? ap.channel : channel_; }
IPAddress WiFiClass::localIP() { if (ip_ && (getMode() & WIFI_MODE_STA)) return ip_; return status() == WL_CONNECTED ? IPAddress(192, 168, 4, 20) : IPAddress(); }
IPAddress WiFiClass::gatewayIP() { if (status() != WL_CONNECTED) return IPAddress(); return ip_ ? gateway_ : IPAddress(192, 168, 4, 1); }
IPAddress WiFiClass::subnetMask() { if (status() != WL_CONNECTED) return IPAddress(); return ip_ ? subnet_ : IPAddress(255, 255, 255, 0); }
IPAddress WiFiClass::dnsIP(uint8_t number) { if (number) return isConnected() ? dns2_ : IPAddress(); return dns_ && isConnected() ? dns_ : gatewayIP(); }
static IPAddress combine(IPAddress ip, IPAddress mask, bool last) { return IPAddress(static_cast<uint32_t>(last ? ip | ~mask : ip & mask)); }
IPAddress WiFiClass::broadcastIP() { return isConnected() ? combine(localIP(), subnetMask(), true) : IPAddress(); }
IPAddress WiFiClass::networkID() { return isConnected() ? combine(localIP(), subnetMask(), false) : IPAddress(); }
/** Before the station is there, the board knows no address for it. */
static bool ownMac(uint8_t *mac) {
  if (stationMade) { esp_read_mac(mac, ESP_MAC_WIFI_STA); return true; }
  memset(mac, 0, 6);
  hint("WiFi.macAddress() is 00:00:00:00:00:00 before WiFi.mode(WIFI_STA) or WiFi.begin(), as on the board.");
  return false;
}
uint8_t *WiFiClass::macAddress(uint8_t *out) { uint8_t mac[6]; return ownMac(mac) ? copy(mac, out) : nullptr; }
String WiFiClass::macAddress() { uint8_t mac[6]; ownMac(mac); return text(mac); }
void WiFiClass::printDiag(Print &out) { static const char *names[] = {"NULL", "STA", "AP", "STA+AP"}; out.printf("Mode: %s\nChannel: %d\nSSID (%u): %s\n", names[getMode() & 3], static_cast<int>(channel()), static_cast<unsigned>(wantedSsid.size()), wantedSsid.c_str()); }
const char *WiFiClass::disconnectReasonName(wifi_err_reason_t reason) {
  switch (reason) {
    case WIFI_REASON_ASSOC_LEAVE: return "ASSOC_LEAVE";
    case WIFI_REASON_4WAY_HANDSHAKE_TIMEOUT: return "4WAY_HANDSHAKE_TIMEOUT";
    case WIFI_REASON_BEACON_TIMEOUT: return "BEACON_TIMEOUT";
    case WIFI_REASON_NO_AP_FOUND: return "NO_AP_FOUND";
    case WIFI_REASON_AUTH_FAIL: return "AUTH_FAIL";
    case WIFI_REASON_STA_LEAVING: return "STA_LEAVING";
    default: return "UNSPECIFIED";
  }
}
/** Without internet the board asks for the address of a name four times. It gives up after seven seconds, and loop() waits so long. */
static bool internet(uint32_t most = 7000) {
  for (uint32_t t = millis(); !reachable(); delay(50)) if (WiFi.status() != WL_CONNECTED || millis() - t > most) return false;
  return true;
}
int WiFiClass::hostByName(const char *host, IPAddress &result) {
  if (!host) return 0;
  if (result.fromString(host)) return 1;
  uint32_t ip = 0;
  if (!isConnected() || !internet() || !port::findHost(host, &ip)) { result = IPAddress(); return -54; }   // as the board says it, also for a name that nobody knows
  result = IPAddress(ip);
  return 1;
}

// ---------- which networks are there ----------
static struct { uint64_t ready = 0; bool started = false, done = false, found = false; sim::Router router; } scan;
static void look() { scan.router = router(); scan.found = scan.router.on; scan.done = true; scan.started = false; tell(ARDUINO_EVENT_WIFI_SCAN_DONE, [](arduino_event_info_t &i) { i.wifi_scan_done.number = scan.found; }); }
int16_t WiFiClass::scanNetworks(bool async, bool, bool, uint32_t, uint8_t, const char *, const uint8_t *) {
  warmUp();
  { Lock lock(m); station(); scan.started = true; scan.done = false; scan.ready = sim::realMicros() + kScan; }
  if (async) return WIFI_SCAN_RUNNING;
  delay(kScan / 1000);
  return scanComplete();
}
int16_t WiFiClass::scanComplete() {
  Lock lock(m);
  if (scan.started && sim::realMicros() + 1000 >= scan.ready) look();
  return scan.done ? scan.found : scan.started ? WIFI_SCAN_RUNNING : WIFI_SCAN_FAILED;
}
void WiFiClass::scanDelete() { Lock lock(m); scan.done = scan.found = false; }
String WiFiClass::SSID(uint8_t i) { return i == 0 && scan.found ? String(scan.router.ssid) : String(); }
int32_t WiFiClass::RSSI(uint8_t i) { return i == 0 && scan.found ? scan.router.rssi : 0; }
wifi_auth_mode_t WiFiClass::encryptionType(uint8_t) { return scan.router.password.empty() ? WIFI_AUTH_OPEN : WIFI_AUTH_WPA2_PSK; }
uint8_t *WiFiClass::BSSID(uint8_t i, uint8_t *out) { return i == 0 && scan.found ? copy(routerMac, out) : nullptr; }
String WiFiClass::BSSIDstr(uint8_t i) { return i == 0 && scan.found ? text(routerMac) : String(); }
int32_t WiFiClass::channel(uint8_t i) { return i == 0 && scan.found ? 6 : 0; }
uint8_t WiFiMulti::run(uint32_t timeout, bool) {
  if (WiFi.isConnected()) { for (auto &e : list_) if (e.ssid == WiFi.SSID()) return WL_CONNECTED; WiFi.disconnect(); }
  int found = WiFi.scanNetworks();
  for (int i = 0; i < found; i++) for (auto &e : list_) if (e.ssid == WiFi.SSID(static_cast<uint8_t>(i))) {
    WiFi.begin(e.ssid, e.password);
    for (uint32_t t = millis(); !WiFi.isConnected() && millis() - t < timeout; delay(10)) {}
    return WiFi.status();
  }
  return found ? static_cast<uint8_t>(WiFi.status()) : static_cast<uint8_t>(WL_NO_SSID_AVAIL);
}

// ---------- an own network ----------
bool WiFiClass::softAP(const char *ssid, const char *password, int channel, int, int, bool) {
  warmUp();
  Lock lock(m);
  std::string p = password ? password : "";
  if (!ssid || !*ssid || strlen(ssid) > 32) { hint("WiFi.softAP() needs a name with 1 to 32 letters."); return false; }
  if (!p.empty() && (p.size() < 8 || p.size() > 63)) { hint("WiFi.softAP(): the password needs 8 to 63 letters. Without a password the network is open."); return false; }
  bool first = !ap.on;
  ap.on = true; ap.ssid = ssid; ap.password = p; ap.channel = channel;
  on(WIFI_MODE_AP);
  sim::send("A s%s p%s", sim::hex(ap.ssid).c_str(), sim::hex(p).c_str());
  if (first) tell(ARDUINO_EVENT_WIFI_AP_START);
  return true;
}
bool WiFiClass::softAPConfig(IPAddress local, IPAddress, IPAddress subnet, IPAddress, IPAddress) { Lock lock(m); ap.ip = local; ap.subnet = subnet; on(WIFI_MODE_AP); return true; }
bool WiFiClass::softAPdisconnect(bool) {
  Lock lock(m);
  if (ap.on) { ap.on = ap.guest = false; sim::send("A"); tell(ARDUINO_EVENT_WIFI_AP_STOP); }
  off(WIFI_MODE_AP);
  return true;
}
uint8_t WiFiClass::softAPgetStationNum() { sim::checkpoint(); Lock lock(m); return ap.on && ap.guest; }
IPAddress WiFiClass::softAPIP() { Lock lock(m); return ap.ip; }
IPAddress WiFiClass::softAPSubnetMask() { Lock lock(m); return ap.subnet; }
IPAddress WiFiClass::softAPBroadcastIP() { Lock lock(m); return combine(ap.ip, ap.subnet, true); }
IPAddress WiFiClass::softAPNetworkID() { Lock lock(m); return combine(ap.ip, ap.subnet, false); }
String WiFiClass::softAPSSID() const { Lock lock(m); return String(ap.ssid); }
uint8_t *WiFiClass::softAPmacAddress(uint8_t *out) { uint8_t mac[6]; esp_read_mac(mac, ESP_MAC_WIFI_SOFTAP); return copy(mac, out); }
String WiFiClass::softAPmacAddress() { uint8_t mac[6]; esp_read_mac(mac, ESP_MAC_WIFI_SOFTAP); return text(mac); }

// ---------- names that nobody outside can see ----------
MDNSResponder MDNS;
bool MDNSResponder::begin(const char *name) { hint("The name %s.local works only with a real board. The page of the simulator shows the address that works here.", name ? name : ""); return name && *name; }
bool DNSServer::start(uint16_t, const String &, const IPAddress &) { up_ = true; return true; }
UpdateClass Update;
bool UpdateClass::begin(size_t, int, int, uint8_t, const char *) { hint("Updates over Wi-Fi are not simulated. Use the button Run."); return false; }
ArduinoOTAClass ArduinoOTA;
void ArduinoOTAClass::begin() { hint("Updates over Wi-Fi (ArduinoOTA) are not simulated. The button Run is the upload. Everything else in the sketch works."); }

// ---------- the driver under the class WiFi ----------
extern "C" {
esp_err_t esp_wifi_init(const wifi_init_config_t *) { return ESP_OK; }
esp_err_t esp_wifi_deinit(void) { return ESP_OK; }
esp_err_t esp_wifi_start(void) { return ESP_OK; }
esp_err_t esp_wifi_stop(void) { WiFi.mode(WIFI_MODE_NULL); return ESP_OK; }
esp_err_t esp_wifi_connect(void) { return WiFi.reconnect() ? ESP_OK : ESP_ERR_WIFI_SSID; }
esp_err_t esp_wifi_disconnect(void) { return WiFi.disconnect() ? ESP_OK : ESP_ERR_WIFI_MODE; }
esp_err_t esp_wifi_set_mode(wifi_mode_t mode) { return WiFi.mode(mode) ? ESP_OK : ESP_FAIL; }
esp_err_t esp_wifi_get_mode(wifi_mode_t *mode) { *mode = WiFi.getMode(); return ESP_OK; }
esp_err_t esp_wifi_set_storage(wifi_storage_t storage) { WiFi.persistent(storage == WIFI_STORAGE_FLASH); return ESP_OK; }
esp_err_t esp_wifi_set_ps(wifi_ps_type_t type) { WiFi.setSleep(type); return ESP_OK; }
esp_err_t esp_wifi_get_ps(wifi_ps_type_t *type) { *type = WiFi.getSleep(); return ESP_OK; }
esp_err_t esp_wifi_set_channel(uint8_t primary, wifi_second_chan_t second) { WiFi.setChannel(primary, second); return ESP_OK; }
esp_err_t esp_wifi_get_channel(uint8_t *primary, wifi_second_chan_t *second) { if (primary) *primary = static_cast<uint8_t>(WiFi.channel()); if (second) *second = WIFI_SECOND_CHAN_NONE; return ESP_OK; }
esp_err_t esp_wifi_set_mac(wifi_interface_t ifx, const uint8_t mac[6]);   // in chip.cpp
esp_err_t esp_wifi_get_mac(wifi_interface_t ifx, uint8_t mac[6]) { return esp_read_mac(mac, ifx == WIFI_IF_AP ? ESP_MAC_WIFI_SOFTAP : ESP_MAC_WIFI_STA); }
esp_err_t esp_wifi_set_protocol(wifi_interface_t, uint8_t) { return ESP_OK; }
esp_err_t esp_wifi_set_bandwidth(wifi_interface_t, wifi_bandwidth_t) { return ESP_OK; }
static wifi_country_t country = {"01", 1, 11, 20, WIFI_COUNTRY_POLICY_AUTO};
esp_err_t esp_wifi_set_country(const wifi_country_t *c) { country = *c; return ESP_OK; }
esp_err_t esp_wifi_get_country(wifi_country_t *c) { *c = country; return ESP_OK; }
esp_err_t esp_wifi_set_country_code(const char *code, bool) { if (!code || strlen(code) < 2) return ESP_ERR_INVALID_ARG; memcpy(country.cc, code, 2); return ESP_OK; }
esp_err_t esp_wifi_set_max_tx_power(int8_t power) { WiFi.setTxPower(static_cast<wifi_power_t>(power)); return ESP_OK; }
esp_err_t esp_wifi_get_config(wifi_interface_t ifx, wifi_config_t *config) {
  Lock lock(m);
  memset(config, 0, sizeof *config);
  if (ifx == WIFI_IF_AP) { memcpy(config->ap.ssid, ap.ssid.data(), min<size_t>(32, ap.ssid.size())); memcpy(config->ap.password, ap.password.data(), min<size_t>(64, ap.password.size())); config->ap.channel = static_cast<uint8_t>(ap.channel); return ESP_OK; }
  recall();
  memcpy(config->sta.ssid, wantedSsid.data(), min<size_t>(32, wantedSsid.size())); memcpy(config->sta.password, wantedPassword.data(), min<size_t>(64, wantedPassword.size()));
  return ESP_OK;
}
esp_err_t esp_wifi_set_config(wifi_interface_t ifx, wifi_config_t *config) {
  Lock lock(m);
  auto text = [](const uint8_t *s, size_t most) { return std::string(reinterpret_cast<const char *>(s), strnlen(reinterpret_cast<const char *>(s), most)); };
  if (ifx == WIFI_IF_AP) return WiFi.softAP(text(config->ap.ssid, 32).c_str(), text(config->ap.password, 64).c_str(), config->ap.channel) ? ESP_OK : ESP_FAIL;
  wantedSsid = text(config->sta.ssid, 32); wantedPassword = text(config->sta.password, 64);
  remember();
  return ESP_OK;
}
esp_err_t esp_wifi_sta_get_ap_info(wifi_ap_record_t *info) {
  if (!WiFi.isConnected()) return ESP_ERR_WIFI_NOT_CONNECT;
  memset(info, 0, sizeof *info);
  memcpy(info->bssid, routerMac, 6); strncpy(reinterpret_cast<char *>(info->ssid), WiFi.SSID().c_str(), 32);
  info->primary = 6; info->rssi = WiFi.RSSI(); info->authmode = router().password.empty() ? WIFI_AUTH_OPEN : WIFI_AUTH_WPA2_PSK;
  return ESP_OK;
}
esp_err_t esp_wifi_ap_get_sta_list(wifi_sta_list_t *list) { memset(list, 0, sizeof *list); list->num = WiFi.softAPgetStationNum(); memcpy(list->sta[0].mac, guestMac, 6); list->sta[0].rssi = -40; return ESP_OK; }
esp_err_t esp_wifi_deauth_sta(uint16_t) { return ESP_OK; }
esp_err_t esp_wifi_set_promiscuous(bool on) { if (on) hint("Listening to all Wi-Fi messages (promiscuous mode) is not simulated."); return on ? ESP_ERR_NOT_SUPPORTED : ESP_OK; }
esp_err_t esp_wifi_config_espnow_rate(wifi_interface_t, wifi_phy_rate_t) { return ESP_OK; }
esp_err_t esp_wifi_restore(void) { return WiFi.eraseAP() ? ESP_OK : ESP_FAIL; }
}

// ---------- TCP and TLS ----------
static std::string hex(const std::string &s) { static const char *d = "0123456789abcdef"; std::string o; for (unsigned char c : s) { o += d[c >> 4]; o += d[c & 15]; } return o; }
NetworkClient::Socket::~Socket() { if (fd >= 0) port::closeSocket(fd); }
NetworkClient::NetworkClient(int socket) : socket_(std::make_shared<Socket>(socket)) {}
int NetworkClient::fd() const { return socket_ ? socket_->fd : -1; }
IPAddress NetworkClient::remoteIP() const { return socket_ ? socket_->ip : IPAddress(); }
uint16_t NetworkClient::remotePort() const { return socket_ ? socket_->port : 0; }
IPAddress NetworkClient::localIP() const { return socket_ ? WiFi.isConnected() ? WiFi.localIP() : WiFi.softAPIP() : IPAddress(); }
uint16_t NetworkClient::localPort() const { return socket_ ? 50000 + static_cast<uint16_t>(socket_->fd) : 0; }
std::string NetworkClient::request(const char *host, uint16_t port) { return "tcp " + hex(host) + " " + std::to_string(port) + " - " + std::to_string(connectMs_); }
std::string NetworkClientSecure::request(const char *host, uint16_t port) {
  return std::string(insecure_ ? "tls-insecure " : "tls ") + hex(host) + " " + std::to_string(port) + " " + (ca_.empty() ? "-" : hex(ca_)) + " " + std::to_string(connectMs_) + " " + std::to_string(handshakeMs_) + (certificate_.empty() || key_.empty() ? "" : " " + hex(certificate_) + " " + hex(key_));
}
int NetworkClientSecure::connect(const char *host, uint16_t port) {
  if (ca_.empty() && !insecure_ && !bundle_) { hint("WiFiClientSecure needs setCACert() before connect(). Without it the board refuses to connect."); tlsCode = -1; tlsError = "no certificate set"; return 0; }
  return NetworkClient::connect(host, port);
}
bool NetworkClientSecure::verify(const char *, const char *) { hint("The check with a fingerprint is not simulated, so verify() says no. Use setCACert() with the certificate of the server."); return false; }
// The Arduino IDE puts a file with all public certificates into the program under these names. Here they come from Node.js.
extern const uint8_t simBundle[] asm("_binary_x509_crt_bundle_start"), simBundleEnd[] asm("_binary_x509_crt_bundle_end");
const uint8_t simBundle[1] = {0}, simBundleEnd[1] = {0};
int NetworkClientSecure::lastError(char *out, size_t size) { if (out && size) snprintf(out, size, "%s", tlsError.c_str()); return tlsCode; }

/** The simulator answers in time, see server/netbridge.mjs. */
static std::string firstLine(int fd) {
  std::string answer;
  while (fd >= 0 && (answer.empty() || answer.back() != '\n')) {
    char c;
    int n = port::waitFor(fd, 50) ? port::receive(fd, &c, 1) : 0;
    if (n > 0) answer += c;
    else if (n < 0) return "";
  }
  return answer;
}
int NetworkClient::connect(const char *host, uint16_t port) {
  stop();
  tlsCode = 0;
  tlsError.clear();
  IPAddress number;   // without a name there is no search for an address, so it can end sooner
  if (!host || !internet(number.fromString(host) ? static_cast<uint32_t>(constrain(connectMs_, 0, 7000)) : 7000)) { tlsCode = -1; return 0; }
  auto s = std::make_shared<Socket>(sim::openServer(request(host, port)));
  std::string answer = firstLine(s->fd);
  if (answer.empty()) { tlsCode = -1; return 0; }
  if (answer != "ok\n") {  // "no reason" or "certificate reason"
    size_t space = answer.find(' ');
    std::string reason = answer.substr(space + 1, answer.size() - space - 2);
    bool certificate = answer[0] == 'c';
    tlsCode = certificate ? -0x2700 : -1;  // number and text as on the board
    tlsError = certificate ? "X509 - Certificate verification failed, e.g. CRL, CA or signature check failed" : reason;
    hint("Connection to %s:%u failed: %s", host, port, reason.c_str());
    return 0;
  }
  IPAddress ip;
  if (ip.fromString(host)) s->ip = ip; else { uint32_t found; if (port::findHost(host, &found)) s->ip = IPAddress(found); }
  s->port = port;
  socket_ = s;
  return 1;
}
size_t NetworkClient::write(const uint8_t *data, size_t size) {
  size_t at = 0;
  for (uint32_t t = millis(); socket_ && at < size;) {
    int n = port::send(socket_->fd, data + at, size - at);
    if (n < 0) { stop(); break; }
    if (!n) { if (millis() - t > 5000) break; port::sleep(500); }
    at += n;
  }
  return at;
}
size_t NetworkClient::write(Stream &from) {
  uint8_t buffer[1436];
  size_t sum = 0;
  for (size_t n; from.available() && (n = from.readBytes(buffer, min<size_t>(sizeof buffer, static_cast<size_t>(from.available())))) > 0; sum += n) if (write(buffer, n) != n) break;
  return sum;
}
size_t NetworkClient::readBytes(char *out, size_t size) {
  size_t at = 0;
  for (uint32_t t = millis(); at < size && socket_;) {
    int n = port::receive(socket_->fd, out + at, size - at);
    if (n < 0) break;
    if (n > 0) { at += static_cast<size_t>(n); t = millis(); continue; }
    if (millis() - t >= timeout_) break;
    port::waitFor(socket_->fd, 5);
  }
  return at;
}
int NetworkClient::available() { return socket_ ? port::bytesWaiting(socket_->fd) : 0; }
int NetworkClient::read() { uint8_t c; return read(&c, 1) == 1 ? c : -1; }
int NetworkClient::read(uint8_t *out, size_t size) { int n = socket_ ? port::receive(socket_->fd, out, size) : -1; return n > 0 ? n : -1; }
int NetworkClient::peek() { uint8_t c; return socket_ && port::receive(socket_->fd, &c, 1, true) == 1 ? c : -1; }
void NetworkClient::stop() { socket_.reset(); }
uint8_t NetworkClient::connected() {
  sim::checkpoint();
  uint8_t c;
  if (socket_ && port::receive(socket_->fd, &c, 1, true) < 0) stop();
  return socket_ != nullptr;
}

// ---------- servers in the sketch ----------
struct Waiting { std::string id; uint64_t since; };
static std::map<int, std::deque<Waiting>> doors;   // port -> visitors that wait
static void forgotten() {
  for (auto &d : doors) if (!d.second.empty() && sim::realMicros() - d.second.front().since > 4000000) hint("Somebody opened the web page of the board, but the sketch does not answer. Does loop() call server.handleClient() often, without a long delay()?");
}
void sim::visitor(int port, const std::string &id) {
  Lock lock(m);
  auto door = doors.find(port);
  if (door == doors.end()) return;
  door->second.push_back({id, sim::realMicros()});
  if (ap.on && !ap.guest) {
    ap.guest = true;
    tell(ARDUINO_EVENT_WIFI_AP_STACONNECTED, [](arduino_event_info_t &i) { memcpy(i.wifi_ap_staconnected.mac, guestMac, 6); i.wifi_ap_staconnected.aid = 1; });
    tell(ARDUINO_EVENT_WIFI_AP_STAIPASSIGNED, [](arduino_event_info_t &i) { i.wifi_ap_staipassigned.ip.addr = IPAddress(192, 168, 4, 2); memcpy(i.wifi_ap_staipassigned.mac, guestMac, 6); });
  }
}
void NetworkServer::begin(uint16_t port) {
  if (port) port_ = port;
  if (open_) return;
  Lock lock(m);
  if (doors.count(port_)) { hint("Two servers of the sketch use port %u. Only the first one works.", port_); return; }
  doors[port_]; open_ = true;
  sim::send("O %u", port_);
}
bool NetworkServer::hasClient() { sim::checkpoint(); Lock lock(m); return open_ && !doors[port_].empty(); }
NetworkClient NetworkServer::accept() {
  std::string id;
  sim::checkpoint();
  { Lock lock(m); if (!open_ || doors[port_].empty()) return NetworkClient(); id = doors[port_].front().id; doors[port_].pop_front(); }
  int fd = sim::openServer("accept " + id + " " + (WiFi.isConnected() ? WiFi.localIP() : WiFi.softAPIP()).toString().c_str());
  if (firstLine(fd) != "ok\n") { if (fd >= 0) port::closeSocket(fd); return NetworkClient(); }
  NetworkClient visitor(fd);
  visitor.setNoDelay(noDelay_);
  visitor.simFrom(IPAddress(192, 168, 4, 2), static_cast<uint16_t>(50000 + atoi(id.c_str()) % 10000));
  return visitor;
}
void NetworkServer::end() { if (!open_) return; open_ = false; Lock lock(m); doors.erase(port_); sim::send("o %u", port_); }

// ---------- UDP ----------
// The port number of the sketch is not used: nobody outside could reach the simulated address anyway.
uint8_t NetworkUDP::begin(uint16_t) { stop(); fd_ = port::udpSocket(); return fd_ >= 0; }
void NetworkUDP::stop() { if (fd_ >= 0) port::closeSocket(fd_); fd_ = -1; in_.clear(); out_.clear(); time_.clear(); at_ = 0; }
int NetworkUDP::beginPacket(IPAddress ip, uint16_t port) { if (fd_ < 0 && !begin(0)) return 0; toIp_ = ip; toPort_ = port; out_.clear(); return reachable(); }
/** The simulator answers for a time server itself, so the well-known ones need no address, and the time also works without the internet. */
static bool timeServer(const char *host, uint16_t port) {
  if (port != 123 || !host || !reachable()) return false;
  std::string name = host;
  for (const char *end : {"arduino.cc", "ntp.org", "nist.gov", "google.com", "cloudflare.com", "windows.com", "apple.com"}) { size_t n = strlen(end); if (name.size() >= n && !name.compare(name.size() - n, n, end)) return true; }
  return false;
}
int NetworkUDP::beginPacket(const char *host, uint16_t port) {
  IPAddress ip(192, 0, 2, 123);   // an address that belongs to nobody
  return timeServer(host, port) || WiFi.hostByName(host, ip) == 1 ? beginPacket(ip, port) : 0;
}
/** The answer of a time server, made from the clock of this computer. Some networks block the real ones, and Arduino Cloud needs the time for the login. */
static std::string timeAnswer(const std::string &question) {
  std::string a(48, '\0');
  auto now = std::chrono::duration_cast<std::chrono::microseconds>(std::chrono::system_clock::now().time_since_epoch()).count();
  uint64_t stamp = (static_cast<uint64_t>(now / 1000000) + 2208988800ULL) << 32 | (static_cast<uint64_t>(now % 1000000) << 32) / 1000000;   // since 1900
  a[0] = static_cast<char>((question[0] & 0x38) | 4);   // the version of the question, "I am a server"
  a[1] = 2;
  for (int start : {16, 32, 40}) for (int i = 0; i < 8; i++) a[start + i] = static_cast<char>(stamp >> (56 - 8 * i));
  a.replace(24, 8, question, 40, 8);
  return a;
}
int NetworkUDP::endPacket() {
  if (fd_ < 0 || !reachable()) return 0;
  if (toPort_ == 123 && out_.size() >= 48) { time_ = timeAnswer(out_); return 1; }
  return port::sendTo(fd_, static_cast<uint32_t>(toIp_), toPort_, out_.data(), out_.size());
}
int NetworkUDP::parsePacket() {
  if (fd_ < 0) return 0;
  if (!time_.empty()) {
    in_.swap(time_); time_.clear();
    at_ = 0; fromIp_ = toIp_; fromPort_ = 123;
    return static_cast<int>(in_.size());
  }
  char buffer[2000];
  uint32_t ip;
  int n = port::receiveFrom(fd_, buffer, sizeof buffer, &ip, &fromPort_);
  if (n <= 0) { port::sleep(200); return 0; }
  in_.assign(buffer, n);
  at_ = 0;
  fromIp_ = IPAddress(ip);
  return n;
}
int NetworkUDP::read(unsigned char *out, size_t size) { size_t n = min<size_t>(size, available()); memcpy(out, in_.data() + at_, n); at_ += n; return static_cast<int>(n); }
