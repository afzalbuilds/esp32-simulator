// SPI: the bytes go to the server together with the other pins, in the right order. Only when a part can answer,
// the sketch waits for the answer. The time is the time that real wires need.
#include "../include/SPI.h"
#include "sim.h"
#include "tasks.h"

using namespace sim;
SPIClass SPI(static_cast<uint8_t>(board.spiBus));
void simSpiBytes(const std::string &bus, const uint8_t *data, size_t size);
bool simSpiAnswers();
static std::recursive_mutex locks[4];   // one transaction at a time, also with several tasks
/** All objects with the same number share one bus of the chip. This is what the ESP32 package does with it, measured with its real firmware:
 *  begin() adds its pins. SCK and MOSI then come out of all of them, but the answers come only from the MISO pin of the last begin().
 *  end() takes only the last pins away, and stops the bus for all objects.
 *  A pin that still belongs to an older begin() can stop it, too: when begin() or pinMode() wants such a pin, the package gives the LAST pin of this kind back.
 *  Masks, because an object outside of setup() may call begin() very early. */
enum { kSck, kMiso, kMosi };
static struct Host { uint64_t pads[3] = {}; int8_t last[3] = {-1, -1, -1}, stopped = -1; bool on = false; char name[256] = ""; } hosts[4];   // stopped: the pin that did it, or -1 after end()
static uint64_t bitOf(int8_t pin) { return pin < 0 ? 0 : 1ULL << pin; }
static void nameOf(Host &host) {   // "18 19 23", or "18+25 39 23+32" with two objects
  auto list = [](uint64_t pads) { std::string s; for (int n = 0; pads >> n; n++) if (pads >> n & 1) s += (s.empty() ? "" : "+") + std::to_string(n); return s.empty() ? "-1" : s; };
  snprintf(host.name, sizeof host.name, "%s %d %s", list(host.pads[kSck]).c_str(), host.last[kMiso], list(host.pads[kMosi]).c_str());
}
static void giveBack(Host &host, int kind) { host.pads[kind] &= ~bitOf(host.last[kind]); host.last[kind] = -1; }
static void stop(Host &host, int8_t pin) { host.on = false; host.stopped = pin; for (int kind : {kSck, kMiso, kMosi}) giveBack(host, kind); }
/** Somebody wants a pin that still has its signal. */
static void wanted(Host &host, int kind, int8_t pin) {
  if (host.last[kind] >= 0) {
    giveBack(host, kind);
    if (host.on && (host.last[kSck] < 0 || (host.last[kMiso] < 0 && host.last[kMosi] < 0))) stop(host, pin);
  }
  host.pads[kind] &= ~bitOf(pin);
}
static void attach(Host &host, int kind, int8_t pin) {
  if (pin < 0) return;
  if (host.pads[kind] & bitOf(pin)) wanted(host, kind, pin);
  if (kind == kMiso) pinMode(static_cast<uint8_t>(pin), INPUT);
  host.pads[kind] |= bitOf(pin);
  host.last[kind] = pin;
}
void sim::spiLoses(uint8_t pin, const char *function) {
  for (Host &host : hosts) for (int kind : {kSck, kMiso, kMosi}) {
    if (!(host.pads[kind] & bitOf(static_cast<int8_t>(pin)))) continue;
    if (!board.open) { hint("On a real board, %s() takes GPIO %d away from the SPI bus, and then SPI does not work any more. Do not call it after SPI.begin().", function, pin); continue; }   // the first ESP32 is more friendly here
    hint("%s() took GPIO %d away from the SPI bus, so SPI does not work any more. Do not call it after SPI.begin().", function, pin);
    wanted(host, kind, static_cast<int8_t>(pin));
    nameOf(host);
  }
}

