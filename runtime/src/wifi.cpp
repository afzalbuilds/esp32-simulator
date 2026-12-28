// Wi-Fi, TCP, TLS and UDP.
#include <chrono>
#include <mutex>

#include "../include/Arduino.h"
#include "../include/WiFi.h"
#include "../include/WiFiClientSecure.h"
#include "port.h"
#include "sim.h"

using sim::hint;
using sim::router;

WiFiClass WiFi;
static std::recursive_mutex m;
static std::string wantedSsid, wantedPassword, hostname = "tuts-esp32-simulator", tlsError;
static int tlsCode = 0;
static wifi_mode_t modeNow = WIFI_MODE_NULL;
static wl_status_t statusNow = WL_STOPPED;
static bool wanted = false, autoReconnect = true;
static uint64_t tryAt = 0;

static void set(wl_status_t s) {
  if (s == statusNow) return;
  statusNow = s;
  sim::send("L %d", s);
}
static bool reachable() { sim::Router r = router(); return WiFi.status() == WL_CONNECTED && r.internet; }

void sim::wifiTick() {
  std::lock_guard<std::recursive_mutex> lock(m);
  if (!wanted) return;
  sim::Router r = router();
  if (statusNow == WL_CONNECTED) {
    if (!r.on || r.ssid != wantedSsid) { set(WL_CONNECTION_LOST); wanted = autoReconnect; tryAt = realMicros() + 2000000; }
    return;
  }
  if (realMicros() < tryAt) return;
  tryAt = realMicros() + 2500000;
  if (!r.on || r.ssid != wantedSsid) { set(WL_NO_SSID_AVAIL); return; }
  if (r.password != wantedPassword && !r.password.empty()) {
    set(WL_CONNECT_FAILED);
    hint("The Wi-Fi password in the sketch is not the password of the router.");
    return;
  }
  set(WL_CONNECTED);
}

wl_status_t WiFiClass::begin(const char *ssid, const char *password, int32_t, const uint8_t *, bool connect) {
  std::lock_guard<std::recursive_mutex> lock(m);
  if (!ssid || !*ssid) { hint("WiFi.begin() needs the name of a network."); return WL_CONNECT_FAILED; }
  if (modeNow == WIFI_MODE_NULL) modeNow = WIFI_MODE_STA;
  std::string p = password ? password : "";
  if (statusNow == WL_CONNECTED && wantedSsid == ssid && wantedPassword == p) return statusNow;
  wantedSsid = ssid; wantedPassword = p;
  set(WL_DISCONNECTED);
  wanted = connect;
  tryAt = sim::realMicros() + 1200000;  // joining takes a moment on the board too
  return statusNow;
}
bool WiFiClass::disconnect(bool off, bool) { std::lock_guard<std::recursive_mutex> lock(m); wanted = false; if (off) modeNow = WIFI_MODE_NULL; set(off ? WL_STOPPED : WL_DISCONNECTED); return true; }
bool WiFiClass::reconnect() { std::lock_guard<std::recursive_mutex> lock(m); if (wantedSsid.empty()) return false; set(WL_DISCONNECTED); wanted = true; tryAt = sim::realMicros() + 1200000; return true; }
bool WiFiClass::mode(wifi_mode_t mode) {
  if (mode == WIFI_MODE_AP || mode == WIFI_MODE_APSTA) { hint("The simulator cannot open its own Wi-Fi network (access point)."); return false; }
  std::lock_guard<std::recursive_mutex> lock(m);
  if (mode == WIFI_MODE_NULL) return disconnect(true);
  modeNow = mode;
  if (statusNow == WL_STOPPED) set(WL_DISCONNECTED);
  return true;
}
wifi_mode_t WiFiClass::getMode() { std::lock_guard<std::recursive_mutex> lock(m); return modeNow; }
wl_status_t WiFiClass::status() { std::lock_guard<std::recursive_mutex> lock(m); return statusNow; }
uint8_t WiFiClass::waitForConnectResult(unsigned long timeout) { uint32_t t = millis(); while (status() != WL_CONNECTED && millis() - t < timeout) delay(50); return status(); }
bool WiFiClass::setAutoReconnect(bool on) { autoReconnect = on; return true; }
bool WiFiClass::getAutoReconnect() { return autoReconnect; }
bool WiFiClass::setHostname(const char *name) { hostname = name ? name : ""; return true; }
const char *WiFiClass::getHostname() { return hostname.c_str(); }
String WiFiClass::SSID() const { std::lock_guard<std::recursive_mutex> lock(m); return statusNow == WL_CONNECTED ? String(wantedSsid) : String(); }
int8_t WiFiClass::RSSI() { return status() == WL_CONNECTED ? static_cast<int8_t>(router().rssi) : 0; }
IPAddress WiFiClass::localIP() { return status() == WL_CONNECTED ? IPAddress(192, 168, 4, 20) : IPAddress(); }
IPAddress WiFiClass::gatewayIP() { return status() == WL_CONNECTED ? IPAddress(192, 168, 4, 1) : IPAddress(); }
IPAddress WiFiClass::subnetMask() { return status() == WL_CONNECTED ? IPAddress(255, 255, 255, 0) : IPAddress(); }
IPAddress WiFiClass::dnsIP(uint8_t) { return gatewayIP(); }
String WiFiClass::macAddress() { return "02:5A:5E:00:00:01"; }
/** Without internet the board asks for the address of a name four times. It gives up after seven seconds, and loop() waits so long. */
static bool internet() {
  for (uint32_t t = millis(); !reachable(); delay(50)) if (WiFi.status() != WL_CONNECTED || millis() - t > 7000) return false;
  return true;
}
int WiFiClass::hostByName(const char *host, IPAddress &result) {
  if (!host) return 0;
  if (result.fromString(host)) return 1;
  if (!internet()) return 0;
  uint32_t ip;
  if (!port::findHost(host, &ip)) return 0;
  result = IPAddress(ip);
  return 1;
}
int16_t WiFiClass::scanNetworks() { if (getMode() == WIFI_MODE_NULL) mode(WIFI_STA); delay(1500); return router().on ? 1 : 0; }
String WiFiClass::SSID(uint8_t i) { return i == 0 ? String(router().ssid) : String(); }
int32_t WiFiClass::RSSI(uint8_t i) { return i == 0 ? router().rssi : 0; }
wifi_auth_mode_t WiFiClass::encryptionType(uint8_t) { return router().password.empty() ? WIFI_AUTH_OPEN : WIFI_AUTH_WPA2_PSK; }

