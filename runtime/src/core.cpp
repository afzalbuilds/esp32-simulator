// Pins, time, watchdog and the channel to the server.
#include <cstdarg>
#include <map>
#include <mutex>
#include <random>
#include <set>
#include <thread>

#include "../include/Arduino.h"
#include "../include/Ticker.h"
#include "../include/WiFi.h"
#include "../include/driver/rtc_io.h"
#include "../include/esp32-hal-periman.h"
#include "../include/esp_sntp.h"
#include "../include/esp_task_wdt.h"
#include "../include/soc/gpio_struct.h"
#include "port.h"
#include "sim.h"
#include "tasks.h"

using namespace sim;

EspClass ESP;
Pin sim::pins[kPins];

// ---------- channel to the server ----------
static int channel = -1;
static std::mutex sendMutex, routerMutex, irqMutex, askMutex;
static Router routerNow;
static std::atomic<uint32_t> ackSeen{0};
static std::atomic<uint32_t> ackNext{0};  // changes only with sendMutex
static std::string outbox;               // sendMutex
static std::string openBus;              // sendMutex: the last line of the outbox has bytes for this SPI bus, and more may follow
static std::atomic<bool> started{false}, stale{false}, spiAnswers{false};
static std::atomic<uint64_t> spiSelects{0};   // the CS pins of the chips that can answer. 0: they answer always
static bool ended = false;               // sendMutex
struct Question { bool done = false; std::string answer; port::Signal signal; };
static std::map<uint32_t, Question *> questions;   // askMutex
static uint32_t questionNext = 0;                  // askMutex

static void sendOutbox() {   // sendMutex is locked
  if (channel < 0) return;     // an object outside of setup() works already before the board has started: its lines wait
  if (!openBus.empty()) { outbox += '\n'; openBus.clear(); }
  if (ended) outbox.clear();
  for (size_t at = 0; at < outbox.size();) {
    int sent = port::send(channel, outbox.data() + at, outbox.size() - at);
    if (sent < 0) port::quit(0);  // the server is gone
    if (!sent) port::sleep(200);
    at += static_cast<size_t>(sent);
  }
  outbox.clear();
}
static void append(const std::string &line) {   // sendMutex is locked
  if (!openBus.empty()) { outbox += '\n'; openBus.clear(); }
  outbox += line;
  outbox += '\n';
}
void sim::queue(const std::string &line) { std::lock_guard<std::mutex> lock(sendMutex); append(line); if (outbox.size() > 30000) sendOutbox(); }
void sim::flushQueue() { std::lock_guard<std::mutex> lock(sendMutex); if (!outbox.empty()) sendOutbox(); }
void sim::send(const char *format, ...) {
  char line[900];
  va_list args;
  va_start(args, format);
  int n = vsnprintf(line, sizeof line, format, args);
  va_end(args);
  if (n < 0) return;
  std::lock_guard<std::mutex> lock(sendMutex);
  append(std::string(line, min<size_t>(static_cast<size_t>(n), sizeof line - 1)));
  sendOutbox();
}
/** Bytes on an SPI bus. Many short calls become one line. */
void simSpiBytes(const std::string &bus, const uint8_t *data, size_t size) {
  std::lock_guard<std::mutex> lock(sendMutex);
  if (openBus != bus) { if (!openBus.empty()) outbox += '\n'; outbox += "S " + bus + " "; openBus = bus; }
  outbox += hex(data, size);
  if (outbox.size() > 30000) sendOutbox();
}
static int levelAt(uint8_t pin);
/** Does a chip answer now? To wait for the server takes time, so a display on the same bus stays fast. */
bool simSpiAnswers() {
  if (!spiAnswers) return false;
  const uint64_t who = spiSelects;
  for (uint8_t n = 0; n < kPins; n++) if ((who >> n & 1) && levelAt(n) == LOW) return true;
  return !who;
}

std::string sim::ask(const std::string &question) {
  Question q;
  uint32_t id;
  { std::lock_guard<std::mutex> lock(askMutex); id = ++questionNext; questions[id] = &q; }
  { std::lock_guard<std::mutex> lock(sendMutex); append("Q " + std::to_string(id) + " " + question); sendOutbox(); }
  for (uint64_t end = realMicros() + 3000000, now; (now = realMicros()) < end;) {
    q.signal.wait(end - now);
    std::lock_guard<std::mutex> lock(askMutex);
    if (q.done) break;
  }
  std::lock_guard<std::mutex> lock(askMutex);
  questions.erase(id);
  return q.answer;
}

int sim::openServer(const std::string &request) {
  const char *password = getenv("SIM_TOKEN");
  std::string line = std::string(password ? password : "") + " " + request + "\n";
  int s = port::connectServer();
  if (s < 0) return -1;
  for (size_t at = 0; at < line.size();) {
    int n = port::send(s, line.data() + at, line.size() - at);
    if (n < 0) { port::closeSocket(s); return -1; }
    if (!n) port::sleep(200);
    at += n;
  }
  return s;
}

void sim::hint(const char *format, ...) {
  static std::set<std::string> shown;
  static std::mutex m;
  char text[500];
  va_list args;
  va_start(args, format);
  vsnprintf(text, sizeof text, format, args);
  va_end(args);
  { std::lock_guard<std::mutex> lock(m); if (!shown.insert(text).second) return; }
  send("H %s", text);
}

Router sim::router() { std::lock_guard<std::mutex> lock(routerMutex); return routerNow; }

std::string sim::hex(const void *data, size_t size) {
  static const char *digits = "0123456789abcdef";
  std::string out(size * 2, '0');
  const uint8_t *d = static_cast<const uint8_t *>(data);
  for (size_t i = 0; i < size; i++) { out[2 * i] = digits[d[i] >> 4]; out[2 * i + 1] = digits[d[i] & 15]; }
  return out;
}
std::string sim::unhex(const char *s, size_t length) {
  auto digit = [](char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; };
  std::string out;
  for (size_t i = 0; i + 1 < length && digit(s[i]) >= 0 && digit(s[i + 1]) >= 0; i += 2) out += static_cast<char>(digit(s[i]) << 4 | digit(s[i + 1]));
  return out;
}

static volatile uint32_t portIn[2];
/** In one step. Two tasks can switch two pins at the same time, and no change may get lost. */
static void setBit(volatile uint32_t &word, int pin, bool on) { uint32_t bit = 1u << (pin & 31); if (on) __atomic_fetch_or(&word, bit, __ATOMIC_SEQ_CST); else __atomic_fetch_and(&word, ~bit, __ATOMIC_SEQ_CST); }
static void pulsesLine(const char *s, uint8_t first);
static void received(const std::string &text) {
  const char *line = text.c_str();
  int pin = -1, value, used = 0;
  float a, b;
  if (line[0] == 'b') { bluetoothLine(line + 1); return; }
  if (line[0] == 'n') { boardLine(line + 1); return; }
  if (line[0] == 'I' || line[0] == 'i') { pulsesLine(line + 1, line[0] == 'i'); return; }
  if (line[0] == 'M') { microphone(line + 1); return; }
  if (line[0] == 'j') { phoneJoins(); return; }
  if (line[0] == 't') { canLine(line + 1); return; }
  if (line[0] == 'h') { keyboardLights(atoi(line + 1)); return; }
  if (line[0] == 'd') { datagram(line + 1); return; }
  if (line[0] == 'g') { phoneAsks(unhex(line + 2)); return; }
  if (line[0] == 'J') {
    unsigned id = 0;
    if (sscanf(line, "J %u %n", &id, &used) < 1) return;
    std::lock_guard<std::mutex> lock(askMutex);
    auto q = questions.find(id);
    if (q == questions.end()) return;
    q->second->answer = text.substr(min<size_t>(static_cast<size_t>(used), text.size()));
    q->second->done = true;
    q->second->signal.set();
    return;
  }
  if (line[0] == 'G') { started = true; return; }
  if (line[0] == 'N') {
    int on, internet, rssi;
    char ssid[200] = "", password[200] = "";
    if (sscanf(line, "N %d %d %d s%199s p%199s", &on, &internet, &rssi, ssid, password) >= 3) {
      std::lock_guard<std::mutex> lock(routerMutex);
      routerNow = {unhex(ssid), unhex(password), on != 0, internet != 0, rssi};
    }
    return;
  }
  if (sscanf(line + 1, " %d %n", &pin, &used) < 1) return;
  const char *rest = line + 1 + used;
  if (line[0] == 'K') { ackSeen = static_cast<uint32_t>(pin); return; }
  if (line[0] == 'Y') {
    uint64_t who = 0;
    for (const char *s = rest; sscanf(s, "%d%n", &value, &used) == 1; s += used) if (value >= 0 && value < kPins) who |= 1ULL << value;
    spiSelects = who; spiAnswers = pin != 0; return;
  }
  if (line[0] == 'V') { uartReceived(pin, unhex(rest)); return; }
  if (line[0] == 'c') { visitor(pin, rest); return; }
  if (pin < 0 || pin >= kPins) return;
  switch (line[0]) {
    case 'D': value = atoi(rest); if (pins[pin].input != value) { pins[pin].input = static_cast<uint8_t>(value); setBit(portIn[pin / 32], pin, value == kHigh); if ((pins[pin].mode & OUTPUT) != OUTPUT || pins[pin].mode & OPEN_DRAIN) countPulse(pin, value); inputChanged(pin, value); } break;
    case 'A': pins[pin].millivolts = atoi(rest); break;
    case 'T': value = 22; if (sscanf(rest, "%f %f %d", &a, &b, &value) >= 2) { dht[pin].celsius = a; dht[pin].humidity = b; dht[pin].old = value == 11; dht[pin].present = true; } break;
    case 'U': dht[pin].present = false; break;
    case 'E': pins[pin].exact = atoi(rest) != 0; break;
    case 'C': pins[pin].touch = atoi(rest); break;
    case 'O': oneWireDevices(pin, rest); break;
    case 'Q': if (sscanf(rest, "%d %f", &value, &a) == 2) sonarDevice(pin, value, a); break;
    default: break;
  }
}

static void watchdogTick();
static void fastTick();
static void writeTick();
static void touchTick();
void simSerialTick();
static void channelLoop() {
  std::string buffer;
  char chunk[4096];
  for (;;) {
    if (port::waitFor(channel, 10)) {
      int n = port::receive(channel, chunk, sizeof chunk);
      if (n < 0) port::quit(0);
      buffer.append(chunk, n);
      size_t from = 0;
      for (size_t end; (end = buffer.find('\n', from)) != std::string::npos; from = end + 1) received(buffer.substr(from, end - from));
      buffer.erase(0, from);
    }
    if (started) { wifiTick(); watchdogTick(); fastTick(); writeTick(); touchTick(); boardTick(); bluetoothTick(); simSerialTick(); flushQueue(); }
  }
}

/** Nothing may follow. The server reads this line and closes. Only then the program may end, or Windows could throw the line away. */
static void sendLast(const std::string &reason) {
  std::lock_guard<std::mutex> lock(sendMutex);
  append("X " + reason);
  sendOutbox();
  ended = true;
  port::endSending(channel);
}
void sim::leaveProgram(const std::string &reason) {
  monitor().flush();
  sendLast(reason);  // the other thread ends the program when the server has closed
  port::sleep(300000);
  port::quit(75);
}
static std::vector<shutdown_handler_t> goodbyes;
esp_err_t esp_register_shutdown_handler(shutdown_handler_t f) { goodbyes.push_back(f); return ESP_OK; }
void simSaveRtcMemory(bool sleep);
void sim::reboot(const char *reason) {
  if (!strcmp(reason, "software")) for (auto f : goodbyes) f();
  simSaveRtcMemory(false);
  leaveProgram(reason);
}

