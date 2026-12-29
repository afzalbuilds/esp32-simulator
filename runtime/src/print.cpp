// Print, Stream, String numbers, IPAddress and Serial.
#include <charconv>
#include <deque>
#include <mutex>
#include <thread>

#include "../include/Arduino.h"
#include "../include/HWCDC.h"
#include "port.h"
#include "sim.h"
#include "tasks.h"

// Numbers with a point, exactly as a real board writes them (compared in test/board). It adds half a unit of the last digit and then cuts off one digit
// after the other. That is not the best way to round, and the small mistakes are visible: 0.125 gives 0.13, but 0.375 gives 0.37.
static double halfUp(double value, unsigned int decimals) { double half = 0.5; while (decimals--) half /= 10; return value + half; }
/** For print(): knows only numbers that fit into 32 bits. */
static std::string printed(double value, unsigned int decimals) {
  if (std::isnan(value)) return "nan";
  if (std::isinf(value)) return "inf";
  if (std::fabs(value) > 4294967040.0) return "ovf";
  std::string out = value < 0 ? "-" : "";
  value = halfUp(std::fabs(value), decimals);
  uint32_t whole = static_cast<uint32_t>(value);
  out += std::to_string(whole);
  if (!decimals) return out;
  out += '.';
  for (double rest = value - whole; decimals--;) { rest *= 10; uint32_t digit = static_cast<uint32_t>(rest); out += std::to_string(digit); rest -= digit; }
  return out;
}
/** For String() and dtostrf(): numbers of any size. */
static std::string converted(double value, int width, unsigned int decimals) {
  std::string out;
  if (std::isnan(value)) return "nan";
  if (std::isinf(value)) return "inf";
  if (value < 0) out = "-";
  value = halfUp(std::fabs(value), decimals);
  int places = 1;
  double ten = 1;
  for (; value >= 10 * ten; places++) ten *= 10;
  value /= ten;
  for (int left = places + static_cast<int>(decimals); left > 0; left--) {
    int digit = min(9, static_cast<int>(value));
    if (left == static_cast<int>(decimals)) out += '.';
    out += static_cast<char>('0' + digit);
    value = (value - digit) * 10;
  }
  return static_cast<int>(out.size()) < width ? std::string(static_cast<size_t>(width) - out.size(), ' ') + out : out;
}
std::string String::decimal(double value, unsigned int decimals) { return converted(value, static_cast<int>(decimals) + 2, decimals); }   // so String(2.5, 0) begins with a space, there too
size_t Print::print(double value, int decimals) { return print(printed(value, decimals < 0 ? 2 : static_cast<unsigned int>(decimals)).c_str()); }
size_t Print::whole(unsigned long long value, bool minus, int base) {
  char digits[70];
  if (base < 2 || base > 36) base = 10;
  *std::to_chars(digits, digits + 66, minus ? 0ULL - value : value, base).ptr = 0;
  for (char *c = digits; *c; c++) *c = static_cast<char>(toupper(*c));
  return (minus ? print('-') : 0) + print(digits);
}

static char *text(unsigned long long value, bool minus, char *out, int base) {
  *std::to_chars(minus ? out + 1 : out, out + 66, value, base).ptr = 0;
  if (minus) *out = '-';
  return out;
}
// As on the board: only base 10 knows a minus.
template <class Signed, class Unsigned> static char *signedText(Signed value, char *out, int base) {
  bool minus = value < 0 && base == 10;
  return text(minus ? static_cast<Unsigned>(0) - static_cast<Unsigned>(value) : static_cast<Unsigned>(value), minus, out, base);
}
#ifndef _WIN32
char *itoa(int value, char *out, int base) { return signedText<int, unsigned>(value, out, base); }
char *ltoa(long value, char *out, int base) { return signedText<long, unsigned long>(value, out, base); }
char *lltoa(long long value, char *out, int base) { return signedText<long long, unsigned long long>(value, out, base); }
char *ultoa(unsigned long value, char *out, int base) { return text(value, false, out, base); }
char *ulltoa(unsigned long long value, char *out, int base) { return text(value, false, out, base); }
#endif
char *utoa(unsigned int value, char *out, int base) { return text(value, false, out, base); }
char *dtostrf(double value, signed char width, unsigned char decimals, char *out) { return strcpy(out, converted(value, width, decimals).c_str()); }

