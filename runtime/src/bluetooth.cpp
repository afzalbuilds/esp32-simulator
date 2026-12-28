// Bluetooth. The phone is in the page, see server/phone.mjs. A board in another window can take part too.
// Lines to the server, all start with "b":
//   A name uuids manufacturer connectable data: the board advertises       a: not any more
//   S number uuid | H handle service uuid properties flags text: what a phone can see after it connected      X: nothing of that
//   V connection handle data: the answer when somebody reads               N connection handle data 1|2: a message without a question
//   w connection handle: written          k connection: the board ends the connection
//   C name pin: Bluetooth Serial is on    c: off       T data: text       K: the board ends this connection       P code: show this number
//   ? 1|0: looks for devices, or stops    E address: connect to another board      e connection: ends it
//   r connection handle | m connection handle data answer | s connection handle 0|1|2: read, write, subscribe on the other board
// Lines from the server:
//   O connection address mtu | o connection: somebody is there, or gone    R connection handle | W connection handle data answer | s connection handle 0|1|2
//   T 1 address pin | T 0 | t data: Bluetooth Serial                       F address rssi name uuids manufacturer connectable data: found
//   G S ..., G H ..., E connection|-: the other board                      V, N, w, o: as above, from the other board
#include <atomic>
#include <condition_variable>
#include <deque>
#include <mutex>
#include <sstream>

#include "../include/BLEDevice.h"
#include "../include/BluetoothSerial.h"
#include "../include/esp_mac.h"
#include "../include/freertos/queue.h"
#include "board.h"
#include "sim.h"
#include "tasks.h"

using sim::hex;
using sim::hint;
using sim::unhex;
static std::recursive_mutex m;
typedef std::lock_guard<std::recursive_mutex> Lock;

// ---------- the task that calls the functions of the sketch ----------
static QueueHandle_t jobs = nullptr;
static void work(void *) { for (std::function<void()> *f;;) if (xQueueReceive(jobs, &f, portMAX_DELAY) == pdTRUE) { (*f)(); delete f; } }
static void later(std::function<void()> f) {
  { Lock lock(m); if (!jobs) { jobs = xQueueCreate(256, sizeof(std::function<void()> *)); xTaskCreate(work, "btu", 8192, nullptr, 19, nullptr); } }
  auto *job = new std::function<void()>(std::move(f));
  if (xQueueSend(jobs, &job, 0) != pdTRUE) delete job;
}
static std::string orDash(const std::string &s) { return s.empty() ? "-" : s; }
static std::string bytes(const std::string &word) { return word == "-" ? std::string() : unhex(word.c_str()); }

/** The two radio libraries together are bigger than the usual place for a sketch. */
void sim::radio(int which) {
  static std::atomic<int> used{0};
  int before = used.fetch_or(which), fresh = which & ~before;   // measured on a board
  if (fresh & 1) radioTakes(103900);
  if (fresh & 2) radioTakes(87200);
  if ((before | which) == 3 && fresh && board.app <= 1310720) hint("Wi-Fi and Bluetooth together are too big for the usual setting of the real board. In the Arduino IDE choose Tools > Partition Scheme > Huge APP.");
}

// ---------- Bluetooth Serial ----------
static struct {
  bool on = false, client = false, ask = false;
  std::string pin;
  std::deque<uint8_t> in;
  BluetoothSerialDataCb data;
  esp_spp_cb_t events = nullptr;
  ConfirmRequestCb confirm;
  AuthCompleteCb done;
  std::string waiting;   // the address of a phone that waits for confirmReply()
} serial;