// ---------- time ----------
static std::atomic<uint64_t> bootTime{port::micros()};

uint64_t sim::realMicros() { return port::micros() - bootTime; }
// While a sensor sends its data, the task that reads it has a clock of its own. This clock only goes on with the calls of the task,
// so a busy computer cannot change the data. It ends with the data, with delay() or millis(), or after a moment.
static thread_local struct Frame { bool on = false; uint64_t time = 0, real = 0; uint8_t calls = 0; } frame;
uint64_t sim::frameClock(uint32_t us) {
  if (!frame.on) { frame.on = true; frame.time = frame.real = realMicros(); }
  return frame.time += us;
}
void sim::endFrame() {
  if (!frame.on) return;
  frame.on = false;
  uint64_t real = realMicros();
  if (frame.time > real) port::sleep(frame.time - real);
}

static thread_local uint64_t late = 0, waited = 0, plan = 0;   // plan: the interrupt has not looked at the clock yet
uint64_t sim::now() {
  uint64_t real = realMicros();
  if (frame.on) { if (real - frame.real < 200000) return frame.time += ++frame.calls % 2; frame.on = false; }
  if (plan) { late = real > plan ? real - plan : 0; plan = 0; }   // its first look shows the planned time, also when the computer stopped it just before
  return real > late ? real - late : 0;
}
Punctual::Punctual(uint64_t planned) { uint64_t real = realMicros(); late = planned && real > planned ? real - planned : 0; plan = planned; }
Punctual::~Punctual() { late = plan = 0; }
// A pause of an interrupt counts from its planned time, too.
static void lookAtClock() { if (plan) sim::now(); }
void sim::waitUntil(uint64_t time) {
  lookAtClock();
  uint64_t t = realMicros();
  if (t + 300 < time) port::sleep(time - t - 150);
  while (realMicros() < time) std::this_thread::yield();
}
uint64_t sim::delayedMicros() { return waited; }

uint32_t micros() { checkpoint(); return static_cast<uint32_t>(sim::now()); }
uint32_t millis() { endFrame(); checkpoint(); return static_cast<uint32_t>(sim::now() / 1000); }
int64_t esp_timer_get_time() { return static_cast<int64_t>(sim::now()); }
void delay(uint32_t ms) { endFrame(); lookAtClock(); flushQueue(); if (inInterrupt()) port::sleep(ms * 1000ULL); else rest(ms * 1000ULL); }
void delayMicroseconds(uint32_t us) {
  if (frame.on) { frame.time += us; return; }
  ports();
  lookAtClock();
  waited += us;
  uint64_t end = realMicros() + us;
  if (us > 2000) { flushQueue(); port::sleep(us - 1000); }
  while (realMicros() < end) {}
}
void ets_delay_us(uint32_t us) { delayMicroseconds(us); }
void esp_rom_delay_us(uint32_t us) { delayMicroseconds(us); }
uint32_t ets_get_cpu_frequency() { return static_cast<uint32_t>(board.mhz[0]); }
void yield() { checkpoint(); std::this_thread::yield(); }
uint32_t esp_cpu_get_cycle_count() { return static_cast<uint32_t>(realMicros() * static_cast<uint64_t>(board.mhz[0])); }

// ---------- the clock ----------
// It starts in 1970 when the board gets power, and runs on during sleep and restarts. The number is the time of the computer at which the clock of the board was 0.
RTC_NOINIT_ATTR static struct { uint32_t valid; int64_t zero; } boardClock;
static int64_t computerClock() { return std::chrono::duration_cast<std::chrono::microseconds>(std::chrono::system_clock::now().time_since_epoch()).count(); }
static int64_t clockNow() {
  if (boardClock.valid != 0x71c0c4) { boardClock.zero = computerClock() - static_cast<int64_t>(sim::now()); boardClock.valid = 0x71c0c4; }
  return computerClock() - boardClock.zero;
}
extern "C" time_t simTime(time_t *out) { time_t now = static_cast<time_t>(clockNow() / 1000000); if (out) *out = now; return now; }
extern "C" int simGetTimeOfDay(struct timeval *tv, void *) { int64_t now = clockNow(); if (tv) { tv->tv_sec = static_cast<decltype(tv->tv_sec)>(now / 1000000); tv->tv_usec = static_cast<decltype(tv->tv_usec)>(now % 1000000); } return 0; }
int simSetTimeOfDay(const struct timeval *tv, const void *) { clockNow(); if (tv) boardClock.zero = computerClock() - (static_cast<int64_t>(tv->tv_sec) * 1000000 + tv->tv_usec); return 0; }

// The time from the internet: the clock of the computer, as soon as the board is in the internet.
static struct { std::atomic<bool> on{false}, set{false}; uint64_t at = 0; std::atomic<uint32_t> every{3600000}; std::atomic<sntp_sync_time_cb_t> tell{nullptr}; } sntp;
static void startSntp() { sntp.at = 0; sntp.on = true; }
void sim::clockTick(bool internet) {
  if (!sntp.on) return;
  if (!internet) { sntp.at = 0; return; }
  if (!sntp.at) sntp.at = realMicros() + 60000;   // the way to the server and back
  if (realMicros() < sntp.at) return;
  sntp.at = realMicros() + sntp.every * 1000ULL;
  clockNow(); boardClock.zero = 0; sntp.set = true;
  if (sntp.tell) xTaskCreate([](void *) { struct timeval now; simGetTimeOfDay(&now, nullptr); if (sntp_sync_time_cb_t f = sntp.tell) f(&now); vTaskDelete(nullptr); }, "sntp", 3072, nullptr, 18, nullptr);
}
void sntp_set_time_sync_notification_cb(sntp_sync_time_cb_t f) { sntp.tell = f; }
void sntp_set_sync_interval(uint32_t ms) { sntp.every = max<uint32_t>(ms, 15000); }
uint32_t sntp_get_sync_interval(void) { return sntp.every; }
sntp_sync_status_t sntp_get_sync_status(void) { return sntp.set.exchange(false) ? SNTP_SYNC_STATUS_COMPLETED : SNTP_SYNC_STATUS_RESET; }
bool sntp_restart(void) { if (!sntp.on) return false; startSntp(); return true; }
void esp_sntp_init(void) { startSntp(); }
void esp_sntp_stop(void) { sntp.on = false; }
bool esp_sntp_enabled(void) { return sntp.on; }
void configTime(long gmtOffset, int daylightOffset, const char *server1, const char *, const char *) {
  long west = -(gmtOffset + daylightOffset);
  char tz[40];
  snprintf(tz, sizeof tz, "SIM%s%ld:%02ld", west < 0 ? "-" : "", labs(west) / 3600, labs(west) / 60 % 60);
  configTzTime(tz, server1);
}
void configTzTime(const char *tz, const char *, const char *, const char *) { port::setTimeZone(tz); startSntp(); }
bool getLocalTime(struct tm *info, uint32_t ms) {
  for (uint32_t start = millis();; delay(10)) {
    time_t now = simTime(nullptr);
    localtime_r(&now, info);
    if (info->tm_year > 116) return true;   // a clock that shows a year before 2017 was never set
    if (millis() - start > ms) break;
  }
  if (!sntp.on) hint("getLocalTime() found no time: nobody has set the clock. Call configTime() or configTzTime() first, as on the board.");
  return false;
}

// ---------- Ticker ----------
struct Ticker::State { esp_timer_handle_t timer = nullptr; callback_function_t f; ~State() { esp_timer_stop(timer); esp_timer_delete(timer); } };
static std::mutex tickerMutex;   // the function of a Ticker may call detach(), while loop() asks active()
void Ticker::start(uint64_t us, callback_function_t f, bool again) {
  detach();
  auto s = std::make_shared<State>();
  s->f = std::move(f);
  esp_timer_create_args_t how = {};
  how.callback = [](void *state) { static_cast<State *>(state)->f(); };
  how.arg = s.get();
  esp_timer_create(&how, &s->timer);
  { std::lock_guard<std::mutex> lock(tickerMutex); state_ = s; }
  if (again) esp_timer_start_periodic(s->timer, us); else esp_timer_start_once(s->timer, us);
}
void Ticker::detach() {
  static auto *old = new std::vector<std::shared_ptr<State>>;   // a function that is just running must not lose its memory
  std::shared_ptr<State> s, gone;
  {
    std::lock_guard<std::mutex> lock(tickerMutex);
    s.swap(state_);
    if (!s) return;
    old->push_back(s);
    if (old->size() > 50) { gone = old->front(); old->erase(old->begin()); }
  }
  esp_timer_stop(s->timer);
}
void Ticker::restart_us(uint64_t us) { if (state_) esp_timer_restart(state_->timer, us); }
bool Ticker::active() const {
  std::shared_ptr<State> s;
  { std::lock_guard<std::mutex> lock(tickerMutex); s = state_; }
  return s && esp_timer_is_active(s->timer);
}

// ---------- pins ----------
// Some boards have a light with a chip inside. RGB_BUILTIN is not the number of a pin. Only pinMode(), digitalWrite(), digitalRead() and rgbLedWrite() know it.
static std::atomic<uint8_t> rgbValue;
static bool isRgb(uint8_t pin) { return board.rgb >= 0 && pin == board.rgbName; }

int sim::numberOf(int gpio) {
  for (int i = 0; i < board.numbers; i++) if (board.gpios[i] == gpio) return i;
  return board.numbers ? -1 : gpio;
}
int sim::gpioOf(int number) {
  if (!board.numbers || number < 0) return number;
  if (number < board.numbers) return board.gpios[number];
  hint("There is no pin %d. On the %s, a sketch writes the number of the pin and not the GPIO: %s.", number, board.name, board.numbersInWords);
  return -1;
}
int8_t digitalPinToGPIONumber(int8_t number) {
  if (number < 0) hint("There is no pin %d.", number);
  return static_cast<int8_t>(gpioOf(number));
}
int8_t gpioNumberToDigitalPin(int8_t gpio) { return static_cast<int8_t>(numberOf(gpio)); }

static bool badPin(uint8_t pin, const char *what) {
  if (board.numbers && pin == 255) return true;   // the page knows it already
  if (isRgb(pin)) {
    const std::string name = board.rgb == board.rgbAt ? "RGB_BUILTIN" : std::to_string(board.rgbAt);
    hint("%s does not work with RGB_BUILTIN. This light understands only colors: rgbLedWrite(%s, red, green, blue), each from 0 to 255. Libraries for such lights need its GPIO: %d.", what, name.c_str(), board.rgbAt);
    return true;
  }
  if (!among(board.gpio, pin)) {
    hint("%s: this board has no GPIO %d.", what, pin);
    return true;
  }
  if (among(board.memoryPins, pin)) hint("GPIO %d belongs to the flash memory of the %s. Do not use it.", pin, board.chip);
  if (among(board.usbPins, pin)) hint("GPIO %d belongs to the USB socket. On the real board, the Serial Monitor ends when the sketch uses this pin.", pin);
  return false;
}
static bool isOutput(uint8_t pin) { return (pins[pin].mode & OUTPUT) == OUTPUT; }
static struct Pwm { bool on = false; uint32_t frequency = 0, duty = 0; uint8_t bits = 8; int8_t channel = -1; bool turned = false, density = false; uint32_t fade = 0; } pwm[kPins];

/** The newer chips do what the official package does, also when that is a surprise: only pinMode() gives a pin to digitalWrite(), and PWM or analogRead() take it away again.
    The first ESP32 is more friendly than a real board here, because old projects count on it. docs/LIMITS.md says it. */
