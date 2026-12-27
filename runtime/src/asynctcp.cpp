// AsyncTCP: one task looks after all connections and calls the functions of the sketch. While it calls one, it holds no lock:
// a function may write to any connection, close it, or delete it.
#include <algorithm>
#include <mutex>
#include <vector>

#include "../include/Arduino.h"
#include "../include/AsyncTCP.h"

static const size_t kRoom = 5744;   // so many bytes can be on their way, as on the board
typedef std::lock_guard<std::recursive_mutex> Lock;
static std::recursive_mutex m;
static std::vector<AsyncClient *> clients;
static std::vector<AsyncServer *> servers;
static TaskHandle_t worker = nullptr;

template <typename F> struct Call { F f; void *arg = nullptr; };
struct AsyncClient::State {
  NetworkClient net;
  std::string out, going;   // "out" waits for send()
  size_t onTheWay = 0;
  enum { kClosed, kOpening, kReady, kFailed, kOpen, kClosing } now = kClosed;
  uint32_t rxSeconds = 0, heard = 0, polled = 0;
  Call<AcConnectHandler> connected, gone, poll;
  Call<AcAckHandler> ack;
  Call<AcErrorHandler> error;
  Call<AcDataHandler> data;
  Call<AcTimeoutHandler> timeout;
};
typedef AsyncClient::State State;

static bool alive(AsyncClient *c) { Lock lock(m); return std::find(clients.begin(), clients.end(), c) != clients.end(); }
template <typename F, typename... A> static bool tell(const std::shared_ptr<State> &s, Call<F> State::*which, AsyncClient *c, A... more) {
  Call<F> call;
  { Lock lock(m); call = (*s).*which; }
  if (call.f) call.f(call.arg, c, more...);
  return alive(c);
}
/** One look at a connection. true: something happened, so look again soon. */
static bool step(AsyncClient *c) {
  std::shared_ptr<State> s;
  { Lock lock(m); if (!alive(c)) return false; s = c->simState(); }
  int now;
  { Lock lock(m); now = s->now; if (now == State::kReady) { s->now = State::kOpen; s->heard = s->polled = millis(); } if (now == State::kFailed) s->now = State::kClosed; }
  if (now == State::kReady) { tell(s, &State::connected, c); return true; }
  if (now == State::kFailed) { if (tell(s, &State::error, c, static_cast<int8_t>(-14))) tell(s, &State::gone, c); return true; }
  if (now != State::kOpen && now != State::kClosing) return false;

  bool busy = false, lost = false;
  uint8_t data[1436];
  int size = now == State::kOpen && s->net.available() > 0 ? s->net.read(data, sizeof data) : 0;
  if (size > 0) {
    s->heard = millis(); busy = true;
    if (!tell(s, &State::data, c, static_cast<void *>(data), static_cast<size_t>(size))) return true;
  }
  std::string text;
  { Lock lock(m); text.swap(s->going); s->onTheWay = text.size(); }
  if (!text.empty()) {
    uint32_t began = millis();
    lost = s->net.write(reinterpret_cast<const uint8_t *>(text.data()), text.size()) != text.size();
    { Lock lock(m); s->onTheWay = 0; s->heard = millis(); }
    busy = true;
    if (!lost && !tell(s, &State::ack, c, text.size(), millis() - began)) return true;
  }
  bool end;
  {
    Lock lock(m);
    end = lost || (s->now == State::kClosing && s->going.empty()) || (s->net.available() <= 0 && !s->net.connected()) || (s->rxSeconds && millis() - s->heard >= s->rxSeconds * 1000);
    if (end) { s->now = State::kClosed; s->net.stop(); }
  }
  if (end) { tell(s, &State::gone, c); return true; }
  if (millis() - s->polled >= 100) { s->polled = millis(); tell(s, &State::poll, c); }
  return busy;
}
static void work(void *) {
  for (;;) {
    std::vector<AsyncClient *> all;
    std::vector<AsyncServer *> open;
    { Lock lock(m); all = clients; open = servers; }
    bool busy = false;
    for (AsyncServer *s : open) busy |= s->simStep();
    for (AsyncClient *c : all) busy |= step(c);
    if (!busy) ulTaskNotifyTake(pdTRUE, 2);
  }
}
static void wake() { Lock lock(m); if (!worker) xTaskCreatePinnedToCore(work, "async_tcp", 16384, nullptr, 10, &worker, tskNO_AFFINITY); else xTaskNotifyGive(worker); }

// ---------- a connection ----------
AsyncClient::AsyncClient() : s_(new State) { Lock lock(m); clients.push_back(this); }
AsyncClient::AsyncClient(const NetworkClient &visitor) : AsyncClient() { s_->net = visitor; s_->heard = s_->polled = millis(); s_->now = State::kOpen; }
AsyncClient::~AsyncClient() { Lock lock(m); clients.erase(std::remove(clients.begin(), clients.end(), this), clients.end()); s_->now = State::kClosed; s_->net.stop(); }