static void serialOpen(const std::string &address) {
  { Lock lock(m); serial.client = true; serial.in.clear(); }
  sim::send("b T");
  if (!serial.events) return;
  esp_spp_cb_param_t p{};
  BLEAddress a(address.c_str());
  memcpy(p.srv_open.rem_bda, a.getNative(), 6);
  p.srv_open.handle = 129;
  serial.events(ESP_SPP_SRV_OPEN_EVT, &p);
}
static void serialClose() {
  { Lock lock(m); if (!serial.client) return; serial.client = false; }
  if (serial.events) { esp_spp_cb_param_t p{}; p.close.handle = 129; serial.events(ESP_SPP_CLOSE_EVT, &p); }
}
bool BluetoothSerial::begin(String name, bool, bool) {
  sim::radio(2);
  Lock lock(m);
  serial.on = true;
  sim::send("b C %s %d", orDash(hex(name.length() ? name.c_str() : "ESP32")).c_str(), serial.pin.empty() ? 0 : 1);
  if (serial.events) later([] { esp_spp_cb_param_t p{}; serial.events(ESP_SPP_INIT_EVT, &p); serial.events(ESP_SPP_START_EVT, &p); });
  return true;
}
void BluetoothSerial::end() { serialClose(); Lock lock(m); if (serial.on) sim::send("b c"); serial.on = false; }
int BluetoothSerial::available() { sim::checkpoint(); Lock lock(m); return static_cast<int>(serial.in.size()); }
int BluetoothSerial::read() { sim::checkpoint(); Lock lock(m); if (serial.in.empty()) return -1; int c = serial.in.front(); serial.in.pop_front(); return c; }
int BluetoothSerial::peek() { Lock lock(m); return serial.in.empty() ? -1 : serial.in.front(); }
size_t BluetoothSerial::write(const uint8_t *data, size_t size) {
  sim::checkpoint();
  if (!serial.on) hint("SerialBT.begin(\"name\") must come first.");
  if (!serial.client) return 0;
  sim::queue("b T " + hex(data, size));
  return size;
}
void BluetoothSerial::flush() { sim::flushQueue(); }
bool BluetoothSerial::hasClient() { sim::checkpoint(); return serial.client; }
bool BluetoothSerial::connected(int timeout) { for (uint64_t end = sim::realMicros() + static_cast<uint64_t>(max(0, timeout)) * 1000; !serial.client && sim::realMicros() < end;) sim::rest(5000); return hasClient(); }
bool BluetoothSerial::isReady(bool, int) { return serial.on; }
bool BluetoothSerial::disconnect() { if (serial.client) { sim::send("b K"); serialClose(); } return true; }
void BluetoothSerial::onData(BluetoothSerialDataCb f) { Lock lock(m); serial.data = std::move(f); }
esp_err_t BluetoothSerial::register_callback(esp_spp_cb_t f) { serial.events = f; return ESP_OK; }
void BluetoothSerial::enableSSP(bool, bool) { serial.ask = true; }
void BluetoothSerial::disableSSP() { serial.ask = false; }
bool BluetoothSerial::setPin(const char *pin, uint8_t length) { serial.pin.assign(pin, min<size_t>(length, 16)); return true; }
void BluetoothSerial::onConfirmRequest(ConfirmRequestCb f) { serial.confirm = std::move(f); }
void BluetoothSerial::onAuthComplete(AuthCompleteCb f) { serial.done = std::move(f); }
void BluetoothSerial::confirmReply(boolean yes) {
  std::string who;
  { Lock lock(m); who.swap(serial.waiting); }
  if (who.empty()) return;
  if (!yes) sim::send("b K");
  later([yes, who] { if (serial.done) serial.done(yes); if (yes) serialOpen(who); });
}
void BluetoothSerial::getBtAddress(uint8_t *mac) { esp_read_mac(mac, ESP_MAC_BT); }
String BluetoothSerial::getBtAddressString() { return BLEDevice::getAddress().toString(); }
BluetoothSerial::operator bool() const { return serial.on; }
const uint8_t *esp_bt_dev_get_address(void) { static uint8_t mac[6]; esp_read_mac(mac, ESP_MAC_BT); return mac; }
esp_err_t esp_bt_dev_set_device_name(const char *) { return ESP_OK; }

// ---------- BLE: small things ----------
void BLEUUID::read(const char *text) {
  std::string s;
  for (; *text; text++) if (*text != '{' && *text != '}' && *text != ' ') s += static_cast<char>(tolower(*text));
  if (s.compare(0, 2, "0x") == 0) s.erase(0, 2);
  size_t digits = static_cast<size_t>(std::count_if(s.begin(), s.end(), [](char c) { return isxdigit(static_cast<unsigned char>(c)); }));
  if ((s.size() == 4 && digits == 4) || (s.size() == 8 && digits == 8) || (s.size() == 36 && digits == 32 && s[8] == '-' && s[13] == '-' && s[18] == '-' && s[23] == '-')) text_ = s;
  else hint("\"%s\" is not a UUID. It needs 36 signs, for example 4fafc201-1fb5-459e-8fcc-c5c9c331914b.", s.c_str());
}
BLEUUID::BLEUUID(uint8_t *data, size_t size, bool msbFirst) {
  std::string b(reinterpret_cast<char *>(data), size);
  if (!msbFirst) std::reverse(b.begin(), b.end());
  std::string h = hex(b);
  text_ = size == 16 ? h.substr(0, 8) + "-" + h.substr(8, 4) + "-" + h.substr(12, 4) + "-" + h.substr(16, 4) + "-" + h.substr(20) : h;
}
std::string BLEUUID::full() const { return text_.size() == 4 ? "0000" + text_ + "-0000-1000-8000-00805f9b34fb" : text_.size() == 8 ? text_ + "-0000-1000-8000-00805f9b34fb" : text_; }
BLEAddress::BLEAddress(const String &text, uint8_t type) : type_(type) { unsigned v[6] = {}; sscanf(text.c_str(), "%x:%x:%x:%x:%x:%x", v, v + 1, v + 2, v + 3, v + 4, v + 5); for (int i = 0; i < 6; i++) bytes_[i] = static_cast<uint8_t>(v[i]); }
String BLEAddress::toString() const { char s[18]; snprintf(s, sizeof s, "%02x:%02x:%02x:%02x:%02x:%02x", bytes_[0], bytes_[1], bytes_[2], bytes_[3], bytes_[4], bytes_[5]); return s; }
void BLESecurity::told() { hint("The simulator has no pairing and no encryption for BLE. The settings of BLESecurity change nothing here."); }

