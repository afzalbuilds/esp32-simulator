// Pins, time, watchdog and the channel to the server.
#include <cstdarg>
#include <mutex>
#include <random>
#include <set>
#include <thread>

#include "../include/Arduino.h"
#include "../include/Ticker.h"
#include "../include/WiFi.h"
#include "../include/esp_task_wdt.h"
#include "port.h"
#include "sim.h"

using namespace sim;

EspClass ESP;
Pin sim::pins[kPins];

// ---------- channel to the server ----------
static int channel = -1;
static std::mutex sendMutex, routerMutex, irqMutex;
static Router routerNow;
static std::atomic<uint32_t> ackSeen{0};
static uint32_t ackNext = 0;
static std::atomic<bool> started{false};
static bool ended = false;   // sendMutex

void sim::send(const char *format, ...) {
  char line[600];
  va_list args;
  va_start(args, format);
  int n = vsnprintf(line, sizeof line - 1, format, args);
  va_end(args);
  if (n < 0) return;
  if (n > static_cast<int>(sizeof line) - 2) n = sizeof line - 2;
  line[n++] = '\n';
  std::lock_guard<std::mutex> lock(sendMutex);
  if (ended) return;
  for (int at = 0; at < n;) {
    int sent = port::send(channel, line + at, n - at);
    if (sent < 0) port::quit(0);  // the server is gone
    if (!sent) port::sleep(200);
    at += sent;
  }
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

static std::string unhex(const char *s) {
  std::string out;
  for (; s[0] && s[1] && isxdigit(s[0]); s += 2) out += static_cast<char>(strtol(std::string(s, 2).c_str(), nullptr, 16));
  return out;
}

static void received(const char *line) {
  int pin, value;
  float a, b;
  if (sscanf(line, "D %d %d", &pin, &value) == 2 && pin >= 0 && pin < kPins) { pins[pin].input = value; inputChanged(pin, value); }
  else if (sscanf(line, "A %d %d", &pin, &value) == 2 && pin >= 0 && pin < kPins) pins[pin].millivolts = value;
  else if (sscanf(line, "T %d %f %f", &pin, &a, &b) == 3 && pin >= 0 && pin < kPins) { dht[pin].celsius = a; dht[pin].humidity = b; dht[pin].present = true; }
  else if (sscanf(line, "U %d", &pin) == 1 && pin >= 0 && pin < kPins) dht[pin].present = false;
  else if (sscanf(line, "K %d", &value) == 1) ackSeen = value;
  else if (line[0] == 'G') started = true;
  else if (line[0] == 'N') {
    int on, internet, rssi;
    char ssid[200] = "", password[200] = "";
    if (sscanf(line, "N %d %d %d s%199s p%199s", &on, &internet, &rssi, ssid, password) >= 3) {
      std::lock_guard<std::mutex> lock(routerMutex);
      routerNow = {unhex(ssid), unhex(password), on != 0, internet != 0, rssi};
    }
  }
}

static void watchdogTick();
static void fastTick();
static void channelLoop() {
  std::string buffer;
  char chunk[4096];
  for (;;) {
    if (port::waitFor(channel, 10)) {
      int n = port::receive(channel, chunk, sizeof chunk);
      if (n < 0) port::quit(0);
      buffer.append(chunk, n);
      for (size_t end; (end = buffer.find('\n')) != std::string::npos; buffer.erase(0, end + 1)) received(buffer.substr(0, end).c_str());
    }
    if (started) { wifiTick(); watchdogTick(); fastTick(); }
  }
}

/** Nothing may follow. The server reads this line and closes. Only then the program may end, or Windows could throw the line away. */
static void sendLast(const char *reason) {
  send("X %s", reason);
  std::lock_guard<std::mutex> lock(sendMutex);
  ended = true;
  port::endSending(channel);
}
void sim::reboot(const char *reason) {
  Serial.flush();
  sendLast(reason);  // the other thread ends the program when the server has closed
  port::sleep(300000);
  port::quit(75);
}

// ---------- time ----------
static uint64_t bootTime = 0;
static std::atomic<uint64_t> ahead{0};

uint64_t sim::realMicros() { return port::micros() - bootTime; }
static uint64_t frameStart = 0, frameSteps = 0;
void sim::advanceMicros(uint32_t us) {
  if (!frameSteps) frameStart = realMicros();
  frameSteps += us;
  uint64_t real = realMicros() - frameStart;
  ahead = frameSteps > real ? frameSteps - real : 0;
}
void sim::settleMicros() { uint64_t a = ahead; ahead = 0; frameSteps = 0; if (a) port::sleep(a); }

uint32_t micros() { return static_cast<uint32_t>(realMicros() + ahead); }
uint32_t millis() { return static_cast<uint32_t>((realMicros() + ahead) / 1000); }
int64_t esp_timer_get_time() { return static_cast<int64_t>(realMicros()); }
void delay(uint32_t ms) {
  uint64_t end = realMicros() + ms * 1000ULL;
  for (uint64_t now; (now = realMicros()) < end;) port::sleep(min<uint64_t>(end - now, 500000));
}
void delayMicroseconds(uint32_t us) {
  uint64_t end = realMicros() + us;
  if (us > 2000) port::sleep(us - 1000);
  while (realMicros() < end) {}
}
void yield() { std::this_thread::yield(); }
void vTaskDelay(TickType_t ticks) { delay(ticks); }
TickType_t xTaskGetTickCount() { return millis(); }

int simSetTimeOfDay(const struct timeval *, const void *) { return 0; }
void configTime(long gmtOffset, int daylightOffset, const char *server1, const char *, const char *) {
  long west = -(gmtOffset + daylightOffset);
  char tz[40];
  snprintf(tz, sizeof tz, "SIM%s%ld:%02ld", west < 0 ? "-" : "", labs(west) / 3600, labs(west) / 60 % 60);
  configTzTime(tz, server1);
}
void configTzTime(const char *tz, const char *, const char *, const char *) { port::setTimeZone(tz); }
bool getLocalTime(struct tm *info, uint32_t) { time_t now = time(nullptr); localtime_r(&now, info); return true; }

// ---------- Ticker ----------
struct Ticker::State { std::atomic<bool> on{true}; };
void Ticker::start(uint64_t us, callback_function_t f, bool again) {
  detach();
  auto state = state_ = std::make_shared<State>();
  if (us < 50) us = 50;   // the smallest time on the board too
  std::thread([state, us, f = std::move(f), again] {
    for (uint64_t next = realMicros() + us;; next += us) {
      for (uint64_t now; state->on && (now = realMicros()) < next;) port::sleep(min<uint64_t>(next - now, 100000));
      if (!state->on) return;
      if (!again) state->on = false;
      f();
      if (!again) return;
    }
  }).detach();
}
void Ticker::detach() { if (state_) state_->on = false; state_.reset(); }
bool Ticker::active() const { return state_ && state_->on; }

// ---------- pins ----------
static bool badPin(uint8_t pin, const char *what) {
  if (pin >= kPins || pin == 20 || pin == 24 || (pin >= 28 && pin <= 31) || pin == 37 || pin == 38) {
    hint("%s: this board has no GPIO %d.", what, pin);
    return true;
  }
  if (pin >= 6 && pin <= 11) hint("GPIO %d belongs to the flash memory of the ESP32. Do not use it.", pin);
  return false;
}
static bool isOutput(uint8_t pin) { return (pins[pin].mode & OUTPUT) == OUTPUT; }
static struct Pwm { bool on = false; uint32_t frequency = 0, duty = 0; uint8_t bits = 8; } pwm[kPins];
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
  f.late = ++f.changes > kMostChanges;
  if (!f.late) send("W %d %d", pin, level);
  switched = true;
}
static void fastTick() {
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

static void waitForServer(uint32_t id) {
  for (uint64_t end = realMicros() + 100000; ackSeen < id && realMicros() < end;) port::sleep(20);
}

void pinMode(uint8_t pin, uint8_t mode) {
  if (badPin(pin, "pinMode")) return;
  if (pin >= 34 && (mode & OUTPUT) == OUTPUT) { hint("GPIO %d can only read. It cannot be an OUTPUT.", pin); return; }
  if (pin >= 34 && (mode & (PULLUP | PULLDOWN))) hint("GPIO %d has no internal pull-up or pull-down. Add a resistor.", pin);
  pwm[pin].on = false;
  bool same = pins[pin].mode == mode;
  pins[pin].mode = mode;
  dhtPinMode(pin, mode);
  if (same && !dht[pin].present) return;
  endFast(pin);
  uint32_t id = ++ackNext;
  send("M %d %d %u", pin, mode, id);
  if (!dht[pin].present) waitForServer(id);  // a digitalRead in the next line must already see the new level
}

void digitalWrite(uint8_t pin, uint8_t value) {
  if (badPin(pin, "digitalWrite")) return;
  value = value ? HIGH : LOW;
  bool changed = pins[pin].output != value || pwm[pin].on;
  pins[pin].output = value;
  pwm[pin].on = false;
  dhtWrite(pin, value);
  if (!isOutput(pin)) { hint("digitalWrite on GPIO %d has no effect. Call pinMode(%d, OUTPUT) first.", pin, pin); return; }
  if (changed) levelChanged(pin, value);
}

int digitalRead(uint8_t pin) {
  if (badPin(pin, "digitalRead")) return LOW;
  int level;
  if (dhtRead(pin, &level)) return level;
  if (isOutput(pin)) return pins[pin].output;
  level = pins[pin].input;
  if (level != kFloating) return level;
  if (dht[pin].present) return HIGH;
  hint("GPIO %d is not connected to HIGH or LOW. Its value jumps. Use INPUT_PULLUP or check the wires.", pin);
  return (realMicros() / 13000 * 2654435761u >> 16) & 1;  // changes about 40 times a second, like mains hum
}

void analogReadResolution(uint8_t bits) { adcBits = constrain(bits, 1, 16); }
void analogSetAttenuation(adc_attenuation_t) {}
void analogSetPinAttenuation(uint8_t, adc_attenuation_t) {}
uint32_t analogReadMilliVolts(uint8_t pin) {
  bool adc1 = pin >= 32 && pin <= 39, adc2 = pin == 0 || pin == 2 || pin == 4 || (pin >= 12 && pin <= 15) || (pin >= 25 && pin <= 27);
  if (badPin(pin, "analogRead")) return 0;
  if (!adc1 && !adc2) { hint("GPIO %d cannot read analog values. Use GPIO 32 to 39.", pin); return 0; }
  if (adc2 && WiFi.getMode() != WIFI_OFF) { hint("GPIO %d cannot read analog values while Wi-Fi is on. Use GPIO 32 to 39.", pin); return 0; }
  int mv = pins[pin].millivolts;
  if (mv < 0) { hint("GPIO %d is not connected. Its analog value has no meaning.", pin); return (realMicros() / 9000 * 2654435761u >> 16) % 900; }
  return min(mv, 3300);
}
uint16_t analogRead(uint8_t pin) { return static_cast<uint16_t>(lround(analogReadMilliVolts(pin) / 3300.0 * ((1 << adcBits) - 1))); }

static void sendPwm(uint8_t pin) {
  Pwm &p = pwm[pin];
  endFast(pin);
  p.on = true;
  pins[pin].mode = OUTPUT;
  double duty = p.duty >= (1u << p.bits) - 1 ? 1.0 : p.duty / static_cast<double>(1u << p.bits);
  send("P %d %.5f %u", pin, p.frequency ? duty : 0.0, p.frequency);
}
bool ledcAttach(uint8_t pin, uint32_t frequency, uint8_t bits) {
  if (badPin(pin, "ledcAttach") || !bits || bits > 20) return false;
  if (pin >= 34) { hint("GPIO %d can only read. It cannot make PWM.", pin); return false; }
  pwm[pin] = {true, frequency, 0, bits};
  sendPwm(pin);
  return true;
}
bool ledcAttachChannel(uint8_t pin, uint32_t f, uint8_t bits, uint8_t) { return ledcAttach(pin, f, bits); }
bool ledcWrite(uint8_t pin, uint32_t duty) {
  if (pin >= kPins || !pwm[pin].on) { hint("ledcWrite on GPIO %d needs ledcAttach first.", pin); return false; }
  if (pwm[pin].duty != duty) { pwm[pin].duty = duty; sendPwm(pin); }
  return true;
}
uint32_t ledcRead(uint8_t pin) { return pin < kPins ? pwm[pin].duty : 0; }
uint32_t ledcWriteTone(uint8_t pin, uint32_t frequency) {
  if (pin >= kPins || !pwm[pin].on) return 0;
  pwm[pin].frequency = frequency;
  pwm[pin].duty = frequency ? (1u << pwm[pin].bits) / 2 : 0;
  sendPwm(pin);
  return frequency;
}
bool ledcDetach(uint8_t pin) { if (pin >= kPins) return false; pwm[pin].on = false; send("W %d 0", pin); return true; }
static uint32_t analogHz[kPins];
static uint8_t analogBits[kPins];
void analogWriteResolution(uint8_t pin, uint8_t bits) { if (pin < kPins) { analogBits[pin] = bits; pwm[pin].on = false; } }
void analogWriteFrequency(uint8_t pin, uint32_t frequency) { if (pin < kPins) { analogHz[pin] = frequency; pwm[pin].on = false; } }
void analogWrite(uint8_t pin, int value) {
  if (pin >= kPins) return;
  if (!pwm[pin].on && !ledcAttach(pin, analogHz[pin] ? analogHz[pin] : 1000, analogBits[pin] ? analogBits[pin] : 8)) return;
  ledcWrite(pin, value);
}

static std::atomic<uint32_t> toneId[kPins];
void tone(uint8_t pin, unsigned int frequency, unsigned long duration) {
  if (badPin(pin, "tone") || pin >= 34) return;
  uint32_t id = ++toneId[pin];
  pwm[pin] = {true, frequency, 512, 10};
  sendPwm(pin);
  if (duration) std::thread([pin, id, duration] { port::sleep(duration * 1000); if (toneId[pin] == id) noTone(pin); }).detach();
}
void noTone(uint8_t pin) { if (pin < kPins && pwm[pin].on) { ++toneId[pin]; pwm[pin].on = false; pins[pin].output = 0; send("W %d 0", pin); } }

unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout) {
  uint32_t start = micros();
  while (digitalRead(pin) == state) if (micros() - start > timeout) return 0;
  while (digitalRead(pin) != state) if (micros() - start > timeout) return 0;
  uint32_t rise = micros();
  while (digitalRead(pin) == state) if (micros() - start > timeout) return 0;
  return micros() - rise;
}