static bool strict() { return board.open != 0; }
static bool taken[kPins];   // by PWM, since the last pinMode()
static bool measured[kPins];   // by analogRead(), since the last pinMode()
static uint8_t adcBits = 12;

// The page draws about 30 pictures a second, but a pin can switch a million times. When it changes more than once during one
// picture, the server also gets the share of time that it was HIGH. So the light of an LED becomes weaker, as for the eye.
static constexpr uint64_t kPicture = 30000;     // microseconds
static constexpr uint32_t kMostChanges = 100;   // more changes than this during one picture are not sent one by one
static struct Fast {
  bool on = false, late = false;                       // the share is shown, the last level is not sent yet
  uint8_t level = 0, first = 0;                        // now, and after the change that started the counting
  uint64_t told = 0, start = 0, since = 0, high = 0;   // last message, start of the counting, last change, time HIGH
  uint64_t turn = 0, highThen = 0;                     // only whole turns (HIGH, LOW, and HIGH again) give a steady value
  uint32_t turns = 0, changes = 0;
} fast[kPins];
static std::mutex fastMutex;
static std::atomic<bool> switched{false};              // an output changed during this loop()

static void levelChanged(uint8_t pin, uint8_t level) {
  std::lock_guard<std::mutex> lock(fastMutex);
  Fast &f = fast[pin];
  uint64_t now = realMicros();
  if (!f.on && !f.changes) { f.first = level; f.told = f.start = now; }
  else {
    if (f.level) f.high += now - f.since;
    if (level == f.first) { f.turns++; f.turn = now; f.highThen = f.high; }
  }
  f.level = level;
  f.since = now;
  f.changes++;
  if (pins[pin].exact) {   // a chip counts every change
    char line[48];
    snprintf(line, sizeof line, "w %d %d %llu", pin, level, static_cast<unsigned long long>(now));
    queue(line);
  } else {
    f.late = f.changes > kMostChanges;
    if (!f.late) send("W %d %d", pin, level);
  }
  switched = true;
  outputsChanged();
}
static struct Dac { bool on = false, late = false; int millivolts = 0; uint64_t told = 0; } dac[2];
static std::mutex dacMutex;
static void dacTick() {
  std::lock_guard<std::mutex> lock(dacMutex);
  for (int i = 0; i < 2; i++) if (dac[i].late) { dac[i].late = false; dac[i].told = realMicros(); send("V %d %d", board.dac[i], dac[i].millivolts); }
}
static int dacOf(uint8_t pin) { return pin == board.dac[0] ? 0 : pin == board.dac[1] ? 1 : -1; }
/** Returns true if there was an analog output on this pin. */
static bool dacOff(uint8_t pin) {
  int i = dacOf(pin);
  if (i < 0) return false;
  std::lock_guard<std::mutex> lock(dacMutex);
  bool was = dac[i].on;
  dac[i] = Dac();
  return was;
}
static void fastTick() {
  dacTick();
  std::lock_guard<std::mutex> lock(fastMutex);
  uint64_t now = realMicros();
  for (int pin = 0; pin < kPins; pin++) {
    Fast &f = fast[pin];
    if ((!f.on && !f.changes) || now - f.told < kPicture) continue;
    if (f.late) send("W %d %d", pin, f.level);
    if (f.changes <= (f.on ? 0u : 1u)) {   // it switches slowly, or not any more
      if (f.on) send("F %d", pin);
      f = Fast();
      continue;
    }
    uint64_t high = f.high + (f.level ? now - f.since : 0), time = now - f.start;
    double hertz = 0;
    if (f.turn > f.start) {
      high = f.highThen; time = f.turn - f.start; hertz = f.turns * 1e6 / static_cast<double>(time);
      f.start = f.turn; f.high -= high; f.turns = 0;
    }
    send("F %d %.4f %.1f", pin, static_cast<double>(high) / static_cast<double>(time), hertz);
    f.on = true; f.late = false; f.changes = 0; f.told = now;
  }
}
/** Before the pin gets another job. */
static void endFast(uint8_t pin) {
  std::lock_guard<std::mutex> lock(fastMutex);
  if (fast[pin].late) send("W %d %d", pin, fast[pin].level);
  fast[pin] = Fast();
}

static const uint64_t kStep = 20000;   // who waits in small steps counts at most this many microseconds for one. More means that the computer stood still
void sim::outputsChanged() { stale = true; }
void sim::sync() {
  ports();
  if (!stale.exchange(false)) return;
  dacTick();
  uint32_t id;
  { std::lock_guard<std::mutex> lock(sendMutex); id = ++ackNext; append("k " + std::to_string(id)); sendOutbox(); }
  // The answer takes less than a millisecond. When the whole computer stood still, it still comes, and an old level would look like a key that somebody let go.
  uint64_t waited = 0;
  for (uint64_t t = realMicros(), now; ackSeen < id && waited < 200000; t = now) {
    if (waited < 60) std::this_thread::yield(); else port::sleep(20);
    now = realMicros();
    waited += min<uint64_t>(now - t, kStep);
  }
}

/** When digitalWrite() came before pinMode(). That is right if pinMode() follows soon: some libraries do it, and it keeps a relay quiet at the start. */
static std::atomic<uint64_t> tooEarly[kPins];
static std::atomic<uint64_t> awake{1};   // microseconds in which this program could work. When the whole computer stands still, pinMode() cannot come, so that time does not count
static std::atomic<bool> wasOutput[kPins];   // a library changes the direction all the time, for example for a sensor with one data wire
static void writeTick() {
  static uint64_t last = 0;
  uint64_t now = realMicros();
  if (now > last) awake += min<uint64_t>(now - last, kStep);   // this comes every 10 ms, or more often
  last = now;
  for (int pin = 0; pin < kPins; pin++) {
    uint64_t since = tooEarly[pin];
    if (!since || awake < since + 500000 || !tooEarly[pin].compare_exchange_strong(since, 0)) continue;
    if (strict() && taken[pin]) { hint("digitalWrite on GPIO %d has no effect, because analogWrite(), ledcAttach() or tone() took the pin. Call pinMode(%d, OUTPUT) again.", pin, numberOf(pin)); continue; }
    if (isOutput(static_cast<uint8_t>(pin))) continue;
    if (pins[pin].mode == INPUT && pins[pin].output) hint("digitalWrite on GPIO %d has no effect, because the pin is an input. For the pull-up resistor use pinMode(%d, INPUT_PULLUP).", pin, numberOf(pin));
    else hint("digitalWrite on GPIO %d has no effect. Call pinMode(%d, OUTPUT) first.", pin, numberOf(pin));
  }
}

static void endRmt(uint8_t pin);
static void setMode(uint8_t pin, uint8_t mode) {
  endRmt(pin);
  if ((mode & OUTPUT) == OUTPUT) { tooEarly[pin] = 0; wasOutput[pin] = true; }
  bool same = pins[pin].mode == mode && !pwm[pin].on, late = strict() && pwm[pin].on;   // late: during PWM, the page did not hear of a new level
  pwm[pin].on = taken[pin] = false;
  if (dacOff(pin)) { queue("V " + std::to_string(pin)); same = false; }
  pins[pin].mode = mode;
  if (oneWireMode(pin, mode)) return;
  dhtPinMode(pin, mode);
  if (same) return;
  endFast(pin);
  char line[60];
  snprintf(line, sizeof line, "M %d %d %llu", pin, mode, static_cast<unsigned long long>(realMicros()));
  queue(line);
  if (isOutput(pin) && !(mode & OPEN_DRAIN)) countPulse(pin, pins[pin].output ? kHigh : kLow);
  if (isOutput(pin) && (pins[pin].output || late)) queue((pins[pin].exact ? "w " : "W ") + std::to_string(pin) + (pins[pin].output ? " 1 " : " 0 ") + std::to_string(realMicros()));   // the pin remembers its last level
  outputsChanged();
}

void sim::busTakes(uint8_t pin, const char *bus) { if (!among(board.gpio, pin)) return; spiLoses(pin, bus); measured[pin] = false; setMode(pin, 0); }

volatile uint32_t simPortOut[2];
std::atomic<uint32_t> sim::portKnown[2];
volatile uint32_t *simPortInput(int group) { return &portIn[group]; }

static void ownEdge(uint8_t pin, uint8_t level);
static std::mutex portMutex;   // simPortOut and portKnown change together. Otherwise another task thinks that somebody wrote through the pointer
static void setLevel(uint8_t pin, uint8_t value) {
  {
    std::lock_guard<std::mutex> lock(portMutex);
    setBit(simPortOut[pin / 32], pin, value);
    if (value) portKnown[pin / 32] |= 1u << (pin & 31); else portKnown[pin / 32] &= ~(1u << (pin & 31));
  }
  if (strict() && pwm[pin].on) { pins[pin].output = value; return; }   // the level waits for the end of PWM
  setBit(portIn[pin / 32], pin, value);
  bool changed = pins[pin].output != value || pwm[pin].on;
  if (!pins[pin].mode) return;   // since version 3 of the core, a pin does nothing before pinMode()
  pins[pin].output = value;
  pwm[pin].on = false;
  if (oneWireWrite(pin, value)) return;
  dhtWrite(pin, value);
  if (!isOutput(pin)) return;
  if (changed) { levelChanged(pin, value); sonarWrite(pin, value); if (!(pins[pin].mode & OPEN_DRAIN)) countPulse(pin, value ? kHigh : kLow); ownEdge(pin, value); }
}

void sim::portsChanged() {
  for (int group = 0; group < 2; group++) {
    uint32_t value, change;
    { std::lock_guard<std::mutex> lock(portMutex); value = __atomic_load_n(&simPortOut[group], __ATOMIC_SEQ_CST); change = value ^ portKnown[group].exchange(value); }
    for (int i = 0; i < 32 && group * 32 + i < kPins; i++) if (change >> i & 1) setLevel(static_cast<uint8_t>(group * 32 + i), value >> i & 1);
  }
}

void pinMode(uint8_t pin, uint8_t mode) {
  if (isRgb(pin)) pin = static_cast<uint8_t>(board.rgb);
  if (badPin(pin, "pinMode")) return;
  checkpoint();
  if (among(board.readOnly, pin) && (mode & OUTPUT) == OUTPUT) { hint("GPIO %d can only read. It cannot be an OUTPUT.", pin); return; }
  measured[pin] = false;
  spiLoses(pin, "pinMode"); soundLoses(pin, "pinMode");
  if (among(board.readOnly, pin) && (mode & (PULLUP | PULLDOWN)) && mode != ANALOG) hint("GPIO %d has no internal pull-up or pull-down. Add a resistor.", pin);
  setMode(pin, mode);
}

void digitalWrite(uint8_t pin, uint8_t value) {
  if (isRgb(pin)) { rgbValue = value; const uint8_t v = value ? RGB_BRIGHTNESS : 0; rgbLedWrite(pin, v, v, v); return; }
  if (badPin(pin, "digitalWrite")) return;
  checkpoint();
  bool refused = strict() && (taken[pin] || pins[pin].mode == ANALOG);
  if (!refused) setLevel(pin, value ? HIGH : LOW);
  uint64_t never = 0;
  if (refused || (!isOutput(pin) && !wasOutput[pin])) tooEarly[pin].compare_exchange_strong(never, awake);
}