size_t Print::vprintf(const char *format, va_list args) {
  va_list copy;
  va_copy(copy, args);
  int n = vsnprintf(nullptr, 0, format, copy);
  va_end(copy);
  if (n <= 0) return 0;
  std::string out(n + 1, 0);
  vsnprintf(&out[0], out.size(), format, args);
  return write(reinterpret_cast<const uint8_t *>(out.data()), n);
}
size_t Print::printf(const char *format, ...) { va_list a; va_start(a, format); size_t n = vprintf(format, a); va_end(a); return n; }
size_t Print::print(struct tm *time, const char *format) { char out[120]; size_t n = strftime(out, sizeof out, format ? format : "%c", time); return write(out, n); }

int Stream::timedRead() { uint32_t t = millis(); do { int c = read(); if (c >= 0) return c; delay(1); } while (millis() - t < timeout_); return -1; }
int Stream::timedPeek() { uint32_t t = millis(); do { int c = peek(); if (c >= 0) return c; delay(1); } while (millis() - t < timeout_); return -1; }
size_t Stream::readBytes(char *out, size_t size) { size_t n = 0; while (n < size) { int c = timedRead(); if (c < 0) break; out[n++] = static_cast<char>(c); } return n; }
size_t Stream::readBytesUntil(char end, char *out, size_t size) { size_t n = 0; while (n < size) { int c = timedRead(); if (c < 0 || c == end) break; out[n++] = static_cast<char>(c); } return n; }
String Stream::readString() { String s; for (int c; (c = timedRead()) >= 0;) s += static_cast<char>(c); return s; }
String Stream::readStringUntil(char end) { String s; for (int c; (c = timedRead()) >= 0 && c != end;) s += static_cast<char>(c); return s; }
bool Stream::find(const char *target) { return findUntil(target, ""); }
bool Stream::findUntil(const char *target, const char *end) {
  std::string seen;
  for (int c; (c = timedRead()) >= 0;) {
    seen += static_cast<char>(c);
    if (String(seen).endsWith(target)) return true;
    if (*end && String(seen).endsWith(end)) return false;
  }
  return false;
}
std::string Stream::number(LookaheadMode skip, char ignore, bool point) {
  std::string text;
  int c = timedPeek();
  auto starts = [&](int k) { return k == '-' || isdigit(k) || (point && k == '.'); };
  while (c >= 0 && !starts(c)) {
    if (skip == SKIP_NONE || (skip == SKIP_WHITESPACE && !isspace(c))) return "";
    read(); c = timedPeek();
  }
  while (c >= 0 && (isdigit(c) || c == ignore || (point && c == '.' && text.find('.') == std::string::npos) || (c == '-' && text.empty()))) { if (c != ignore) text += static_cast<char>(c); read(); c = timedPeek(); }
  return text;
}
long Stream::parseInt(LookaheadMode skip, char ignore) { return static_cast<int32_t>(atoll(number(skip, ignore, false).c_str())); }
float Stream::parseFloat(LookaheadMode skip, char ignore) { return static_cast<float>(atof(number(skip, ignore, true).c_str())); }

bool IPAddress::fromString(const char *text) {
  unsigned a, b, c, d;
  char more;
  if (!text || sscanf(text, "%3u.%3u.%3u.%3u%c", &a, &b, &c, &d, &more) != 4 || a > 255 || b > 255 || c > 255 || d > 255) return false;
  *this = IPAddress(static_cast<uint8_t>(a), static_cast<uint8_t>(b), static_cast<uint8_t>(c), static_cast<uint8_t>(d));
  return true;
}
String IPAddress::toString() const { char out[16]; snprintf(out, sizeof out, "%u.%u.%u.%u", b_[0], b_[1], b_[2], b_[3]); return out; }

// ---------- Serial ----------
// The Serial Monitor is stdin and stdout, all other ports are messages to the server. Sending takes as long as on the board,
// so a sketch without delay() cannot flood the page. Serial0 is the Serial Monitor only on boards without a USB port of their own.
struct HardwareSerial::State {
  std::recursive_mutex m;
  uint64_t sendingUntil = 0, arrives = 0;
  int waiting = -1;                                      // Serial Monitor: one letter for peek()
  std::deque<std::pair<uint64_t, uint8_t>> onTheWay;     // the other ports: bytes and the time when they arrive
  std::deque<uint8_t> buffer;
  size_t bufferSize = 256;
  int8_t rx, tx;
  std::function<void()> received;
  bool lost = false, calling = false;
  /** Bytes that arrive while the buffer is full are lost, as on the board. */
  void arrive() {
    for (uint64_t now = sim::realMicros(); !onTheWay.empty() && onTheWay.front().first <= now; onTheWay.pop_front()) if (buffer.size() < bufferSize) buffer.push_back(onTheWay.front().second); else lost = true;
  }
};
typedef std::lock_guard<std::recursive_mutex> Guard;
HardwareSerial::HardwareSerial(uint8_t number) : s_(new State), number_(number) { s_->rx = sim::board.rx[number % 3]; s_->tx = sim::board.tx[number % 3]; }
HardwareSerial::~HardwareSerial() = default;
HardwareSerial Serial0(0), Serial1(1), Serial2(2);
static HardwareSerial *listeners[3] = {&Serial0, &Serial1, &Serial2};   // a sketch can also make its own object for a port
bool HardwareSerial::monitor() const { return !number_ && !sim::board.usb; }