// ---------- BLE: the state ----------
struct Link { std::string address; uint16_t mtu = 23; std::map<uint16_t, int> subscribed; };
static bool ready = false, advertising = false;
static std::string deviceName;
static uint16_t ownMtu = 23, nextHandle = 40;
static int nextService = 1;
static std::map<int, Link> links;                    // somebody is connected to this board
static std::map<uint16_t, BLECharacteristic *> byHandle;
static BLEServer *server = nullptr;
static BLEAdvertising *adverts = nullptr;
static BLEScan *scanner = nullptr;
static std::vector<BLEClient *> clients;
static std::atomic<uint64_t> lonely{0};                          // the phone is gone, and nobody can find the board
static std::atomic<bool> scanning{false};
static std::atomic<uint64_t> scanEnd{0};
static bool first() { if (ready) return true; hint("BLEDevice::init(\"name\") must come first."); return false; }

// Answers of another board. The task that asked waits for them.
static std::mutex answerLock;
static std::condition_variable answered;
static std::map<std::string, std::string> answers;   // "V 3 42" → data
static bool waitFor(const std::string &key, uint32_t ms, std::string *out) {
  uint64_t end = sim::realMicros() + static_cast<uint64_t>(ms) * 1000;
  for (;;) {
    { std::unique_lock<std::mutex> lock(answerLock);
      answered.wait_for(lock, std::chrono::milliseconds(20), [&] { return answers.count(key); });
      auto a = answers.find(key);
      if (a != answers.end()) { *out = a->second; answers.erase(a); return true; } }
    if (sim::realMicros() > end) return false;
    sim::checkpoint();
  }
}
static void answer(const std::string &key, const std::string &data) { { std::lock_guard<std::mutex> lock(answerLock); answers[key] = data; } answered.notify_all(); }
static void forgetAnswer(const std::string &key) { std::lock_guard<std::mutex> lock(answerLock); answers.erase(key); }