static double shareOf(const Pwm &p) { return p.duty >= (1u << p.bits) - 1 ? 1.0 : p.duty / static_cast<double>(1u << p.bits); }
/** The level at the pin, or kFloating. */
static int levelAt(uint8_t pin) {
  int level;
  if (oneWireRead(pin, &level) || pulsesRead(pin, &level) || dhtRead(pin, &level)) return level;
  uint8_t mode = pins[pin].mode;
  if (pwm[pin].on) { double share = shareOf(pwm[pin]); return pwm[pin].frequency && (fmod(static_cast<double>(sim::now()) * pwm[pin].frequency / 1e6, 1.0) < share) != pwm[pin].turned; }
  if ((mode & OUTPUT) == OUTPUT && !(mode & OPEN_DRAIN && pins[pin].output)) return pins[pin].output;
  if (channel < 0) return (mode & PULLUP) == PULLUP ? kHigh : kLow;   // an object of a library already reads before setup(), and the parts are not there yet
  sync();
  if (pins[pin].input == kFloating && mode & (PULLUP | PULLDOWN)) return mode & PULLUP ? kHigh : kLow;
  if (pins[pin].input == kFloating && !mode && among(board.up, pin)) return kHigh;
  return pins[pin].input;
}
int digitalRead(uint8_t pin) {
  if (isRgb(pin)) return rgbValue;   // what digitalWrite() said last
  if (badPin(pin, "digitalRead")) return LOW;
  checkpoint();
  if (strict() && !pwm[pin].on && channel >= 0) {
    if (!pins[pin].mode && !among(board.open, pin)) { hint("digitalRead: GPIO %d gives always LOW before pinMode(). Call pinMode(%d, INPUT) first.", pin, numberOf(pin)); return LOW; }
    if (pins[pin].mode == ANALOG) { hint("digitalRead: GPIO %d gives always LOW after analogRead(). Call pinMode(%d, INPUT) again.", pin, numberOf(pin)); return LOW; }
  }
  int level = levelAt(pin);
  if (level != kFloating) return level;
  if (dht[pin].present) return HIGH;
  if (ackSeen != ackNext) return LOW;   // a very busy computer: the circuit is not calculated yet, so nobody knows if the wires are wrong
  hint("GPIO %d is not connected to HIGH or LOW. Its value has no meaning, and on a real board it can jump. Use INPUT_PULLUP or check the wires.", pin);
  return LOW;   // measured: free pins of a real board read LOW
}

// The attenuation of the ESP32 package: a pin takes the one of analogSetAttenuation() at its first analogRead(). Before that, the package forgets analogSetPinAttenuation().
// And analogReadMilliVolts() always counts with the one of analogSetAttenuation().
static uint8_t attenuation[kPins], usualAttenuation;   // 3 minus the setting, so 0 is the usual one: 11 dB
static void setAttenuation(uint8_t a) { usualAttenuation = a; for (uint8_t i = 0; i < kPins; i++) attenuation[i] = a; }
void analogSetAttenuation(adc_attenuation_t a) { if (a < ADC_ATTENDB_MAX) setAttenuation(static_cast<uint8_t>(ADC_11db - a)); }
void analogSetPinAttenuation(uint8_t pin, adc_attenuation_t a) {
  if (pin >= kPins || a >= ADC_ATTENDB_MAX) return;
  uint8_t own = static_cast<uint8_t>(ADC_11db - a);
  if (measured[pin]) attenuation[pin] = own;
  else if (own != usualAttenuation) hint("analogSetPinAttenuation(%d, ...) has no effect before the first analogRead(%d). Use analogSetAttenuation() instead: it is for all pins, and works at once.", numberOf(pin), numberOf(pin));
}
void analogSetWidth(uint8_t bits) { adcBits = constrain(bits, 9, 12); setAttenuation(usualAttenuation); }
void analogReadResolution(uint8_t bits) { adcBits = constrain(bits, 1, 16); if (!strict()) setAttenuation(usualAttenuation); }   // on the first ESP32, it sets up every pin again
bool adcAttachPin(uint8_t pin) { return pin < kPins; }
/** The converter of the first ESP32 sees nothing below about 0.14 V. Above 2.45 V it is not straight any more, and from about 3.1 V on it always says 4095.
 *  The lines are the ones of a middle chip, for the four attenuations and the two converters. A real board was at most 60 mV away from them.
 *  The newer chips have a table of nine points for each attenuation instead: see "curve" in parts/boards/chips.mjs. */
static const struct { int offset, slope; } adcLines[2][4] = {{{75, 15423}, {78, 20473}, {107, 28327}, {142, 52798}}, {{63, 15371}, {66, 20457}, {89, 28380}, {128, 52950}}};
static const int adcBend[3][2] = {{2880, 2453}, {3520, 2868}, {4096, 3134}};   // number and millivolts
static int adcNumber(int mv, bool second, int a) {
  if (const int16_t *c = board.curve[a]; c[8]) {
    int i = 0;
    while (i < 7 && mv >= c[i + 1]) i++;
    return constrain(512 * i + ((mv - c[i]) * 1024 / (c[i + 1] - c[i]) + 1) / 2, 0, 4095);
  }
  auto line = adcLines[second][a];
  if (a == ADC_11db && mv > adcBend[0][1]) {
    int i = mv < adcBend[1][1] ? 0 : 1;
    return min(4095, adcBend[i][0] + (mv - adcBend[i][1]) * (adcBend[i + 1][0] - adcBend[i][0]) / (adcBend[i + 1][1] - adcBend[i][1]));
  }
  return min(4095, (max(0, mv - line.offset) * 65536 + line.slope / 2) / line.slope);
}
static uint32_t adcVolts(int number, bool second, int a) {
  if (const int16_t *c = board.curve[a]; c[8]) { int i = number / 512; return static_cast<uint32_t>(c[i] + ((number - 512 * i) * (c[i + 1] - c[i]) + 256) / 512); }
  auto line = adcLines[second][a];
  if (a == ADC_11db && number >= adcBend[0][0]) {
    int i = number < adcBend[1][0] ? 0 : 1;
    return static_cast<uint32_t>(adcBend[i][1] + (number - adcBend[i][0]) * (adcBend[i + 1][1] - adcBend[i][1]) / (adcBend[i + 1][0] - adcBend[i][0]));
  }
  return static_cast<uint32_t>((number * line.slope + 32768) / 65536 + line.offset);
}
static bool secondAdc(uint8_t pin) { return !among(board.adc1, pin); }
/** The number of the converter, 0 to 4095, or -1. */
static int convert(uint8_t pin) {
  bool adc1 = among(board.adc1, pin), adc2 = among(board.adc2, pin);
  if (badPin(pin, "analogRead")) return -1;
  checkpoint();
  if (!adc1 && !adc2) { hint("GPIO %d cannot read analog values. Use %s.", pin, board.analogPins); return -1; }
  if (adc2 && board.adc2Never) { hint("GPIO %d cannot read analog values. It belongs to the second converter of the %s, and that one does not work right. Use %s.", pin, board.chip, board.analogPins); return -1; }
  if (adc2 && WiFi.getMode() != WIFI_OFF) { hint("GPIO %d cannot read analog values while Wi-Fi is on. Use %s.", pin, board.analogPins); return -1; }
  if (strict() && pins[pin].mode != ANALOG) {
    if (!isOutput(pin) && pins[pin].mode & (PULLUP | PULLDOWN)) hint("analogRead() switched the resistor of pinMode() at GPIO %d off. Use a real resistor in your circuit.", pin);
    setMode(pin, ANALOG);
  }
  if (!measured[pin]) { measured[pin] = true; attenuation[pin] = usualAttenuation; spiLoses(pin, "analogRead"); soundLoses(pin, "analogRead"); }
  uint64_t start = realMicros();
  sync();
  int mv = pins[pin].millivolts;
  uint64_t time = realMicros() - start;
  if (!strict() && time < 38) delayMicroseconds(static_cast<uint32_t>(38 - time));   // a real board needs 40 microseconds for one value. Nobody measured it at the newer chips
  if (mv < 0) { hint("GPIO %d is not connected. Its analog value has no meaning.", pin); return static_cast<int>((realMicros() / 9000 * 2654435761u >> 16) % 10); }   // measured: free pins of a real board gave 0 to 9
  return adcNumber(min(mv, 3300), secondAdc(pin), ADC_11db - attenuation[pin]);
}
uint32_t analogReadMilliVolts(uint8_t pin) {
  int v = convert(pin);
  if (v < 0) return 0;
  if (attenuation[pin] != usualAttenuation) hint("analogReadMilliVolts(%d) gives a wrong number, because it does not know of analogSetPinAttenuation(). Use analogSetAttenuation() instead.", numberOf(pin));
  return adcVolts(v, secondAdc(pin), ADC_11db - usualAttenuation);
}
uint16_t analogRead(uint8_t pin) { int v = max(0, convert(pin)); return static_cast<uint16_t>(adcBits > 12 ? v << (adcBits - 12) : v >> (12 - adcBits)); }

bool dacWrite(uint8_t pin, uint8_t value) {
  if (dacOf(pin) < 0) { hint("dacWrite works only on GPIO %d and GPIO %d.", board.dac[0], board.dac[1]); return false; }
  Dac &d = dac[dacOf(pin)];
  int mv = static_cast<int>(lround(value * 3300 / 255.0));
  bool first, soon;
  { std::lock_guard<std::mutex> lock(dacMutex); if (d.on && d.millivolts == mv) return true; first = !d.on; }
  if (first) { endFast(pin); pwm[pin].on = false; pins[pin].mode = ANALOG; }
  { std::lock_guard<std::mutex> lock(dacMutex); d.on = d.late = true; d.millivolts = mv; soon = realMicros() - d.told > 2000; }
  outputsChanged();
  switched = true;
  if (soon) dacTick();   // a loop that writes a wave is much faster than the page
  return true;
}
bool dacDisable(uint8_t pin) {
  if (dacOf(pin) < 0) return false;
  if (dacOff(pin)) { pins[pin].mode = 0; send("V %d", pin); outputsChanged(); }
  return true;
}