void shiftOut(uint8_t dataPin, uint8_t clockPin, uint8_t order, uint8_t value) {
  for (int i = 0; i < 8; i++) {
    digitalWrite(dataPin, bitRead(value, order == LSBFIRST ? i : 7 - i));
    digitalWrite(clockPin, HIGH);
    digitalWrite(clockPin, LOW);
  }
}
uint8_t shiftIn(uint8_t dataPin, uint8_t clockPin, uint8_t order) {
  uint8_t value = 0;
  for (int i = 0; i < 8; i++) {
    digitalWrite(clockPin, HIGH);
    value |= digitalRead(dataPin) << (order == LSBFIRST ? i : 7 - i);
    digitalWrite(clockPin, LOW);
  }
  return value;
}

static struct Irq { std::function<void(void)> handler; int mode = 0; int last = kFloating; } irqs[kPins];
void attachInterrupt(uint8_t pin, std::function<void(void)> handler, int mode) {
  if (badPin(pin, "attachInterrupt")) return;
  std::lock_guard<std::mutex> lock(irqMutex);
  irqs[pin] = {std::move(handler), mode, pins[pin].input};
}
void detachInterrupt(uint8_t pin) { if (pin < kPins) { std::lock_guard<std::mutex> lock(irqMutex); irqs[pin].handler = nullptr; } }
void sim::inputChanged(int pin, int level) {
  std::function<void(void)> run;
  {
    std::lock_guard<std::mutex> lock(irqMutex);
    Irq &i = irqs[pin];
    if (i.handler && level != i.last && level != kFloating && (i.mode == CHANGE || (i.mode == RISING) == (level == kHigh))) run = i.handler;
    i.last = level;
  }
  if (run) run();
}