struct Wanted { std::shared_ptr<State> s; std::string host; uint16_t port; };
/** Looking for a server can take seconds. So each new connection gets a task of its own. */
static void open(void *given) {
  {
    std::unique_ptr<Wanted> w(static_cast<Wanted *>(given));
    NetworkClient net;
    bool ok = net.connect(w->host.c_str(), w->port);
    Lock lock(m);
    if (w->s->now == State::kOpening) { w->s->net = net; w->s->now = ok ? State::kReady : State::kFailed; }
  }
  wake();
  vTaskDelete(nullptr);
}
bool AsyncClient::connect(const char *host, uint16_t port) {
  { Lock lock(m); if (s_->now != State::kClosed) return false; s_->now = State::kOpening; s_->out.clear(); s_->going.clear(); }
  return xTaskCreate(open, "async_open", 8192, new Wanted{s_, host, port}, 5, nullptr) == pdPASS;
}
void AsyncClient::close(bool) { { Lock lock(m); if (s_->now == State::kOpen) s_->now = State::kClosing; else if (s_->now == State::kOpening) s_->now = State::kFailed; } wake(); }
int8_t AsyncClient::abort() { { Lock lock(m); s_->out.clear(); s_->going.clear(); } close(true); return -13; }
size_t AsyncClient::space() const { Lock lock(m); size_t used = s_->out.size() + s_->going.size() + s_->onTheWay; return s_->now == State::kOpen && used < kRoom ? kRoom - used : 0; }
size_t AsyncClient::add(const char *data, size_t size, uint8_t) { Lock lock(m); size_t n = data ? min(size, space()) : 0; s_->out.append(data ? data : "", n); return n; }
bool AsyncClient::send() { { Lock lock(m); if (s_->now != State::kOpen) return false; s_->going += s_->out; s_->out.clear(); } wake(); return true; }
size_t AsyncClient::write(const char *data, size_t size, uint8_t flags) { size_t n = add(data, size, flags); return n && send() ? n : 0; }
uint8_t AsyncClient::state() const { Lock lock(m); return s_->now == State::kOpen ? ESTABLISHED : s_->now == State::kClosing ? FIN_WAIT_1 : s_->now == State::kClosed ? CLOSED : SYN_SENT; }
uint32_t AsyncClient::getRxTimeout() const { return s_->rxSeconds; }
void AsyncClient::setRxTimeout(uint32_t seconds) { Lock lock(m); s_->rxSeconds = seconds; }
IPAddress AsyncClient::remoteIP() const { return s_->net.remoteIP(); }
IPAddress AsyncClient::localIP() const { return s_->net.localIP(); }
uint16_t AsyncClient::remotePort() const { return s_->net.remotePort(); }
uint16_t AsyncClient::localPort() const { return s_->net.localPort(); }
void AsyncClient::onConnect(AcConnectHandler f, void *arg) { Lock lock(m); s_->connected = {std::move(f), arg}; }
void AsyncClient::onDisconnect(AcConnectHandler f, void *arg) { Lock lock(m); s_->gone = {std::move(f), arg}; }
void AsyncClient::onAck(AcAckHandler f, void *arg) { Lock lock(m); s_->ack = {std::move(f), arg}; }
void AsyncClient::onError(AcErrorHandler f, void *arg) { Lock lock(m); s_->error = {std::move(f), arg}; }
void AsyncClient::onData(AcDataHandler f, void *arg) { Lock lock(m); s_->data = {std::move(f), arg}; }
void AsyncClient::onTimeout(AcTimeoutHandler f, void *arg) { Lock lock(m); s_->timeout = {std::move(f), arg}; }
void AsyncClient::onPoll(AcConnectHandler f, void *arg) { Lock lock(m); s_->poll = {std::move(f), arg}; }
const char *AsyncClient::errorToString(int8_t error) { return !error ? "OK" : error == -13 ? "Connection aborted" : error == -14 ? "Connection reset" : "Connection error"; }
const char *AsyncClient::stateToString() const { uint8_t s = state(); return s == ESTABLISHED ? "Established" : s == SYN_SENT ? "SYN Sent" : s == FIN_WAIT_1 ? "FIN Wait 1" : "Closed"; }

// ---------- a server ----------
void AsyncServer::begin() { { Lock lock(m); if (open_) return; server_.begin(); open_ = true; servers.push_back(this); } wake(); }
void AsyncServer::end() { Lock lock(m); if (!open_) return; open_ = false; servers.erase(std::remove(servers.begin(), servers.end(), this), servers.end()); server_.end(); }
bool AsyncServer::simStep() {
  AsyncClient *c = nullptr;
  Call<AcConnectHandler> call;
  {
    Lock lock(m);
    if (std::find(servers.begin(), servers.end(), this) == servers.end() || !server_.hasClient()) return false;
    NetworkClient visitor = server_.accept();
    if (!visitor) return true;
    c = new AsyncClient(visitor);
    call = {call_, arg_};
  }
  if (call.f) call.f(call.arg, c); else delete c;
  return true;
}