// ---------- PWM ----------
static void sendPwm(uint8_t pin) {
  Pwm &p = pwm[pin];
  countOwnPwm(pin);
  endFast(pin);
  if (dacOff(pin)) queue("V " + std::to_string(pin));
  p.on = taken[pin] = true;
  measured[pin] = false;
  pins[pin].mode = OUTPUT;
  double duty = shareOf(p);
  if (p.turned) duty = 1 - duty;
  send("P %d %.6f %u", pin, p.frequency ? duty : 0.0, p.frequency);
  outputsChanged();
}
static bool possible(uint32_t frequency, uint8_t bits) {
  if (!frequency || !bits || bits > board.pwmBits) { hint("PWM needs a frequency above 0 and a resolution of 1 to %d bits.", board.pwmBits); return false; }
  if (static_cast<uint64_t>(frequency) << bits > board.pwmClock) {
    int most = 0;
    while (most < board.pwmBits && static_cast<uint64_t>(frequency) << (most + 1) <= board.pwmClock) most++;
    hint("PWM with %u Hz and %u bits is not possible on the %s. With %u Hz use at most %d bits.", static_cast<unsigned>(frequency), bits, board.chip, static_cast<unsigned>(frequency), most);
    return false;
  }
  if ((static_cast<uint64_t>(frequency) << bits) < 977) { hint("PWM with %u Hz and %u bits is not possible on the %s. Use more bits for such a slow signal.", static_cast<unsigned>(frequency), bits, board.chip); return false; }
  return true;
}
static bool attachPwm(uint8_t pin, uint32_t frequency, uint8_t bits, int channel) {
  if (badPin(pin, "ledcAttach")) return false;
  if (among(board.readOnly, pin)) { hint("GPIO %d can only read. It cannot make PWM.", pin); return false; }
  if (!possible(frequency, bits)) return false;
  spiLoses(pin, "analogWrite() or ledcAttach"); soundLoses(pin, "analogWrite() or ledcAttach");
  int busy = 0;   // each pin needs a channel of its own, if the sketch does not give the same one to several pins
  std::set<std::pair<uint32_t, int>> clocks{{frequency, bits}};   // pins with the same frequency and as many bits share a clock
  for (int i = 0; i < kPins; i++) {
    const Pwm &p = pwm[i];
    if (i == pin || !p.on || p.density) continue;
    clocks.insert({p.frequency, p.bits});
    if (p.channel < 0 || (p.channel != channel && std::none_of(pwm, pwm + i, [&p](const Pwm &q) { return q.on && q.channel == p.channel; }))) busy++;
  }
  if (busy >= board.pwmChannels) { hint("The %s can make PWM on %d pins at the same time, not on more. GPIO %d stays as it is. Use ledcDetach() for a pin that is not needed.", board.chip, board.pwmChannels, pin); return false; }
  if (static_cast<int>(clocks.size()) > board.pwmFrequencies) { hint("The %s can make %d different PWM frequencies at the same time, not more. GPIO %d stays as it is. Use the same frequency and the same number of bits for several pins.", board.chip, board.pwmFrequencies, pin); return false; }
  pwm[pin] = Pwm();
  pwm[pin].frequency = frequency; pwm[pin].bits = bits; pwm[pin].channel = static_cast<int8_t>(channel);
  sendPwm(pin);
  return true;
}
bool ledcAttach(uint8_t pin, uint32_t frequency, uint8_t bits) { return attachPwm(pin, frequency, bits, -1); }
bool ledcAttachChannel(uint8_t pin, uint32_t f, uint8_t bits, uint8_t channel) {
  if (channel >= board.pwmChannels) { hint("The %s has only the PWM channels 0 to %d.", board.chip, board.pwmChannels - 1); return false; }
  uint32_t duty = 0;
  for (const Pwm &p : pwm) if (p.on && p.channel == channel) duty = p.duty;   // several pins can share a channel
  if (!attachPwm(pin, f, bits, channel)) return false;
  if (duty) { pwm[pin].duty = duty; sendPwm(pin); }
  return true;
}
bool ledcWrite(uint8_t pin, uint32_t duty) {
  if (pin >= kPins || !pwm[pin].on) { hint("ledcWrite on GPIO %d needs ledcAttach first.", pin); return false; }
  checkpoint();
  pwm[pin].fade++;
  if (pwm[pin].duty != duty) { pwm[pin].duty = duty; sendPwm(pin); }
  return true;
}
bool ledcWriteChannel(uint8_t channel, uint32_t duty) {
  bool found = false;
  for (int i = 0; i < kPins; i++) if (pwm[i].on && pwm[i].channel == channel) found = ledcWrite(static_cast<uint8_t>(i), duty);
  if (!found) hint("ledcWriteChannel: no pin uses the channel %d. Call ledcAttachChannel first.", channel);
  return found;
}
uint32_t ledcRead(uint8_t pin) { return pin < kPins ? pwm[pin].duty : 0; }
uint32_t ledcReadFreq(uint8_t pin) { return pin < kPins && pwm[pin].on && pwm[pin].duty ? pwm[pin].frequency : 0; }
uint32_t ledcWriteTone(uint8_t pin, uint32_t frequency) {
  if (pin >= kPins || !pwm[pin].on) return 0;
  if (frequency) { pwm[pin].bits = 10; pwm[pin].frequency = frequency; }
  pwm[pin].duty = frequency ? (1u << pwm[pin].bits) / 2 : 0;
  sendPwm(pin);
  return frequency;
}
uint32_t ledcWriteNote(uint8_t pin, note_t note, uint8_t octave) {
  if (octave > 8 || note >= NOTE_MAX) return 0;
  return ledcWriteTone(pin, static_cast<uint32_t>(lround(440 * pow(2, (note - NOTE_A) / 12.0 + octave - 4))));
}
uint32_t ledcChangeFrequency(uint8_t pin, uint32_t frequency, uint8_t bits) {
  if (pin >= kPins || !pwm[pin].on || !possible(frequency, bits)) return 0;
  pwm[pin].frequency = frequency; pwm[pin].bits = bits;
  sendPwm(pin);
  return frequency;
}
bool ledcOutputInvert(uint8_t pin, bool invert) { if (pin >= kPins || !pwm[pin].on) return false; pwm[pin].turned = invert; sendPwm(pin); return true; }
static void endPwm(uint8_t pin) { if (!strict()) pins[pin].output = 0; send("W %d %d", pin, pins[pin].output.load()); outputsChanged(); }   // strict: back to the level that digitalWrite() gave it before
bool ledcDetach(uint8_t pin) { if (pin >= kPins || !pwm[pin].on) return false; pwm[pin] = Pwm(); endPwm(pin); return true; }

static void fadeStep(uint8_t pin, uint32_t id, uint32_t from, uint32_t to, uint64_t start, uint64_t us, std::function<void()> done) {
  Pwm &p = pwm[pin];
  if (!p.on || p.fade != id) return;
  uint64_t time = realMicros() - start;
  uint32_t duty = time >= us ? to : static_cast<uint32_t>(static_cast<double>(from) + (static_cast<double>(to) - static_cast<double>(from)) * static_cast<double>(time) / static_cast<double>(us));
  if (duty != p.duty) { p.duty = duty; sendPwm(pin); }
  if (time >= us) { if (done) done(); return; }
  interruptAt(min<uint64_t>(realMicros() + 10000, start + us), [=] { fadeStep(pin, id, from, to, start, us, done); });
}
static bool fade(uint8_t pin, uint32_t from, uint32_t to, int ms, std::function<void()> done) {
  if (pin >= kPins || !pwm[pin].on) { hint("ledcFade on GPIO %d needs ledcAttach first.", pin); return false; }
  if (board.fadeHangs) hint("ledcFade works here. But with version 3.3.7 of the ESP32 core, a real board stops at it, and the sketch does not go on. There, change the brightness with ledcWrite in small steps.");
  uint32_t id = ++pwm[pin].fade;
  pwm[pin].duty = from;
  sendPwm(pin);
  uint64_t start = realMicros();
  interrupt([=] { fadeStep(pin, id, from, to, start, ms > 0 ? ms * 1000ULL : 1, done); });
  return true;
}
bool ledcFade(uint8_t pin, uint32_t from, uint32_t to, int ms) { return fade(pin, from, to, ms, nullptr); }
bool ledcFadeWithInterrupt(uint8_t pin, uint32_t from, uint32_t to, int ms, voidFuncPtr f) { return fade(pin, from, to, ms, f); }
bool ledcFadeWithInterruptArg(uint8_t pin, uint32_t from, uint32_t to, int ms, voidFuncPtrArg f, void *arg) { return fade(pin, from, to, ms, [f, arg] { if (f) f(arg); }); }

bool sigmaDeltaAttach(uint8_t pin, uint32_t frequency) {
  if (badPin(pin, "sigmaDeltaAttach") || among(board.readOnly, pin)) return false;
  if (frequency < 312500 || frequency > 80000000) { hint("sigmaDeltaAttach needs a frequency from 312500 to 80000000."); return false; }
  pwm[pin] = Pwm();
  pwm[pin].frequency = frequency; pwm[pin].density = true;
  sendPwm(pin);
  return true;
}
static bool isDensity(uint8_t pin) { return pin < kPins && pwm[pin].on && pwm[pin].density; }
bool sigmaDeltaWrite(uint8_t pin, uint8_t duty) { return isDensity(pin) && ledcWrite(pin, duty); }
bool sigmaDeltaDetach(uint8_t pin) { return isDensity(pin) && ledcDetach(pin); }

static uint32_t analogHz[kPins];
static uint8_t analogBits[kPins];
void analogWriteResolution(uint8_t pin, uint8_t bits) { if (pin < kPins) { analogBits[pin] = bits; pwm[pin].on = false; } }
void analogWriteFrequency(uint8_t pin, uint32_t frequency) { if (pin < kPins) { analogHz[pin] = frequency; pwm[pin].on = false; } }
void analogWrite(uint8_t pin, int value) {
  if (isRgb(pin)) { badPin(pin, "analogWrite"); return; }
  if (pin >= kPins) return;
  if (!pwm[pin].on && !ledcAttach(pin, analogHz[pin] ? analogHz[pin] : 1000, analogBits[pin] ? analogBits[pin] : 8)) return;
  ledcWrite(pin, value);
}

static std::atomic<uint32_t> toneId[kPins];
void tone(uint8_t pin, unsigned int frequency, unsigned long duration) {
  if (badPin(pin, "tone") || among(board.readOnly, pin)) return;
  uint32_t id = ++toneId[pin];
  pwm[pin] = Pwm();
  pwm[pin].frequency = frequency; pwm[pin].duty = 512; pwm[pin].bits = 10;
  sendPwm(pin);
  if (duration) interruptAt(realMicros() + duration * 1000ULL, [pin, id] {
    if (toneId[pin] != id) return;
    if (strict()) { pwm[pin].duty = 0; sendPwm(pin); } else noTone(pin);   // strict: silent, but the pin belongs to PWM until noTone()
  });
}
void noTone(uint8_t pin) { if (pin < kPins && pwm[pin].on) { ++toneId[pin]; pwm[pin].on = false; endPwm(pin); } }

/** Start of the next pulse with this level that the pin makes with its own PWM, in microseconds, or -1. */
static double nextOwnPulse(uint8_t pin, bool high, double after, double *width) {
  const Pwm &p = pwm[pin];
  double share = shareOf(p), period = 1e6 / max<uint32_t>(1, p.frequency);
  if (!p.frequency || share <= 0 || share >= 1) return -1;
  bool first = high != p.turned;   // the first part of each period
  *width = (first ? share : 1 - share) * period;
  double at = first ? 0 : share * period;
  return at + ceil((after - at) / period) * period;
}
bool sim::ownPulses(int pin, uint64_t from, uint64_t to, int64_t *rises, int64_t *falls) {
  if (pin < 0 || pin >= kPins || !pwm[pin].on) return false;
  const Pwm &p = pwm[pin];
  double share = shareOf(p), a = static_cast<double>(from) * p.frequency / 1e6, b = static_cast<double>(to) * p.frequency / 1e6;
  *rises = *falls = 0;
  if (!p.frequency || share <= 0 || share >= 1 || to <= from) return true;
  *rises = static_cast<int64_t>(floor(b) - floor(a)); *falls = static_cast<int64_t>(floor(b - share) - floor(a - share));
  if (p.turned) std::swap(*rises, *falls);
  return true;
}
unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout) {
  unsigned long width;
  if (badPin(pin, "pulseIn")) return 0;
  flushQueue();
  if (pwm[pin].on) {
    double long_ = 0, now = static_cast<double>(sim::now()), from = nextOwnPulse(pin, state != LOW, now, &long_), wait = from < 0 ? static_cast<double>(timeout) + 1 : from + long_ - now;
    waitUntil(realMicros() + static_cast<uint64_t>(min(wait, static_cast<double>(timeout))));
    return wait > static_cast<double>(timeout) ? 0 : static_cast<unsigned long>(lround(long_));
  }
  if (pulsesMeasure(pin, state ? HIGH : LOW, timeout, &width)) return width;
  uint32_t start = micros();
  while (digitalRead(pin) == state) if (micros() - start > timeout) return 0;
  while (digitalRead(pin) != state) if (micros() - start > timeout) return 0;
  uint32_t rise = micros();
  while (digitalRead(pin) == state) if (micros() - start > timeout) return 0;
  return micros() - rise;
}