/** May touch the private parts of all classes. */
struct SimBle {
  static void table(BLEService *s) {
    int number = nextService++;
    s->handle_ = nextHandle++;
    uint32_t used = 1;
    sim::send("b S %d %s", number, s->uuid_.full().c_str());
    for (BLECharacteristic *c : s->characteristics_) {
      uint32_t need = 2 + static_cast<uint32_t>(c->descriptors_.size());
      if (used + need > s->handles_) {
        hint("The service %s has room for %u entries, but it needs more: some characteristics are missing now. Use createService(BLEUUID(SERVICE_UUID), 30).", s->uuid_.toString().c_str(), static_cast<unsigned>(s->handles_));
        break;
      }
      used += need;
      nextHandle++;
      c->handle_ = nextHandle++;
      byHandle[c->handle_] = c;
      std::string text;
      for (BLEDescriptor *d : c->descriptors_) { d->handle_ = nextHandle++; if (d->uuid_ == BLEUUID(static_cast<uint16_t>(0x2901))) text = d->value_; }
      sim::send("b H %d %d %s %u %d %s", c->handle_, number, c->uuid_.full().c_str(), static_cast<unsigned>(c->properties_), c->getDescriptorByUUID(BLEUUID(static_cast<uint16_t>(0x2902))) ? 1 : 0, orDash(hex(text)).c_str());
    }
  }
  static void advertise() {
    BLEAdvertising *a = adverts;
    std::string name, uuids, data, manufacturer = a->own_.manufacturer.empty() ? a->answer_.manufacturer : a->own_.manufacturer;
    if (a->own_.has) name = a->own_.name.length() ? a->own_.name.c_str() : a->answer_.name.c_str();
    else name = a->answer_.name.length() ? a->answer_.name.c_str() : deviceName;
    auto add = [&](const BLEUUID &u) { uuids += (uuids.empty() ? "" : ",") + u.full(); };
    if (!a->own_.has) for (auto &u : a->services_) add(u);
    for (auto *d : {&a->own_, &a->answer_}) { for (auto &u : d->services) add(u); for (auto &e : d->data) data += (data.empty() ? "" : ",") + e.first.full() + "=" + hex(e.second); }
    advertising = true; lonely = 0;
    sim::send("b A %s %s %s %d %s", orDash(hex(name)).c_str(), orDash(uuids).c_str(), orDash(hex(manufacturer)).c_str(), server && a->type_ != ADV_TYPE_NONCONN_IND ? 1 : 0, orDash(data).c_str());
  }
  static void opened(int id, const std::string &address, int mtu) {
    { Lock lock(m); Link &l = links[id]; l.address = address; l.mtu = static_cast<uint16_t>(constrain(mtu, 23, max<int>(23, ownMtu))); advertising = false; lonely = 0; server->last_ = static_cast<uint16_t>(id); }
    esp_ble_gatts_cb_param_t p{};
    p.connect.conn_id = static_cast<uint16_t>(id);
    BLEAddress a(address.c_str());
    memcpy(p.connect.remote_bda, a.getNative(), 6);
    if (server->callbacks_) { server->callbacks_->onConnect(server); server->callbacks_->onConnect(server, &p); }
    if (links[id].mtu > 23 && server->callbacks_) { esp_ble_gatts_cb_param_t q{}; q.mtu.conn_id = static_cast<uint16_t>(id); q.mtu.mtu = links[id].mtu; server->callbacks_->onMtuChanged(server, &q); }
  }
  static void closed(int id) {
    std::string address;
    { Lock lock(m); auto l = links.find(id); if (l == links.end()) return; address = l->second.address; links.erase(l); if (links.empty()) for (auto &c : byHandle) if (auto *d = static_cast<BLE2902 *>(c.second->getDescriptorByUUID(BLEUUID(static_cast<uint16_t>(0x2902))))) { d->setNotifications(false); d->setIndications(false); } }
    esp_ble_gatts_cb_param_t p{};
    p.disconnect.conn_id = static_cast<uint16_t>(id); p.disconnect.reason = 0x13;
    BLEAddress a(address.c_str());
    memcpy(p.disconnect.remote_bda, a.getNative(), 6);
    if (server->callbacks_) { server->callbacks_->onDisconnect(server); server->callbacks_->onDisconnect(server, &p); }
    if (server->again_ && !advertising) advertise();
    if (!advertising) lonely = sim::realMicros() + 3000000;
  }
  static void read(int id, uint16_t handle) {
    auto c = byHandle.find(handle);
    if (c == byHandle.end() || !links.count(id)) return;
    esp_ble_gatts_cb_param_t p{};
    p.read.conn_id = static_cast<uint16_t>(id); p.read.handle = handle; p.read.need_rsp = true;
    if (c->second->callbacks_) c->second->callbacks_->onRead(c->second, &p);
    Lock lock(m);
    sim::send("b V %d %d %s", id, handle, orDash(hex(c->second->value_)).c_str());
  }
  static void write(int id, uint16_t handle, std::string data, bool wantsAnswer) {
    auto c = byHandle.find(handle);
    if (c == byHandle.end() || !links.count(id)) return;
    { Lock lock(m); c->second->value_ = data; }
    esp_ble_gatts_cb_param_t p{};
    p.write.conn_id = static_cast<uint16_t>(id); p.write.handle = handle; p.write.need_rsp = wantsAnswer; p.write.len = static_cast<uint16_t>(data.size()); p.write.value = reinterpret_cast<uint8_t *>(&data[0]);
    if (c->second->callbacks_) c->second->callbacks_->onWrite(c->second, &p);
    if (wantsAnswer) sim::send("b w %d %d", id, handle);
  }
  static void subscribe(int id, uint16_t handle, int what) {
    auto c = byHandle.find(handle);
    if (c == byHandle.end()) return;
    BLEDescriptor *d = c->second->getDescriptorByUUID(BLEUUID(static_cast<uint16_t>(0x2902)));
    { Lock lock(m); auto l = links.find(id); if (l == links.end()) return; l->second.subscribed[handle] = what; if (d) { uint8_t v[2] = {static_cast<uint8_t>(what), 0}; d->setValue(v, 2); } }
    if (d && d->callbacks_) d->callbacks_->onWrite(d);
  }
  static void found(std::vector<std::string> w) {
    if (!scanning || w.size() < 8) return;
    BLEAdvertisedDevice d;
    d.address_ = BLEAddress(w[1].c_str());
    d.rssi_ = atoi(w[2].c_str());
    d.name_ = bytes(w[3]).c_str();
    std::string part;
    if (w[4] != "-") for (std::istringstream s(w[4]); std::getline(s, part, ',');) d.services_.push_back(BLEUUID(part.c_str()));
    d.manufacturer_ = bytes(w[5]);
    d.connectable_ = w[6] == "1";
    if (w[7] != "-") for (std::istringstream s(w[7]); std::getline(s, part, ',');) { size_t at = part.find('='); if (at != std::string::npos) d.data_.push_back({BLEUUID(part.substr(0, at).c_str()), unhex(part.c_str() + at + 1)}); }
    BLEAdvertisedDeviceCallbacks *callbacks;
    bool known = false;
    { Lock lock(m);
      if (!scanning) return;
      for (auto &old : scanner->results_.devices_) if (old.address_ == d.address_) { old = d; known = true; }
      if (!known) scanner->results_.devices_.push_back(d);
      callbacks = scanner->callbacks_;
      if (known && !scanner->duplicates_) callbacks = nullptr; }
    if (callbacks) callbacks->onResult(d);
  }
  static void otherService(BLEClient *c, const std::vector<std::string> &w) {   // G S number uuid
    auto *s = new BLERemoteService();
    s->uuid_ = BLEUUID(w[3].c_str()); s->number_ = atoi(w[2].c_str()); s->client_ = c;
    c->services_[s->uuid_.full()] = s;
  }
  static void otherCharacteristic(BLEClient *c, const std::vector<std::string> &w) {   // G H handle service uuid properties ...
    for (auto &s : c->services_) if (s.second->number_ == atoi(w[3].c_str())) {
      auto *r = new BLERemoteCharacteristic();
      r->handle_ = static_cast<uint16_t>(atoi(w[2].c_str())); r->uuid_ = BLEUUID(w[4].c_str()); r->properties_ = static_cast<uint32_t>(atoi(w[5].c_str())); r->service_ = s.second;
      s.second->characteristics_[r->uuid_.full()] = r;
    }
  }
  static BLEClient *client(int connection) { for (BLEClient *c : clients) if (c->connection_ == connection) return c; return nullptr; }
  static void message(int connection, uint16_t handle, std::string data, bool isNotify) {
    BLEClient *c = client(connection);
    if (!c) return;
    for (auto &s : c->services_) for (auto &r : s.second->characteristics_) if (r.second->handle_ == handle && r.second->notify_) return r.second->notify_(r.second, reinterpret_cast<uint8_t *>(&data[0]), data.size(), isNotify);
  }
  static bool gone(int connection) {
    BLEClient *c = client(connection);
    if (!c) return false;
    c->connection_ = -1;
    later([c] { if (c->callbacks_) c->callbacks_->onDisconnect(c); });
    return true;
  }
  static void scanDone() { if (scanner->done_) later([] { BLEScanResults all; { Lock lock(m); all = scanner->results_; } scanner->done_(all); }); }
  static BLEClient *connecting;
};
BLEClient *SimBle::connecting = nullptr;