void HardwareSerial::begin(unsigned long baud, uint32_t, int8_t rx, int8_t tx, bool, unsigned long, uint8_t) {
  Guard lock(s_->m);
  baud_ = static_cast<uint32_t>(baud ? baud : 115200);
  rx = static_cast<int8_t>(sim::gpioOf(rx)); tx = static_cast<int8_t>(sim::gpioOf(tx));
  if (monitor()) { sim::send("B %u", baud_); sim::outputsChanged(); sim::sync(); return; }   // the text goes another way than this message and must not come first
  if (number_ >= sim::board.uarts) { sim::hint("The %s has only the serial ports 0%s.", sim::board.chip, sim::board.uarts > 2 ? ", 1 and 2" : " and 1"); baud_ = 0; return; }
  if (number_ == sim::board.slowUart && ((rx >= 0 && rx != s_->rx) || (tx >= 0 && tx != s_->tx))) { sim::hint("Serial%d of the %s works only at GPIO %d (RX) and GPIO %d (TX). Use Serial1 for other pins.", number_, sim::board.chip, s_->rx, s_->tx); baud_ = 0; return; }
  if (rx >= 0) s_->rx = rx;
  if (tx >= 0) s_->tx = tx;
  if (sim::among(sim::board.readOnly, s_->tx)) sim::hint("GPIO %d can only read. It cannot be the TX pin.", s_->tx);
  listeners[number_] = this;
  s_->buffer.clear(); s_->onTheWay.clear();
  sim::send("U %d %d %d %u", number_, s_->rx, s_->tx, baud_);
}
bool HardwareSerial::setPins(int8_t rx, int8_t tx, int8_t, int8_t) { if (rx >= 0) s_->rx = static_cast<int8_t>(sim::gpioOf(rx)); if (tx >= 0) s_->tx = static_cast<int8_t>(sim::gpioOf(tx)); if (baud_ && !monitor()) begin(baud_); return true; }
/** The chip divides its clock by a whole number (in sixteenths), so the real speed is a little different: 115942 for 115200 on the first ESP32, as on a real board. A USB socket has no speed. */
uint32_t HardwareSerial::baudRate() {
  if (!baud_ || (monitor() && sim::board.usb)) return baud_ ? 115200 : 0;
  uint64_t clock = sim::board.uartClock[baud_ > 250000] * 16ULL;
  return static_cast<uint32_t>(clock / max<uint64_t>(1, clock / baud_));
}
int HardwareSerial::availableForWrite() {
  if (!baud_) return 0;
  uint64_t now = sim::realMicros(), byteTime = 10000000ULL / baud_ + 1;
  return s_->sendingUntil <= now ? 128 : max(0, 128 - static_cast<int>((s_->sendingUntil - now + byteTime - 1) / byteTime));
}
void HardwareSerial::updateBaudRate(unsigned long baud) { begin(baud); }
void HardwareSerial::end(bool) { flush(); Guard lock(s_->m); baud_ = 0; if (!monitor()) sim::send("U %d -1 -1 0", number_); else sim::send("B 0"); }
size_t HardwareSerial::setRxBufferSize(size_t size) { s_->bufferSize = size > 128 ? size : 128; return s_->bufferSize; }
size_t HardwareSerial::write(const uint8_t *data, size_t size) {
  sim::checkpoint();
  if (!baud_) { if (!monitor()) sim::hint("Serial%d sends nothing before Serial%d.begin().", number_, number_); else sim::hint("Serial prints nothing before Serial.begin()."); return 0; }
  uint64_t wait = 0;
  {
    Guard lock(s_->m);
    if (!monitor()) for (size_t at = 0; at < size; at += 200) sim::queue("u " + std::to_string(number_) + " " + sim::hex(data + at, min<size_t>(200, size - at)) + " " + std::to_string(sim::realMicros()));
    else port::serialWrite(reinterpret_cast<const char *>(data), size);
    uint64_t now = sim::realMicros(), byteTime = 10000000ULL / baud_ + 1, buffer = 128 * byteTime;
    s_->sendingUntil = (s_->sendingUntil > now ? s_->sendingUntil : now) + size * byteTime;
    if (s_->sendingUntil > now + buffer) wait = s_->sendingUntil - now - buffer;
  }
  if (wait) { sim::flushQueue(); port::sleep(wait); }
  return size;
}
void HardwareSerial::flush() { if (!monitor()) sim::flushQueue(); uint64_t now = sim::realMicros(); if (s_->sendingUntil > now) port::sleep(s_->sendingUntil - now); }
int HardwareSerial::available() {
  sim::checkpoint();
  if (!baud_) return 0;
  Guard lock(s_->m);
  if (monitor()) return port::serialWaiting() + (s_->waiting >= 0);
  s_->arrive();
  if (s_->lost) sim::hint("Serial%d lost data: its buffer has room for %u bytes, and the sketch does not read it often enough. Avoid long delay() calls.", number_, static_cast<unsigned>(s_->bufferSize));
  return static_cast<int>(s_->buffer.size());
}
int HardwareSerial::peek() {
  Guard lock(s_->m);
  if (!monitor()) return available() ? s_->buffer.front() : -1;
  if (s_->waiting < 0) s_->waiting = read();
  return s_->waiting;
}
int HardwareSerial::read() {
  Guard lock(s_->m);
  if (!monitor()) { if (!available()) return -1; int c = s_->buffer.front(); s_->buffer.pop_front(); return c; }
  if (s_->waiting >= 0) { int c = s_->waiting; s_->waiting = -1; return c; }
  return baud_ ? port::serialRead() : -1;
}
size_t HardwareSerial::read(uint8_t *out, size_t size) { size_t n = 0; for (int c; n < size && (c = read()) >= 0;) out[n++] = static_cast<uint8_t>(c); return n; }
void HardwareSerial::onReceive(OnReceiveCb f, bool) { Guard lock(s_->m); s_->received = std::move(f); }
void HardwareSerial::simReceived(const std::string &data) {
  Guard lock(s_->m);
  if (!baud_) return;
  uint64_t now = sim::realMicros(), byteTime = 10000000ULL / baud_ + 1;
  if (s_->arrives < now) s_->arrives = now;
  for (char c : data) s_->onTheWay.emplace_back(s_->arrives += byteTime, static_cast<uint8_t>(c));
}
void HardwareSerial::simTick() {
  std::function<void()> f;
  { Guard lock(s_->m); if (!s_->received || s_->calling || !available()) return; f = s_->received; s_->calling = true; }
  std::thread([this, f] { f(); Guard lock(s_->m); s_->calling = false; }).detach();
}
void sim::uartReceived(int number, const std::string &data) { if (number >= (sim::board.usb ? 0 : 1) && number <= 2) listeners[number]->simReceived(data); }
void simSerialTick() { for (HardwareSerial *s : listeners) s->simTick(); }