// ---------- numbers ----------
static std::mt19937 generator;
static bool seeded = false;
uint32_t esp_random() { return port::random(); }
void esp_fill_random(void *out, unsigned long size) { for (unsigned long i = 0; i < size; i++) static_cast<uint8_t *>(out)[i] = static_cast<uint8_t>(port::random()); }
void randomSeed(unsigned long seed) { if (seed) { generator.seed(static_cast<uint32_t>(seed)); seeded = true; } }
long random(long limit) { return limit > 0 ? static_cast<long>((seeded ? generator() : esp_random()) % static_cast<uint32_t>(limit)) : 0; }
long random(long from, long limit) { return from >= limit ? from : from + random(limit - from); }
long map(long v, long a, long b, long c, long d) {
  if (a == b) { hint("map() with the same lower and upper limit cannot work."); return -1; }
  return static_cast<int32_t>((v - a) * (d - c) / (b - a) + c);
}
uint64_t EspClass::getEfuseMac() { return 0x0100005e5a02ULL; }

// ---------- restart and watchdog ----------
esp_reset_reason_t esp_reset_reason() { const char *r = getenv("SIM_RESET_REASON"); return static_cast<esp_reset_reason_t>(r ? atoi(r) : ESP_RST_POWERON); }
void esp_restart() { reboot("software"); }
const char *esp_err_to_name(esp_err_t e) {
  switch (e) { case ESP_OK: return "ESP_OK"; case ESP_FAIL: return "ESP_FAIL"; case ESP_ERR_INVALID_STATE: return "ESP_ERR_INVALID_STATE";
    case ESP_ERR_INVALID_ARG: return "ESP_ERR_INVALID_ARG"; case ESP_ERR_NOT_FOUND: return "ESP_ERR_NOT_FOUND"; default: return "UNKNOWN ERROR"; }
}