// These two want the GPIOs, on every board. The sketch may have written the numbers of the pins: the page says so before the start, and a second message would only confuse.
static void swapped(uint8_t dataPin, uint8_t clockPin) { for (uint8_t pin : {dataPin, clockPin}) if (pin < board.numbers && isOutput(static_cast<uint8_t>(gpioOf(pin)))) tooEarly[pin] = 0; }
void shiftOut(uint8_t dataPin, uint8_t clockPin, uint8_t order, uint8_t value) {
  for (int i = 0; i < 8; i++) {
    digitalWrite(dataPin, bitRead(value, order == LSBFIRST ? i : 7 - i));
    digitalWrite(clockPin, HIGH);
    digitalWrite(clockPin, LOW);
  }
  swapped(dataPin, clockPin);
}
uint8_t shiftIn(uint8_t dataPin, uint8_t clockPin, uint8_t order) {
  uint8_t value = 0;
  for (int i = 0; i < 8; i++) {
    digitalWrite(clockPin, HIGH);
    value |= digitalRead(dataPin) << (order == LSBFIRST ? i : 7 - i);
    digitalWrite(clockPin, LOW);
  }
  swapped(clockPin, clockPin);
  return value;
}

// ---------- interrupts ----------
static struct Irq { std::function<void(void)> handler; int mode = 0; int last = kFloating; bool off = false; uint32_t turn = 0; } irqs[kPins];
static std::atomic<bool> irqOn[kPins];
static void whileLevel(uint8_t pin);
void attachInterrupt(uint8_t pin, std::function<void(void)> handler, int mode) {
  if (badPin(pin, "attachInterrupt")) return;
  sync();
  std::lock_guard<std::mutex> lock(irqMutex);
  uint32_t turn = irqs[pin].turn + 1;
  irqs[pin] = {std::move(handler), mode & 7, isOutput(pin) ? pins[pin].output : pins[pin].input, false, turn};
  irqOn[pin] = true;
  if (irqs[pin].mode == ONLOW || irqs[pin].mode == ONHIGH) interrupt([pin] { whileLevel(pin); });
}
void attachInterruptArg(uint8_t pin, voidFuncPtrArg handler, void *arg, int mode) { attachInterrupt(pin, [handler, arg] { handler(arg); }, mode); }
void detachInterrupt(uint8_t pin) { if (pin < kPins) { std::lock_guard<std::mutex> lock(irqMutex); irqOn[pin] = false; irqs[pin].handler = nullptr; irqs[pin].turn++; } }
static void edge(int pin, int level) {
  std::function<void(void)> run;
  {
    std::lock_guard<std::mutex> lock(irqMutex);
    Irq &i = irqs[pin];
    bool fits = i.mode == CHANGE || (i.mode == RISING && level == kHigh) || (i.mode == FALLING && level == kLow);
    if (i.handler && !i.off && level != i.last && level != kFloating && fits) run = i.handler;
    i.last = level;
  }
  if (run) run();
}
/** ONLOW and ONHIGH: again and again, as long as the pin has this level. The board does it without a pause, so that nothing else runs there. */
static void whileLevel(uint8_t pin) {
  std::function<void(void)> run;
  uint32_t turn;
  {
    std::lock_guard<std::mutex> lock(irqMutex);
    Irq &i = irqs[pin];
    if (!i.handler || (i.mode != ONLOW && i.mode != ONHIGH)) return;
    turn = i.turn;
    int level = isOutput(pin) ? pins[pin].output : pins[pin].input;
    if (!i.off && level == (i.mode == ONHIGH ? kHigh : kLow)) run = i.handler;
  }
  if (run) run();
  std::lock_guard<std::mutex> lock(irqMutex);
  if (irqs[pin].handler && irqs[pin].turn == turn) interruptAt(realMicros() + 100, [pin] { whileLevel(pin); });
}
/** A sketch can switch a pin and have an interrupt on it. That needs no wire, and it happens before the next line of the sketch. */
static void ownEdge(uint8_t pin, uint8_t level) { if (irqOn[pin] && isOutput(pin) && !(pins[pin].mode & OPEN_DRAIN)) interruptNow([pin, level] { edge(pin, level); }); }
void sim::inputChanged(int pin, int level) { if (isOutput(static_cast<uint8_t>(pin)) && !(pins[pin].mode & OPEN_DRAIN)) return; { std::lock_guard<std::mutex> lock(irqMutex); if (!irqs[pin].handler) { irqs[pin].last = level; return; } } interrupt([pin, level] { edge(pin, level); }); }

// Pulses with exact times, for example the echo of a distance sensor. Their times stay for two seconds: on a busy computer an
// interrupt comes late, and it must still find the levels of its own time.
static struct Pulses { std::atomic<uint64_t> end{0}; std::vector<uint64_t> edges; uint8_t first = 0; } pulses[kPins];
static std::mutex pulsesMutex;
static const uint64_t kPulsesStay = 2000000;
void sim::playPulses(const std::vector<PulseRow> &rows) {
  std::vector<bool> counted;
  for (const PulseRow &r : rows) counted.push_back(isCounted(r.pin));   // before the lock: the counter keeps its own lock while it reads the pins, and two locks in the other order would wait for each other forever
  std::vector<std::pair<uint64_t, std::function<void()>>> alarms;
  {
    std::lock_guard<std::mutex> lock(pulsesMutex);
    for (size_t n = 0; n < rows.size(); n++) {
      const PulseRow &r = rows[n];
      Pulses &p = pulses[r.pin];
      std::vector<uint64_t> &e = p.edges;
      std::ptrdiff_t old = 0;
      while (e.end() - e.begin() >= old + 2 && e[static_cast<size_t>(old) + 1] + kPulsesStay < r.start) old += 2;   // always two, so that the first one stays the first level
      e.erase(e.begin(), e.begin() + old);
      if (!e.empty() && (r.first != p.first || e.size() % 2 || r.start < e.back())) e.clear();
      bool fresh = e.empty(), wanted;
      p.first = r.first;
      size_t from = e.size();
      uint64_t t = r.start;
      e.push_back(t);
      for (uint32_t l : r.lengths) e.push_back(t += l);
      p.end = t;
      { std::lock_guard<std::mutex> lock2(irqMutex); wanted = irqs[r.pin].handler != nullptr; if (fresh) irqs[r.pin].last = !r.first; }
      if (wanted || counted[n]) for (size_t i = from; i < e.size(); i++) {
        uint64_t at = e[i];
        int pin = r.pin, level = i % 2 ? !r.first : r.first;
        bool count = counted[n];
        alarms.push_back({at, [=] { Punctual here(at); if (count) countPulse(pin, level); if (wanted) edge(pin, level); }});
      }
    }
  }
  interruptsAt(std::move(alarms));   // all at once, so that none of them runs before the other pins are planned
}
/** "25 0 10000;33 5000 10000": for every pin the delay, then the times LOW, HIGH, LOW ... All pins of a line start together, so their
 *  order is right on a slow computer, too. And they wait until the pulses before are over, with a pause of 12 ms. first: the level of the first time. */
static void pulsesLine(const char *s, uint8_t first) {
  std::vector<PulseRow> rows;
  int64_t start = static_cast<int64_t>(realMicros()) + 300;
  for (bool more = true; more; s++) {
    std::vector<uint32_t> n;
    for (char *end;; s = end) { unsigned long v = strtoul(s, &end, 10); if (end == s) break; n.push_back(static_cast<uint32_t>(v)); }
    if (n.size() > 2 && n[0] < kPins) {
      if (uint64_t end = pulses[n[0]].end) start = max(start, static_cast<int64_t>(end) + 12000 - static_cast<int64_t>(n[1]));
      rows.push_back({static_cast<int>(n[0]), n[1], {n.begin() + 2, n.end()}, first});
    }
    more = *s == ';';
  }
  for (PulseRow &r : rows) r.start += static_cast<uint64_t>(start);
  playPulses(rows);
}
bool sim::pulsesRead(int pin, int *level) {
  if (!pulses[pin].end) return false;
  std::lock_guard<std::mutex> lock(pulsesMutex);
  Pulses &p = pulses[pin];
  uint64_t t = sim::now();
  if (t >= p.end) { if (t > p.end + kPulsesStay) p.end = 0; if (p.edges.size() % 2) { *level = !p.first; return true; } return false; }
  size_t past = static_cast<size_t>(std::upper_bound(p.edges.begin(), p.edges.end(), t) - p.edges.begin());
  *level = past % 2 ? p.first : !p.first;
  return true;
}
bool sim::pulsesMeasure(int pin, int state, uint64_t timeout, unsigned long *width) {
  uint64_t start = realMicros(), from = 0, to = 0;
  {
    std::lock_guard<std::mutex> lock(pulsesMutex);
    Pulses &p = pulses[pin];
    if (!p.end || start >= p.end) return false;
    for (size_t i = 0; i + 1 < p.edges.size(); i++) if ((i % 2 ? !p.first : p.first) == state && p.edges[i] >= start) { from = p.edges[i]; to = p.edges[i + 1]; break; }
  }
  if (!from) return false;
  *width = 0;
  if (to - start > timeout) { waitUntil(start + timeout); return true; }
  waitUntil(to);
  *width = static_cast<unsigned long>(to - from);
  return true;
}

// ---------- touch pins ----------
// The page sends 70 at rest, and less when a finger touches the pin: 12. On the first ESP32, sketches see 27 times as much, as on the board that we
// measured. On the ESP32-S3 the numbers are much bigger, and they become higher with a finger. There 70 is 30000, and every step down is 1500 more.
// These two numbers are invented, but typical.
int8_t simTouchChannel(int pin) { if (pin >= 0) for (int8_t i = 0; i < 16; i++) if (board.touch[i] == pin) return i; return -1; }
static struct Touch { std::function<void()> f; uint32_t threshold = 0; bool touched = false; } touches[16];
static float touchShare = 0.015f;
static constexpr int kRest = 70, kStepDown = 27, kRestUp = 30000, kStepUp = 1500;
static uint32_t touchValue(uint8_t pin) {
  int v = pins[pin].touch, noise = static_cast<int>(realMicros() / 7000 % 13) - 6;
  if (v < 0) v = kRest;
  return static_cast<uint32_t>(max(0, board.touchUp ? kRestUp + (kRest - v) * kStepUp + noise * 5 : v * kStepDown + noise));
}
/** The value of the page below which a pin counts as touched. A threshold is a value on the first ESP32, and a difference on the ESP32-S3. */
uint32_t simTouchLimit(uint32_t threshold) {
  if (!board.touchUp) return threshold ? (threshold + kStepDown - 1) / kStepDown : static_cast<uint32_t>(kRest * (1 - touchShare));
  uint32_t steps = threshold ? threshold / kStepUp : 0;
  return steps < kRest ? kRest - steps : 0;
}
touch_value_t touchRead(uint8_t pin) {
  if (simTouchChannel(pin) < 0) { hint("GPIO %d is not a touch pin. Use %s.", pin, board.touchPins); return 0; }
  sync();
  delayMicroseconds(500);
  return touchValue(pin);
}
static void touchTick() {
  for (int i = 0; i < 16; i++) {
    Touch &t = touches[i];
    if (!t.f) continue;
    int v = pins[board.touch[i]].touch;
    bool touched = v >= 0 && static_cast<uint32_t>(v) < simTouchLimit(t.threshold);
    if (touched != t.touched) { t.touched = touched; interrupt(t.f); }
  }
}
static void attachTouch(uint8_t pin, std::function<void()> f, touch_value_t threshold) { int8_t c = simTouchChannel(pin); if (c < 0) { touchRead(pin); return; } touches[c].threshold = threshold; touches[c].f = std::move(f); }
void touchAttachInterrupt(uint8_t pin, voidFuncPtr f, touch_value_t threshold) { attachTouch(pin, f, threshold); }
void touchAttachInterruptArg(uint8_t pin, voidFuncPtrArg f, void *arg, touch_value_t threshold) { attachTouch(pin, [f, arg] { f(arg); }, threshold); }
void touchDetachInterrupt(uint8_t pin) { int8_t c = simTouchChannel(pin); if (c >= 0) touches[c].f = nullptr; }
bool touchInterruptGetLastStatus(uint8_t pin) { int8_t c = simTouchChannel(pin); return c >= 0 && touches[c].touched; }
void touchSetDefaultThreshold(float percentage) { touchShare = percentage / 100; }
void touchInterruptSetThresholdDirection(bool) {}
void touchSetCycles(uint16_t, uint16_t) {}