bool SPIClass::begin(int8_t sck, int8_t miso, int8_t mosi, int8_t ss) {
  if (open_) return true;
  if (bus_ >= board.spis) { hint("The %s has only one SPI bus. Use SPI, or SPIClass(FSPI).", board.chip); return false; }
  bool own = sck == -1 && miso == -1 && mosi == -1 && ss == -1;
  const int8_t *usual = bus_ == board.spiBus ? board.spi : board.otherSpi;
  for (int8_t *pin : {&sck, &miso, &mosi, &ss}) *pin = static_cast<int8_t>(gpioOf(*pin));
  if (own && usual_[0] >= 0) { own = false; sck = usual_[0]; miso = usual_[1]; mosi = usual_[2]; }
  if (own && usual[0] < 0) { hint("This SPI bus has no usual pins on the %s. Call begin(SCK, MISO, MOSI, SS) with the numbers of the pins.", board.name); return false; }
  sck_ = own ? usual[0] : sck;
  miso_ = own ? usual[1] : miso;
  mosi_ = own ? usual[2] : mosi;
  ss_ = own ? usual[3] : ss;
  if (among(board.readOnly, sck_) || among(board.readOnly, mosi_)) { hint("SPI: GPIO 34 to 39 can only read. They cannot be SCK or MOSI."); return false; }
  Host &host = hosts[bus_ & 3];
  host.on = open_ = true;
  attach(host, kSck, sck_);
  attach(host, kMiso, miso_);
  attach(host, kMosi, mosi_);
  nameOf(host);
  return true;
}
void SPIClass::end() {
  Host &host = hosts[bus_ & 3];
  if (open_) { stop(host, -1); nameOf(host); }
  open_ = false;
}
const char *SPIClass::simBus() const {
  const Host &host = hosts[bus_ & 3];
  if (open_ && !host.on && host.stopped < 0) hint("Another SPIClass with the same bus has called end(), and that stops the bus for both. Call end() and begin() of this one, too.");
  if (open_ && !host.on && host.stopped >= 0) hint("The SPI bus is stopped: begin() found that GPIO %d still belonged to an older begin() of this bus. Use one SPIClass for all parts with the same pins. Or call end() for all of them before the next begin().", host.stopped);
  return open_ && host.on ? host.name : nullptr;
}
int8_t SPIClass::pinSS() { return static_cast<int8_t>(ss_ < 0 ? -1 : numberOf(ss_)); }
void SPIClass::setHwCs(bool use) { hardware_ = use; if (use && ss_ >= 0) { pinMode(static_cast<uint8_t>(ss_), OUTPUT); digitalWrite(static_cast<uint8_t>(ss_), !invert_); } }
void SPIClass::setFrequency(uint32_t hertz) { if (hertz) settings_._clock = min<uint32_t>(hertz, 80000000); }
void SPIClass::setClockDivider(uint32_t divider) { if (divider) setFrequency(80000000 / divider); }
void SPIClass::beginTransaction(SPISettings settings) {
  if (inInterrupt()) hint("The sketch uses SPI inside an interrupt. When loop() uses the same bus at that moment, the real board hangs and restarts. Only set a variable in the interrupt, and do the work in loop(). With the LoRa library, use LoRa.parsePacket() in loop(), not LoRa.onReceive() or LoRa.onTxDone().");
  locks[bus_ & 3].lock(); settings_ = settings; setFrequency(settings._clock);
}
void SPIClass::endTransaction() { waitUntil(busy_); locks[bus_ & 3].unlock(); }