// ---------- TCP and TLS ----------
static std::string hex(const std::string &s) { static const char *d = "0123456789abcdef"; std::string o; for (unsigned char c : s) { o += d[c >> 4]; o += d[c & 15]; } return o; }
NetworkClient::Socket::~Socket() { if (fd >= 0) port::closeSocket(fd); }
std::string NetworkClient::request(const char *host, uint16_t port) { return "tcp " + hex(host) + " " + std::to_string(port) + " - " + std::to_string(connectMs_); }
std::string NetworkClientSecure::request(const char *host, uint16_t port) {
  return std::string(insecure_ ? "tls-insecure " : "tls ") + hex(host) + " " + std::to_string(port) + " " + (ca_.empty() ? "-" : hex(ca_)) + " " + std::to_string(connectMs_) + " " + std::to_string(handshakeMs_);
}
int NetworkClientSecure::connect(const char *host, uint16_t port) {
  if (ca_.empty() && !insecure_) { hint("WiFiClientSecure needs setCACert() before connect(). Without it the board refuses to connect."); tlsCode = -1; tlsError = "no certificate set"; return 0; }
  return NetworkClient::connect(host, port);
}
int NetworkClientSecure::lastError(char *out, size_t size) { if (out && size) snprintf(out, size, "%s", tlsError.c_str()); return tlsCode; }

int NetworkClient::connect(const char *host, uint16_t port) {
  stop();
  tlsCode = 0;
  tlsError.clear();
  if (!host || !internet()) { tlsCode = -1; return 0; }
  auto s = std::make_shared<Socket>(sim::openServer(request(host, port)));
  if (s->fd < 0) return 0;
  std::string answer;
  while (answer.empty() || answer.back() != '\n') {  // the simulator answers in time, see server/netbridge.mjs
    char c;
    int n = port::waitFor(s->fd, 50) ? port::receive(s->fd, &c, 1) : 0;
    if (n > 0) answer += c;
    else if (n < 0) { tlsCode = -1; return 0; }
  }
  if (answer != "ok\n") {  // "no reason" or "certificate reason"
    size_t space = answer.find(' ');
    std::string reason = answer.substr(space + 1, answer.size() - space - 2);
    bool certificate = answer[0] == 'c';
    tlsCode = certificate ? -0x2700 : -1;  // number and text as on the board
    tlsError = certificate ? "X509 - Certificate verification failed, e.g. CRL, CA or signature check failed" : reason;
    hint("Connection to %s:%u failed: %s", host, port, reason.c_str());
    return 0;
  }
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
int NetworkClient::available() { return socket_ ? port::bytesWaiting(socket_->fd) : 0; }
int NetworkClient::read() { uint8_t c; return read(&c, 1) == 1 ? c : -1; }
int NetworkClient::read(uint8_t *out, size_t size) { int n = socket_ ? port::receive(socket_->fd, out, size) : -1; return n > 0 ? n : -1; }
int NetworkClient::peek() { uint8_t c; return socket_ && port::receive(socket_->fd, &c, 1, true) == 1 ? c : -1; }
void NetworkClient::stop() { socket_.reset(); }
uint8_t NetworkClient::connected() {
  uint8_t c;
  if (socket_ && port::receive(socket_->fd, &c, 1, true) < 0) stop();
  return socket_ != nullptr;
}

// ---------- UDP ----------
// The port number of the sketch is not used: nobody outside could reach the simulated address anyway.
uint8_t NetworkUDP::begin(uint16_t) { stop(); fd_ = port::udpSocket(); return fd_ >= 0; }
void NetworkUDP::stop() { if (fd_ >= 0) port::closeSocket(fd_); fd_ = -1; in_.clear(); out_.clear(); time_.clear(); at_ = 0; }
int NetworkUDP::beginPacket(IPAddress ip, uint16_t port) { if (fd_ < 0 && !begin(0)) return 0; toIp_ = ip; toPort_ = port; out_.clear(); return reachable(); }
int NetworkUDP::beginPacket(const char *host, uint16_t port) { IPAddress ip; return WiFi.hostByName(host, ip) ? beginPacket(ip, port) : 0; }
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