// ---------- BLE: the board offers something ----------
bool BLEDevice::init(String name) { sim::radio(2); Lock lock(m); ready = true; deviceName = name.c_str(); return true; }
void BLEDevice::deinit(bool) { Lock lock(m); if (!ready) return; ready = advertising = false; for (auto &l : links) sim::send("b k %d", l.first); links.clear(); byHandle.clear(); sim::send("b a"); sim::send("b X"); }
bool BLEDevice::getInitialized() { return ready; }
String BLEDevice::getDeviceName() { return String(deviceName); }
BLEAddress BLEDevice::getAddress() { uint8_t mac[6]; esp_read_mac(mac, ESP_MAC_BT); return BLEAddress(mac); }
esp_err_t BLEDevice::setMTU(uint16_t mtu) { ownMtu = static_cast<uint16_t>(constrain(mtu, 23, 517)); return ESP_OK; }
uint16_t BLEDevice::getMTU() { return ownMtu; }
BLEServer *BLEDevice::createServer() { first(); Lock lock(m); if (!server) server = new BLEServer(); return server; }
BLEServer *BLEDevice::getServer() { return server; }
BLEScan *BLEDevice::getScan() { first(); Lock lock(m); if (!scanner) scanner = new BLEScan(); return scanner; }
BLEAdvertising *BLEDevice::getAdvertising() { Lock lock(m); if (!adverts) adverts = new BLEAdvertising(); return adverts; }
BLEClient *BLEDevice::createClient() { first(); Lock lock(m); clients.push_back(new BLEClient()); return clients.back(); }

