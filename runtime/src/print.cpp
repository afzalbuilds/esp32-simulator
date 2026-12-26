// Print, Stream, String numbers, IPAddress and Serial.
#include <charconv>

#include "../include/Arduino.h"
#include "port.h"
#include "sim.h"

std::string String::decimal(double value, unsigned int decimals) {
  if (std::isnan(value)) return "nan";
  if (std::isinf(value)) return value < 0 ? "-inf" : "inf";
  char out[400];
  snprintf(out, sizeof out, "%.*f", static_cast<int>(decimals > 20 ? 20 : decimals), value);
  return out;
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
char *dtostrf(double value, signed char width, unsigned char decimals, char *out) { sprintf(out, "%*.*f", width, decimals, value); return out; }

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
long Stream::parseInt() { return static_cast<long>(parseFloat()); }
float Stream::parseFloat() {
  std::string text;
  int c = timedPeek();
  while (c >= 0 && c != '-' && !isdigit(c)) { read(); c = timedPeek(); }
  while (c >= 0 && (isdigit(c) || c == '.' || (c == '-' && text.empty()))) { text += static_cast<char>(c); read(); c = timedPeek(); }
  return static_cast<float>(atof(text.c_str()));
}

bool IPAddress::fromString(const char *text) {
  unsigned a, b, c, d;
  char more;
  if (!text || sscanf(text, "%3u.%3u.%3u.%3u%c", &a, &b, &c, &d, &more) != 4 || a > 255 || b > 255 || c > 255 || d > 255) return false;
  *this = IPAddress(static_cast<uint8_t>(a), static_cast<uint8_t>(b), static_cast<uint8_t>(c), static_cast<uint8_t>(d));
  return true;
}
String IPAddress::toString() const { char out[16]; snprintf(out, sizeof out, "%u.%u.%u.%u", b_[0], b_[1], b_[2], b_[3]); return out; }

// Serial is stdin and stdout. Sending takes as long as on the board, so a sketch without delay() cannot flood the page.
HardwareSerial Serial;
static uint64_t sendingUntil = 0;
static int waiting = -1;

void HardwareSerial::begin(unsigned long baud, uint32_t, int8_t, int8_t) { baud_ = static_cast<uint32_t>(baud); sim::send("B %u", baud_); }
void HardwareSerial::updateBaudRate(unsigned long baud) { begin(baud); }
void HardwareSerial::end() { flush(); baud_ = 0; sim::send("B 0"); }
size_t HardwareSerial::write(const uint8_t *data, size_t size) {
  if (!baud_) { sim::hint("Serial prints nothing before Serial.begin()."); return 0; }
  port::serialWrite(reinterpret_cast<const char *>(data), size);
  uint64_t now = sim::realMicros(), byteTime = 10000000ULL / baud_ + 1;
  sendingUntil = (sendingUntil > now ? sendingUntil : now) + size * byteTime;
  uint64_t buffer = 128 * byteTime;
  if (sendingUntil > now + buffer) port::sleep(sendingUntil - now - buffer);
  return size;
}
void HardwareSerial::flush() { uint64_t now = sim::realMicros(); if (sendingUntil > now) port::sleep(sendingUntil - now); }
int HardwareSerial::available() { return baud_ ? port::serialWaiting() + (waiting >= 0) : 0; }
int HardwareSerial::peek() { if (waiting < 0) waiting = read(); return waiting; }
int HardwareSerial::read() {
  if (waiting >= 0) { int c = waiting; waiting = -1; return c; }
  return baud_ ? port::serialRead() : -1;
}
size_t HardwareSerial::read(uint8_t *out, size_t size) { size_t n = 0; for (int c; n < size && (c = read()) >= 0;) out[n++] = static_cast<uint8_t>(c); return n; }