// ---------- RMT: pulses with exact lengths ----------
static struct Rmt { bool on = false; uint32_t hertz = 0; uint64_t busy = 0; } rmt[kPins];
static void endRmt(uint8_t pin) { rmt[pin].on = false; }   // pinMode() takes the pin away from the RMT unit
bool rmtInit(int pin, rmt_ch_dir_t direction, rmt_reserve_memsize_t, uint32_t hertz) {
  if (pin < 0 || badPin(static_cast<uint8_t>(pin), "rmtInit") || !hertz) return false;
  if (direction == RMT_RX_MODE) { hint("The simulator cannot receive with RMT. Use an interrupt or pulseIn()."); return false; }
  int used = 0;
  for (int i = 0; i < kPins; i++) if (i != pin && rmt[i].on) used++;
  if (used >= board.rmt) { hint("The %s can send with RMT on %d pins at the same time, not on more. Use rmtDeinit() for a pin that is not needed.", board.chip, board.rmt); return false; }
  setMode(static_cast<uint8_t>(pin), OUTPUT);
  rmt[pin].on = true; rmt[pin].hertz = hertz;
  return true;
}
peripheral_bus_type_t perimanGetPinBusType(uint8_t pin) {
  if (pin >= kPins) return ESP32_BUS_TYPE_INIT;
  return rmt[pin].on ? ESP32_BUS_TYPE_RMT_TX : pwm[pin].on ? ESP32_BUS_TYPE_LEDC : pins[pin].mode && !(strict() && taken[pin]) ? ESP32_BUS_TYPE_GPIO : ESP32_BUS_TYPE_INIT;
}
bool rmtDeinit(int pin) { if (pin < 0 || pin >= kPins) return false; rmt[pin].on = false; return true; }
bool rmtSetEOT(int, uint8_t) { return true; }
bool rmtSetRxMinThreshold(int, uint8_t) { return false; }   // no receiving here, see rmtInit
bool rmtSetRxMaxThreshold(int, uint16_t) { return false; }
bool rmtSetCarrier(int, bool, bool, uint32_t, float) { return true; }
static uint64_t sendPulses(int pin, const rmt_data_t *data, size_t count) {
  double tick = 1e6 / rmt[pin].hertz, total = 0;
  std::string bytes;
  uint8_t byte = 0;
  bool colors = count >= 8;
  for (size_t i = 0; i < count; i++) {
    double high = data[i].duration0 * tick, low = data[i].duration1 * tick;
    total += high + low;
    if (!data[i].level0 || data[i].level1 || high > 5 || (low > 5 && i + 1 < count)) colors = false;
    byte = static_cast<uint8_t>(byte << 1 | (high > 0.58));
    if (i % 8 == 7) bytes += static_cast<char>(byte);
  }
  if (colors) { queue("Z " + std::to_string(pin) + " " + hex(bytes)); outputsChanged(); switched = true; return static_cast<uint64_t>(total); }
  double t = static_cast<double>(realMicros());   // other pulses, for example of a remote control: as single changes
  uint8_t level = pins[pin].output;
  for (size_t i = 0; i < count; i++) for (int half = 0; half < 2; half++) {
    uint32_t length = half ? data[i].duration1 : data[i].duration0;
    uint8_t next = half ? data[i].level1 : data[i].level0;
    if (!length) continue;
    if (next != level) queue("w " + std::to_string(pin) + (next ? " 1 " : " 0 ") + std::to_string(static_cast<uint64_t>(t)));
    level = next;
    t += length * tick;
  }
  if (level) queue("w " + std::to_string(pin) + " 0 " + std::to_string(static_cast<uint64_t>(t)));
  return static_cast<uint64_t>(total);
}
bool rmtWriteAsync(int pin, rmt_data_t *data, size_t count) {
  if (pin < 0 || pin >= kPins || !rmt[pin].on) { hint("rmtWrite needs rmtInit first."); return false; }
  waitUntil(rmt[pin].busy);
  uint64_t start = realMicros();
  rmt[pin].busy = start + sendPulses(pin, data, count);
  return true;
}
bool rmtTransmitCompleted(int pin) { return pin >= 0 && pin < kPins && realMicros() >= rmt[pin].busy; }
bool rmtWrite(int pin, rmt_data_t *data, size_t count, uint32_t) { if (!rmtWriteAsync(pin, data, count)) return false; waitUntil(rmt[pin].busy); return true; }
void simStrip(int pin, const uint8_t *data, size_t size) {
  if (badPin(static_cast<uint8_t>(pin), "The LED strip")) return;
  if (pins[pin].mode != OUTPUT) setMode(static_cast<uint8_t>(pin), OUTPUT);
  queue("Z " + std::to_string(pin) + " " + hex(data, size));
  outputsChanged(); switched = true;
}
void rgbLedWriteOrdered(uint8_t pin, rgb_led_color_order_t order, uint8_t red, uint8_t green, uint8_t blue) {
  static const char *orders[] = {"RGB", "BGR", "BRG", "RBG", "GBR", "GRB"};
  uint8_t data[3];
  for (int i = 0; i < 3; i++) { char c = orders[order <= LED_COLOR_ORDER_GRB ? order : LED_COLOR_ORDER_GRB][i]; data[i] = c == 'R' ? red : c == 'G' ? green : blue; }
  simStrip(isRgb(pin) ? board.rgb : pin, data, 3);
}
void rgbLedWrite(uint8_t pin, uint8_t red, uint8_t green, uint8_t blue) { rgbLedWriteOrdered(pin, LED_COLOR_ORDER_GRB, red, green, blue); }

// ---------- the pins as registers, and the functions of the ESP-IDF ----------
volatile SimGpioRegisters GPIO;
volatile SimGpioRegistersVal simGpioVal;
static uint32_t bits(int group, bool (*on)(uint8_t)) { uint32_t v = 0; for (int i = 0; i < 32 && group * 32 + i < kPins; i++) if (on(static_cast<uint8_t>(group * 32 + i))) v |= 1u << i; return v; }
uint32_t sim::readRegister(int which) {
  auto out = [](uint8_t p) { return pins[p].output != 0; };
  auto enabled = [](uint8_t p) { return isOutput(p); };
  auto in = [](uint8_t p) { return (pins[p].mode || among(board.open, p)) && levelAt(p) == kHigh; };
  switch (which) { case 0: return bits(0, out); case 3: return bits(1, out); case 6: return bits(0, enabled); case 9: return bits(1, enabled); case 12: return bits(0, in); case 13: return bits(1, in); default: return 0; }
}
void sim::writeRegister(int which, uint32_t value) {
  int group = which == 3 || which == 4 || which == 5 || which >= 9;
  for (int i = 0; i < 32 && group * 32 + i < kPins; i++) {
    uint8_t pin = static_cast<uint8_t>(group * 32 + i);
    bool one = value >> i & 1;
    switch (which) {
      case 0: case 3: if (pins[pin].output != one) setLevel(pin, one); break;
      case 1: case 4: if (one) setLevel(pin, 1); break;
      case 2: case 5: if (one) setLevel(pin, 0); break;
      case 6: case 9: if (isOutput(pin) != one) setMode(pin, one ? pins[pin].mode | OUTPUT : (pins[pin].mode & ~2) | INPUT); break;
      case 7: case 10: if (one && !isOutput(pin)) setMode(pin, pins[pin].mode | OUTPUT); break;
      case 8: case 11: if (one && isOutput(pin)) setMode(pin, (pins[pin].mode & ~2) | INPUT); break;
      default: break;
    }
  }
}