// ---------- the USB port of the newer chips ----------
HWCDC HWCDCSerial;
static std::mutex usbMutex;
static uint64_t usbUntil = 0;
void HWCDC::begin(unsigned long) { on_ = true; sim::send("B usb"); sim::outputsChanged(); sim::sync(); }
void HWCDC::end() { flush(); on_ = false; sim::send("B 0"); }
size_t HWCDC::write(const uint8_t *data, size_t size) {
  sim::checkpoint();
  if (!on_) { sim::hint("Serial prints nothing before Serial.begin()."); return 0; }
  uint64_t wait = 0;
  {
    std::lock_guard<std::mutex> lock(usbMutex);
    port::serialWrite(reinterpret_cast<const char *>(data), size);
    uint64_t now = sim::realMicros();
    usbUntil = (usbUntil > now ? usbUntil : now) + size * 5;   // 200,000 letters in a second. An invented number, so that no sketch can flood the page
    if (usbUntil > now + 1280) wait = usbUntil - now - 1280;
  }
  if (wait) port::sleep(wait);
  return size;
}
void HWCDC::flush() { uint64_t now = sim::realMicros(); if (usbUntil > now) port::sleep(usbUntil - now); }
int HWCDC::available() { sim::checkpoint(); return on_ ? port::serialWaiting() + (waiting_ >= 0) : 0; }
int HWCDC::peek() { if (waiting_ < 0) waiting_ = read(); return waiting_; }
int HWCDC::read() { if (waiting_ >= 0) { int c = waiting_; waiting_ = -1; return c; } return on_ ? port::serialRead() : -1; }
size_t HWCDC::read(uint8_t *out, size_t size) { size_t n = 0; for (int c; n < size && (c = read()) >= 0;) out[n++] = static_cast<uint8_t>(c); return n; }
Print &sim::monitor() { return sim::board.usb ? static_cast<Print &>(HWCDCSerial) : Serial0; }