BLEService *BLEServer::createService(BLEUUID uuid, uint32_t handles, uint8_t) { Lock lock(m); services_.push_back(new BLEService(uuid, handles, this)); return services_.back(); }
BLEService *BLEServer::getServiceByUUID(BLEUUID uuid) { for (BLEService *s : services_) if (s->uuid_ == uuid) return s; return nullptr; }
void BLEServer::removeService(BLEService *service) { service->stop(); }
BLEAdvertising *BLEServer::getAdvertising() { return BLEDevice::getAdvertising(); }
void BLEServer::startAdvertising() { BLEDevice::startAdvertising(); }
uint32_t BLEServer::getConnectedCount() { sim::checkpoint(); Lock lock(m); return static_cast<uint32_t>(links.size()); }
uint16_t BLEServer::getPeerMTU(uint16_t id) { Lock lock(m); auto l = links.find(id); return l == links.end() ? 23 : l->second.mtu; }
void BLEServer::disconnect(uint16_t id) { { Lock lock(m); if (!links.count(id)) return; } sim::send("b k %d", id); later([id] { SimBle::closed(id); }); }

BLECharacteristic *BLEService::createCharacteristic(BLEUUID uuid, uint32_t properties) { auto *c = new BLECharacteristic(uuid, properties); addCharacteristic(c); return c; }
void BLEService::addCharacteristic(BLECharacteristic *c) {
  if (started_) hint("Characteristics must be created before start() of their service. This one stays invisible: %s", c->uuid_.toString().c_str());
  Lock lock(m);
  c->service_ = this; characteristics_.push_back(c);
}
BLECharacteristic *BLEService::getCharacteristic(BLEUUID uuid) { for (BLECharacteristic *c : characteristics_) if (c->uuid_ == uuid) return c; return nullptr; }
bool BLEService::start() { Lock lock(m); if (!started_) { started_ = true; SimBle::table(this); } return true; }
void BLEService::stop() { Lock lock(m); if (started_) sim::send("b X %s", uuid_.full().c_str()); started_ = false; }

void BLECharacteristic::addDescriptor(BLEDescriptor *d) { Lock lock(m); d->characteristic_ = this; descriptors_.push_back(d); }
BLEDescriptor *BLECharacteristic::getDescriptorByUUID(BLEUUID uuid) const { for (BLEDescriptor *d : descriptors_) if (d->uuid_ == uuid) return d; return nullptr; }
void BLECharacteristic::setCallbacks(BLECharacteristicCallbacks *callbacks) { callbacks_ = callbacks; }
void BLECharacteristic::setValue(const uint8_t *data, size_t size) { if (size > 600) { hint("A characteristic can have 600 bytes at most."); return; } Lock lock(m); value_.assign(reinterpret_cast<const char *>(data), size); }
String BLECharacteristic::getValue() const { Lock lock(m); return String(value_.data(), static_cast<unsigned int>(value_.size())); }
uint8_t *BLECharacteristic::getData() { return reinterpret_cast<uint8_t *>(&value_[0]); }
size_t BLECharacteristic::getLength() const { Lock lock(m); return value_.size(); }
void BLECharacteristic::notify(bool notification) {
  sim::checkpoint();
  typedef BLECharacteristicCallbacks C;
  auto status = [this](C::Status s) { if (callbacks_) callbacks_->onStatus(this, s, 0); };
  if (callbacks_) callbacks_->onNotify(this);
  std::string value;
  std::map<int, Link> now;
  { Lock lock(m); value = value_; now = links; }
  if (!handle_) { hint("notify() needs a started service: call pService->start() first."); return; }
  if (now.empty()) return status(C::ERROR_NO_CLIENT);
  if (!getDescriptorByUUID(BLEUUID(static_cast<uint16_t>(0x2902)))) {
    hint("The phone cannot switch on the messages of %s. Add this before start() of the service: pCharacteristic->addDescriptor(new BLE2902());", uuid_.toString().c_str());
    return status(C::ERROR_NOTIFY_DISABLED);
  }
  bool any = false;
  for (auto &l : now) {
    auto s = l.second.subscribed.find(handle_);
    if (s == l.second.subscribed.end() || !(s->second & (notification ? 1 : 2))) continue;
    any = true;
    size_t most = l.second.mtu - 3u;
    if (value.size() > most) hint("The phone gets only the first %u bytes of this message. Call BLEDevice::setMTU(185) before BLEDevice::createServer(), or send shorter texts.", static_cast<unsigned>(most));
    sim::send("b N %d %d %s %d", l.first, handle_, orDash(hex(value.substr(0, most))).c_str(), notification ? 1 : 2);
  }
  if (!any) return status(notification ? C::ERROR_NOTIFY_DISABLED : C::ERROR_INDICATE_DISABLED);
  if (!notification) delay(20);   // it waits for the answer of the phone
  status(notification ? C::SUCCESS_NOTIFY : C::SUCCESS_INDICATE);
}