static bool there(int pin) { return among(board.gpio, pin); }
static esp_err_t changeMode(gpio_num_t pin, int remove, int add) {
  if (!there(pin)) return ESP_ERR_INVALID_ARG;
  if ((pwm[pin].on || rmt[pin].on) && !((remove | add) & ~(INPUT | PULLUP | PULLDOWN))) return ESP_OK;   // only the input or a resistor: the PWM goes on
  setMode(static_cast<uint8_t>(pin), static_cast<uint8_t>((pins[pin].mode & ~remove) | add));
  return ESP_OK;
}
static int edgeOf(gpio_int_type_t type) { static const int modes[] = {0, RISING, FALLING, CHANGE, ONLOW, ONHIGH}; return type < GPIO_INTR_MAX ? modes[type] : 0; }
static gpio_int_type_t types[kPins];
static struct Isr { gpio_isr_t f = nullptr; void *arg = nullptr; } isrs[kPins];
static void updateIsr(int pin) {
  if (isrs[pin].f && edgeOf(types[pin])) { Isr i = isrs[pin]; attachInterrupt(static_cast<uint8_t>(pin), [i] { i.f(i.arg); }, edgeOf(types[pin])); }
  else detachInterrupt(static_cast<uint8_t>(pin));
}
esp_err_t gpio_reset_pin(gpio_num_t pin) { if (!there(pin)) return ESP_ERR_INVALID_ARG; setMode(static_cast<uint8_t>(pin), INPUT_PULLUP); return ESP_OK; }
esp_err_t gpio_set_direction(gpio_num_t pin, gpio_mode_t mode) {
  if (!there(pin) || (among(board.readOnly, pin) && mode & 2)) return ESP_ERR_INVALID_ARG;
  return changeMode(pin, 0x13, (mode & 2 ? OUTPUT : mode & 1 ? INPUT : 0) | (mode & 4 ? OPEN_DRAIN : 0));
}
esp_err_t gpio_config(const gpio_config_t *c) {
  if (!c) return ESP_ERR_INVALID_ARG;
  for (int pin = 0; pin < kPins; pin++) {
    if (!(c->pin_bit_mask >> pin & 1)) continue;
    auto n = static_cast<gpio_num_t>(pin);
    esp_err_t e = gpio_set_direction(n, c->mode);
    if (e != ESP_OK) return e;
    changeMode(n, PULLUP | PULLDOWN, (c->pull_up_en ? PULLUP : 0) | (c->pull_down_en ? PULLDOWN : 0));
    types[pin] = c->intr_type;
    updateIsr(pin);
  }
  return ESP_OK;
}
esp_err_t gpio_set_level(gpio_num_t pin, uint32_t level) { if (!there(pin)) return ESP_ERR_INVALID_ARG; checkpoint(); setLevel(static_cast<uint8_t>(pin), level != 0); return ESP_OK; }
int gpio_get_level(gpio_num_t pin) { return there(pin) && pins[pin].mode & 1 ? levelAt(static_cast<uint8_t>(pin)) == kHigh : 0; }
esp_err_t gpio_set_pull_mode(gpio_num_t pin, gpio_pull_mode_t p) { return changeMode(pin, PULLUP | PULLDOWN, p == GPIO_PULLUP_ONLY ? PULLUP : p == GPIO_PULLDOWN_ONLY ? PULLDOWN : p == GPIO_PULLUP_PULLDOWN ? PULLUP | PULLDOWN : 0); }
esp_err_t gpio_input_enable(gpio_num_t pin) { return changeMode(pin, 0, INPUT); }
esp_err_t gpio_input_disable(gpio_num_t pin) { return there(pin) ? ESP_OK : ESP_ERR_INVALID_ARG; }
esp_err_t gpio_pullup_en(gpio_num_t pin) { return changeMode(pin, 0, PULLUP); }
esp_err_t gpio_pullup_dis(gpio_num_t pin) { return changeMode(pin, PULLUP, 0); }
esp_err_t gpio_pulldown_en(gpio_num_t pin) { return changeMode(pin, 0, PULLDOWN); }
esp_err_t gpio_pulldown_dis(gpio_num_t pin) { return changeMode(pin, PULLDOWN, 0); }
esp_err_t gpio_set_intr_type(gpio_num_t pin, gpio_int_type_t type) { if (!there(pin)) return ESP_ERR_INVALID_ARG; types[pin] = type; updateIsr(pin); return ESP_OK; }
static esp_err_t pause(gpio_num_t pin, bool off) { if (!there(pin)) return ESP_ERR_INVALID_ARG; std::lock_guard<std::mutex> lock(irqMutex); irqs[pin].off = off; return ESP_OK; }
void enableInterrupt(uint8_t pin) { pause(static_cast<gpio_num_t>(pin), false); }
void disableInterrupt(uint8_t pin) { pause(static_cast<gpio_num_t>(pin), true); }
esp_err_t gpio_intr_enable(gpio_num_t pin) { return pause(pin, false); }
esp_err_t gpio_intr_disable(gpio_num_t pin) { return pause(pin, true); }
esp_err_t gpio_install_isr_service(int) { static bool done = false; esp_err_t e = done ? ESP_ERR_INVALID_STATE : ESP_OK; done = true; return e; }
esp_err_t gpio_isr_handler_add(gpio_num_t pin, gpio_isr_t f, void *arg) { if (!there(pin)) return ESP_ERR_INVALID_ARG; isrs[pin] = {f, arg}; updateIsr(pin); return ESP_OK; }
esp_err_t gpio_isr_handler_remove(gpio_num_t pin) { return gpio_isr_handler_add(pin, nullptr, nullptr); }
static esp_err_t noHold() { hint("Holding the level of a pin during deep sleep is not simulated. Outputs switch off when the board sleeps."); return ESP_OK; }
esp_err_t gpio_hold_en(gpio_num_t) { return noHold(); }
esp_err_t gpio_hold_dis(gpio_num_t) { return ESP_OK; }
void gpio_deep_sleep_hold_en() { noHold(); }
void gpio_deep_sleep_hold_dis() {}
extern "C" void esp_rom_gpio_pad_select_gpio(uint32_t) {}   // here, every pin is always a normal pin
bool rtc_gpio_is_valid_gpio(gpio_num_t p) { return among(board.ext1, p) && there(p); }
esp_err_t rtc_gpio_init(gpio_num_t) { return ESP_OK; }
esp_err_t rtc_gpio_deinit(gpio_num_t) { return ESP_OK; }
esp_err_t rtc_gpio_pullup_en(gpio_num_t p) { return gpio_pullup_en(p); }
esp_err_t rtc_gpio_pullup_dis(gpio_num_t p) { return gpio_pullup_dis(p); }
esp_err_t rtc_gpio_pulldown_en(gpio_num_t p) { return gpio_pulldown_en(p); }
esp_err_t rtc_gpio_pulldown_dis(gpio_num_t p) { return gpio_pulldown_dis(p); }
esp_err_t rtc_gpio_hold_en(gpio_num_t) { return noHold(); }
esp_err_t rtc_gpio_hold_dis(gpio_num_t) { return ESP_OK; }

// ---------- numbers ----------
// The same numbers as on the board: the C library of the ESP32 makes them with this formula (compared in test/board).
static std::atomic<uint64_t> generator{1};
static bool seeded = false;
static int32_t nextNumber() { uint64_t now = generator, next; do next = now * 6364136223846793005ULL + 1; while (!generator.compare_exchange_weak(now, next)); return static_cast<int32_t>(next >> 32 & 0x7fffffff); }
#ifndef _WIN32
extern "C" int rand() { return nextNumber(); }
extern "C" void srand(unsigned seed) { generator = seed; }
#endif
uint32_t esp_random() { return port::random(); }
void esp_fill_random(void *out, size_t size) { for (size_t i = 0; i < size; i++) static_cast<uint8_t *>(out)[i] = static_cast<uint8_t>(port::random()); }
void randomSeed(unsigned long seed) { if (seed) { generator = static_cast<uint32_t>(seed); seeded = true; } }
long random(long limit) { return limit ? static_cast<long>((seeded ? static_cast<uint32_t>(nextNumber()) : esp_random()) % static_cast<uint32_t>(limit < 0 ? -limit : limit)) : 0; }
long random(long from, long limit) { return from >= limit ? from : from + random(limit - from); }
long map(long v, long a, long b, long c, long d) {
  if (a == b) { hint("map() with the same lower and upper limit cannot work."); return -1; }
  return static_cast<int32_t>((v - a) * (d - c) / (b - a) + c);
}

// ---------- restart and watchdog ----------
esp_reset_reason_t esp_reset_reason() { const char *r = getenv("SIM_RESET_REASON"); return static_cast<esp_reset_reason_t>(r ? atoi(r) : ESP_RST_POWERON); }
void esp_restart() { reboot("software"); }

static std::mutex watchdogMutex;
static std::map<TaskHandle_t, uint64_t> watched;   // when each task called esp_task_wdt_reset()
static std::atomic<bool> watchdogOn{true}, watchdogPanic{true}, watchLoop{false};
static std::atomic<uint32_t> watchdogMs{5000};
esp_err_t esp_task_wdt_init(const esp_task_wdt_config_t *) { return ESP_ERR_INVALID_STATE; }  // the core has already started it
esp_err_t esp_task_wdt_reconfigure(const esp_task_wdt_config_t *c) {
  if (!c || !c->timeout_ms) return ESP_ERR_INVALID_ARG;
  std::lock_guard<std::mutex> lock(watchdogMutex);
  watchdogMs = c->timeout_ms; watchdogPanic = c->trigger_panic; watchdogOn = true;
  for (auto &t : watched) t.second = realMicros();
  return ESP_OK;
}
esp_err_t esp_task_wdt_deinit() { std::lock_guard<std::mutex> lock(watchdogMutex); if (!watched.empty()) return ESP_ERR_INVALID_STATE; watchdogOn = false; return ESP_OK; }
esp_err_t esp_task_wdt_add(TaskHandle_t task) { TaskHandle_t t = task ? task : xTaskGetCurrentTaskHandle(); std::lock_guard<std::mutex> lock(watchdogMutex); return watched.emplace(t, realMicros()).second ? ESP_OK : ESP_ERR_INVALID_ARG; }
esp_err_t esp_task_wdt_delete(TaskHandle_t task) { TaskHandle_t t = task ? task : xTaskGetCurrentTaskHandle(); std::lock_guard<std::mutex> lock(watchdogMutex); return watched.erase(t) ? ESP_OK : ESP_ERR_INVALID_ARG; }
esp_err_t esp_task_wdt_reset() { TaskHandle_t t = xTaskGetCurrentTaskHandle(); std::lock_guard<std::mutex> lock(watchdogMutex); auto i = watched.find(t); if (i == watched.end()) return ESP_ERR_NOT_FOUND; i->second = realMicros(); return ESP_OK; }
esp_err_t esp_task_wdt_status(TaskHandle_t task) { TaskHandle_t t = task ? task : xTaskGetCurrentTaskHandle(); std::lock_guard<std::mutex> lock(watchdogMutex); return watched.count(t) ? ESP_OK : ESP_ERR_NOT_FOUND; }
void enableLoopWDT() { if (esp_task_wdt_add(getArduinoLoopTaskHandle()) == ESP_OK) watchLoop = true; }
void disableLoopWDT() { watchLoop = false; esp_task_wdt_delete(getArduinoLoopTaskHandle()); }
void feedLoopWDT() { esp_task_wdt_reset(); }
bool enableCore0WDT() { return true; }   // these watch whether a task leaves a moment for the others. Here the computer takes care of that
bool disableCore0WDT() { return true; }
bool enableCore1WDT() { return true; }
bool disableCore1WDT() { return true; }
static void bite(const char *text, const char *reason) {
  port::serialWrite(text, strlen(text));
  simSaveRtcMemory(false);
  sendLast(reason);
  port::waitFor(channel, 300);
  port::quit(75);
}
static void watchdogTick() {
  if (interruptsStuck()) bite("\r\nInterrupt watchdog: no interrupt was possible for a long time, because of noInterrupts() or portENTER_CRITICAL().\r\n", "interrupts");
  if (!watchdogOn) return;
  std::string late;
  {
    std::lock_guard<std::mutex> lock(watchdogMutex);
    for (auto &t : watched) if (realMicros() - t.second >= watchdogMs * 1000ULL) { if (t.first == getArduinoLoopTaskHandle()) late = "the sketch"; else late.assign("the task \"").append(pcTaskGetName(t.first)).append("\""); t.second = realMicros(); }
  }
  if (late.empty()) return;
  char text[160];
  snprintf(text, sizeof text, "\r\nWatchdog: %s did not call esp_task_wdt_reset() for %u ms.\r\n", late.c_str(), static_cast<unsigned>(watchdogMs.load()));
  if (watchdogPanic) bite(text, "watchdog");
  port::serialWrite(text, strlen(text));
}

void simLoadRtcMemory();
void simStartMemory();
int main() {
  port::begin();
  port::onCrash([] { simSaveRtcMemory(false); });   // RTC_NOINIT_ATTR also survives a crash
  bootTime = port::micros();
  channel = openServer("channel");
  if (channel < 0) return 1;
  startTasks();
  std::thread(channelLoop).detach();
  send("R");
  while (!started) port::sleep(200);
  { std::lock_guard<std::mutex> lock(fastMutex); for (Fast &f : fast) { uint8_t level = f.level; f = Fast{}; f.level = level; } }   // the time begins now
  bootTime = port::micros();
  simLoadRtcMemory();
  simStartMemory();
  for (uint8_t pin = 0; pin < kPins; pin++) {
    if (among(board.high, pin)) { analogWrite(pin, 255); pins[pin].mode = 0; taken[pin] = false; }   // PWM has them, and a sketch must call pinMode() as for any other pin
    if (among(board.outputs, pin)) { pinMode(pin, OUTPUT); digitalWrite(pin, HIGH); }
  }
  try {
    setup();
    for (;;) {
      uint64_t begin = sim::realMicros();
      switched = false;
      loop();
      checkpoint();
      if (watchLoop) feedLoopWDT();
      // A loop() without delay() would keep one processor core of the computer busy, only to do nothing.
      // But if it switched a pin, a pause would change the light of the LED.
      if (!switched && sim::realMicros() - begin < 100) { flushQueue(); port::sleep(100); }
    }
  } catch (const TaskEnd &) { parkLoopTask(); }   // vTaskDelete(NULL) in setup() or loop(): the other tasks go on
}