static std::atomic<bool> watched{false}, watchdogOn{true}, watchdogPanic{true};
static std::atomic<uint32_t> watchdogMs{5000};
static std::atomic<uint64_t> fedAt{0};
esp_err_t esp_task_wdt_init(const esp_task_wdt_config_t *) { return ESP_ERR_INVALID_STATE; }  // the core has already started it
esp_err_t esp_task_wdt_reconfigure(const esp_task_wdt_config_t *c) {
  if (!c || !c->timeout_ms) return ESP_ERR_INVALID_ARG;
  watchdogMs = c->timeout_ms; watchdogPanic = c->trigger_panic; watchdogOn = true; fedAt = realMicros();
  return ESP_OK;
}
esp_err_t esp_task_wdt_deinit() { if (watched) return ESP_ERR_INVALID_STATE; watchdogOn = false; return ESP_OK; }
esp_err_t esp_task_wdt_add(TaskHandle_t) { if (watched) return ESP_ERR_INVALID_ARG; fedAt = realMicros(); watched = true; return ESP_OK; }
esp_err_t esp_task_wdt_delete(TaskHandle_t) { if (!watched) return ESP_ERR_INVALID_ARG; watched = false; return ESP_OK; }
esp_err_t esp_task_wdt_reset() { if (!watched) return ESP_ERR_NOT_FOUND; fedAt = realMicros(); return ESP_OK; }
esp_err_t esp_task_wdt_status(TaskHandle_t) { return watched ? ESP_OK : ESP_ERR_NOT_FOUND; }
static void watchdogTick() {
  if (!watched || !watchdogOn || realMicros() - fedAt < watchdogMs * 1000ULL) return;
  char text[120];
  port::serialWrite(text, snprintf(text, sizeof text, "\r\nWatchdog: the sketch did not call esp_task_wdt_reset() for %u ms.\r\n", static_cast<unsigned>(watchdogMs.load())));
  if (!watchdogPanic) { fedAt = realMicros(); return; }
  sendLast("watchdog");
  port::waitFor(channel, 300);
  port::quit(75);
}

int main() {
  port::begin();
  bootTime = port::micros();
  channel = openServer("channel");
  if (channel < 0) return 1;
  std::thread(channelLoop).detach();
  send("R");
  while (!started) port::sleep(200);
  bootTime = port::micros();
  setup();
  for (;;) {
    uint64_t begin = sim::realMicros();
    switched = false;
    loop();
    // A loop() without delay() would keep one processor core of the computer busy, only to do nothing.
    // But if it switched a pin, a pause would change the light of the LED.
    if (!switched && sim::realMicros() - begin < 100) port::sleep(100);
  }
}