static uint8_t mirror(uint8_t b) { uint8_t r = 0; for (int i = 0; i < 8; i++) if (b >> i & 1) r |= static_cast<uint8_t>(128 >> i); return r; }
void SPIClass::exchange(const uint8_t *data, uint8_t *out, size_t size) {
  if (!open_) hint("SPI does nothing before SPI.begin().");
  const char *pinsOfBus = simBus();
  if (!pinsOfBus) {   // on a stopped bus the bytes stay in the buffer of the chip, so the sketch gets its own ones back
    if (out && !(open_ && data)) memset(out, 0, size); else if (out && out != data) memcpy(out, data, size);
    return;
  }
  if (!size) return;
  const int miso = hosts[bus_ & 3].last[kMiso];
  ports();
  std::string turned;
  bool mirrored = settings_._bitOrder == SPI_LSBFIRST;
  if (!data) turned.assign(size, '\xFF'); else if (mirrored) for (size_t i = 0; i < size; i++) turned += static_cast<char>(mirror(data[i]));
  const uint8_t *bytes = turned.empty() ? data : reinterpret_cast<const uint8_t *>(turned.data());
  if (hardware_ && ss_ >= 0) digitalWrite(static_cast<uint8_t>(ss_), invert_);
  std::string bus = std::string(pinsOfBus) + " " + std::to_string(settings_._dataMode);
  uint64_t now = realMicros();
  if (busy_ < now) busy_ = now;
  if (out && miso >= 0 && simSpiAnswers()) {
    std::string answer = unhex(ask("spi " + bus + " " + hex(bytes, size)).c_str());
    for (size_t i = 0; i < size; i++) out[i] = i >= answer.size() ? 0 : mirrored ? mirror(static_cast<uint8_t>(answer[i])) : static_cast<uint8_t>(answer[i]);
  } else {
    simSpiBytes(bus, bytes, size);
    bool pulledUp = false;   // nobody answers: the pin reads what its own resistor says
    if (out && miso >= 0 && (pins[miso].mode & PULLUP & ~INPUT || miso != miso_)) { sync(); pulledUp = pins[miso].input == kHigh; }
    if (out) memset(out, pulledUp ? 0xFF : 0, size);
  }
  busy_ += size * 8000000ULL / settings_._clock + 1;
  if (busy_ > realMicros() + 300) waitUntil(busy_);
  if (hardware_ && ss_ >= 0) digitalWrite(static_cast<uint8_t>(ss_), !invert_);
}
uint16_t SPIClass::transfer16(uint16_t v) { uint8_t b[2] = {static_cast<uint8_t>(v >> 8), static_cast<uint8_t>(v)}; if (settings_._bitOrder == SPI_LSBFIRST) std::swap(b[0], b[1]); exchange(b, b, 2); if (settings_._bitOrder == SPI_LSBFIRST) std::swap(b[0], b[1]); return static_cast<uint16_t>(b[0] << 8 | b[1]); }
uint32_t SPIClass::transfer32(uint32_t v) { uint8_t b[4] = {static_cast<uint8_t>(v >> 24), static_cast<uint8_t>(v >> 16), static_cast<uint8_t>(v >> 8), static_cast<uint8_t>(v)}; exchange(b, b, 4); return static_cast<uint32_t>(b[0]) << 24 | static_cast<uint32_t>(b[1]) << 16 | static_cast<uint32_t>(b[2]) << 8 | b[3]; }
void SPIClass::transferBits(uint32_t data, uint32_t *out, uint8_t bits) {
  if (bits % 8) hint("SPI.transferBits() works in the simulator only with 8, 16, 24 or 32 bits.");
  uint8_t b[4]; size_t n = min<size_t>(4, (bits + 7) / 8u);
  for (size_t i = 0; i < n; i++) b[i] = static_cast<uint8_t>(data >> (8 * (n - 1 - i)));
  exchange(b, b, n);
  if (out) { *out = 0; for (size_t i = 0; i < n; i++) *out = *out << 8 | b[i]; }
}
void SPIClass::write16(uint16_t v) { uint8_t b[2] = {static_cast<uint8_t>(v >> 8), static_cast<uint8_t>(v)}; if (settings_._bitOrder == SPI_LSBFIRST) std::swap(b[0], b[1]); exchange(b, nullptr, 2); }
void SPIClass::write32(uint32_t v) { uint8_t b[4] = {static_cast<uint8_t>(v >> 24), static_cast<uint8_t>(v >> 16), static_cast<uint8_t>(v >> 8), static_cast<uint8_t>(v)}; exchange(b, nullptr, 4); }
void SPIClass::writePixels(const void *data, uint32_t size) {   // 16 bit colors, the high byte goes first
  const uint8_t *d = static_cast<const uint8_t *>(data);
  std::string turned(size, '\0');
  for (uint32_t i = 0; i + 1 < size; i += 2) { turned[i] = static_cast<char>(d[i + 1]); turned[i + 1] = static_cast<char>(d[i]); }
  exchange(reinterpret_cast<const uint8_t *>(turned.data()), nullptr, size);
}
void SPIClass::writePattern(const uint8_t *data, uint8_t size, uint32_t repeat) {
  std::string all, one(reinterpret_cast<const char *>(data), size);
  for (uint32_t i = 0; i < repeat; i++) { all += one; if (all.size() > 4000) { exchange(reinterpret_cast<const uint8_t *>(all.data()), nullptr, all.size()); all.clear(); } }
  exchange(reinterpret_cast<const uint8_t *>(all.data()), nullptr, all.size());
}