bool BLEAdvertising::removeServiceUUID(BLEUUID uuid) { for (auto s = services_.begin(); s != services_.end(); ++s) if (*s == uuid) { services_.erase(s); return true; } return false; }
bool BLEAdvertising::start() { if (!first()) return false; Lock lock(m); SimBle::advertise(); return true; }
bool BLEAdvertising::stop() { Lock lock(m); if (advertising) sim::send("b a"); advertising = false; lonely = 0; return true; }

// ---------- BLE: the board looks around ----------
String BLEAdvertisedDevice::toString() {
  String s = "Name: " + name_ + ", Address: " + address_.toString();
  if (haveManufacturerData()) s += ", manufacturer data: " + String(hex(manufacturer_));
  for (auto &u : services_) s += ", serviceUUID: " + u.toString();
  s += ", rssi: " + String(rssi_);
  for (auto &d : data_) s += ", serviceData: " + String(d.second.data(), static_cast<unsigned int>(d.second.size()));
  return s;
}
BLEScan *BLEAdvertisedDevice::getScan() { return scanner; }
int BLEScanResults::getCount() { Lock lock(m); return static_cast<int>(devices_.size()); }
BLEAdvertisedDevice BLEScanResults::getDevice(uint32_t i) { Lock lock(m); return i < devices_.size() ? devices_[i] : BLEAdvertisedDevice(); }
bool BLEScan::isScanning() { return scanning; }
void BLEScan::clearResults() { Lock lock(m); results_.devices_.clear(); }
void BLEScan::erase(BLEAddress address) { Lock lock(m); auto &d = results_.devices_; d.erase(std::remove_if(d.begin(), d.end(), [&](BLEAdvertisedDevice &x) { return x.getAddress() == address; }), d.end()); }
bool BLEScan::stop() { if (scanning.exchange(false)) sim::send("b ? 0"); return true; }
bool BLEScan::start(uint32_t seconds, void (*done)(BLEScanResults), bool goOn) {
  if (!first()) return false;
  if (scanning) return false;
  if (!goOn) clearResults();
  { Lock lock(m); done_ = done; scanEnd = seconds ? sim::realMicros() + seconds * 1000000ULL : 0; }
  scanning = true;
  sim::send("b ? 1");
  return true;
}
BLEScanResults *BLEScan::start(uint32_t seconds, bool goOn) {
  if (start(seconds, nullptr, goOn)) while (scanning && seconds) sim::rest(5000);
  return &results_;
}
void sim::bluetoothTick() {
  if (scanning && scanEnd && realMicros() > scanEnd) { scanEnd = 0; scanning = false; send("b ? 0"); SimBle::scanDone(); }
  if (lonely && realMicros() > lonely) { lonely = 0; if (!advertising && links.empty()) hint("The phone is gone, and the board does not advertise any more. So nobody can find it. Call BLEDevice::startAdvertising() after the end of a connection."); }
}

// ---------- BLE: the board connects to another board ----------
bool BLEClient::connect(BLEAddress address, uint8_t, uint32_t timeout) {
  if (!first() || connection_ >= 0) return false;
  forgetAnswer("E");
  { Lock lock(m); services_.clear(); SimBle::connecting = this; }
  sim::send("b E %s", address.toString().c_str());
  std::string id;
  bool ok = waitFor("E", min<uint32_t>(timeout, 10000), &id) && id != "-";
  { Lock lock(m); SimBle::connecting = nullptr; if (ok) { connection_ = atoi(id.c_str()); address_ = address; } }
  if (ok && callbacks_) callbacks_->onConnect(this);
  return ok;
}
int BLEClient::disconnect(uint8_t) { int id = connection_; if (id < 0) return 0; sim::send("b e %d", id); SimBle::gone(id); return 0; }
int BLEClient::getRssi() { return connection_ < 0 ? 0 : -55; }
BLERemoteService *BLEClient::getService(BLEUUID uuid) { auto s = services_.find(uuid.full()); return s == services_.end() ? nullptr : s->second; }
BLERemoteCharacteristic *BLERemoteService::getCharacteristic(BLEUUID uuid) { auto c = characteristics_.find(uuid.full()); return c == characteristics_.end() ? nullptr : c->second; }
String BLERemoteCharacteristic::readValue() {
  int id = service_->client_->connection_;
  if (id < 0) return String();
  std::string key = "V " + std::to_string(id) + " " + std::to_string(handle_), data;
  forgetAnswer(key);
  sim::send("b r %d %d", id, handle_);
  if (!waitFor(key, 5000, &data)) return String();
  return String(data.data(), static_cast<unsigned int>(data.size()));
}
bool BLERemoteCharacteristic::writeValue(uint8_t *data, size_t length, bool response) {
  int id = service_->client_->connection_;
  if (id < 0) return false;
  std::string key = "w " + std::to_string(id) + " " + std::to_string(handle_), nothing;
  if (response) forgetAnswer(key);
  sim::send("b m %d %d %s %d", id, handle_, orDash(hex(data, length)).c_str(), response);
  return !response || waitFor(key, 5000, &nothing);
}
void BLERemoteCharacteristic::registerForNotify(notify_callback f, bool notifications, bool) {
  { Lock lock(m); notify_ = f; }
  if (service_->client_->connection_ >= 0) sim::send("b s %d %d %d", service_->client_->connection_, handle_, f ? (notifications ? 1 : 2) : 0);
}

// ---------- lines from the server ----------
void sim::bluetoothLine(const char *line) {
  auto words = std::make_shared<std::vector<std::string>>();
  std::vector<std::string> &w = *words;
  { std::istringstream s(line); for (std::string part; s >> part;) w.push_back(part); }
  if (w.empty()) return;
  const std::string &k = w[0];
  // Most of this runs later, when this function is over. So these two own the words, too.
  auto n = [words](size_t i) { return i < words->size() ? atoi((*words)[i].c_str()) : 0; };
  auto s = [words](size_t i) { return i < words->size() ? (*words)[i] : std::string("-"); };
  if (k == "T") {   // the phone opens or closes Bluetooth Serial
    if (n(1)) {
      std::string address = s(2), pin = bytes(s(3));
      if (!serial.pin.empty() && pin != serial.pin) { later([] { if (serial.done) serial.done(false); }); send("b K"); return; }
      if (serial.ask && serial.confirm) {
        uint32_t code = 100000 + esp_random() % 900000;
        { Lock lock(m); serial.waiting = address; }
        send("b P %u", static_cast<unsigned>(code));
        later([code] { serial.confirm(code); });
      } else later([address] { serialOpen(address); });
    } else later([] { serialClose(); });
  } else if (k == "t") {
    std::string data = bytes(s(1));
    if (serial.data) later([data] { serial.data(reinterpret_cast<const uint8_t *>(data.data()), data.size()); });
    else { Lock lock(m); if (serial.in.size() + data.size() > 512) hint("The board does not read SerialBT fast enough. Text gets lost."); else serial.in.insert(serial.in.end(), data.begin(), data.end()); }
  } else if (k == "O" && server) later([=] { SimBle::opened(n(1), s(2), n(3)); });
  else if (k == "o") { Lock lock(m); if (!SimBle::gone(n(1))) later([=] { SimBle::closed(n(1)); }); }
  else if (k == "R") later([=] { SimBle::read(n(1), static_cast<uint16_t>(n(2))); });
  else if (k == "W") later([=] { SimBle::write(n(1), static_cast<uint16_t>(n(2)), bytes(s(3)), n(4)); });
  else if (k == "s") later([=] { SimBle::subscribe(n(1), static_cast<uint16_t>(n(2)), n(3)); });
  else if (k == "F") later([w] { SimBle::found(w); });
  else if (k == "G") { Lock lock(m); if (SimBle::connecting) { if (s(1) == "S" && w.size() > 3) SimBle::otherService(SimBle::connecting, w); else if (w.size() > 5) SimBle::otherCharacteristic(SimBle::connecting, w); } }
  else if (k == "E") answer("E", s(1));
  else if (k == "V") answer("V " + s(1) + " " + s(2), bytes(s(3)));
  else if (k == "w") answer("w " + s(1) + " " + s(2), "");
  else if (k == "N") later([=] { SimBle::message(n(1), static_cast<uint16_t>(n(2)), bytes(s(3)), n(4) == 1); });
}

// The radio alone, without a library. Here the libraries switch it on themselves.
static std::atomic<bool> radio{false};
bool btStart() { radio = true; return true; }
bool btStop() { radio = false; return true; }
bool btStarted() { return radio; }
