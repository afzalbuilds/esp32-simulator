// DS18B20: temperature sensors on a 1-Wire line. Several sensors can share one pin, each one has its own number.
// The length of a LOW pulse tells everything: the reset pulse is long, a 0 is long, a 1 and a reading are short.
// The length is counted from the delayMicroseconds() calls of the library. So a busy computer cannot destroy the data.
#include <mutex>
#include "../../include/Arduino.h"
#include "../sim.h"

namespace sim {
std::atomic<bool> oneWire[kPins];

static uint8_t checksum(const uint8_t *data, int size) {
  uint8_t crc = 0;
  for (int i = 0; i < size; i++) for (int b = 0, v = data[i]; b < 8; b++, v >>= 1) crc = static_cast<uint8_t>((crc ^ v) & 1 ? (crc >> 1) ^ 0x8C : crc >> 1);
  return crc;
}

struct Sensor {
  uint8_t rom[8] = {0x28}, pad[9] = {0x50, 0x05, 0x4B, 0x46, 0x7F, 0xFF, 0x0C, 0x10, 0}, saved[3] = {0x4B, 0x46, 0x7F};   // the first value after power on is 85 degrees
  float celsius = 20;
  enum { kQuiet, kRomCommand, kMatch, kSearch, kCommand, kSend, kWritePad, kConverting } state = kQuiet;
  int bit = 0, step = 0;
  uint8_t in = 0, out[9] = {};
  int outBits = 0;
  uint64_t ready = 0;

  void reset() { state = kRomCommand; bit = 0; in = 0; }
  void send(const uint8_t *data, int size) { memcpy(out, data, static_cast<size_t>(size)); outBits = size * 8; bit = 0; state = kSend; }
  /** A reading slot. Returns false when the sensor holds the line LOW. */
  bool give() {
    if (state == kSearch && step < 2) { bool one = rom[bit / 8] >> (bit % 8) & 1; return step++ ? !one : one; }
    if (state == kSend) { if (bit >= outBits) return true; bool one = out[bit / 8] >> (bit % 8) & 1; bit++; return one; }
    if (state == kConverting) return realMicros() >= ready;
    return true;
  }
  bool gives() const { return (state == kSearch && step < 2) || state == kSend || state == kConverting; }
  void take(bool one) {
    if (state == kSearch) { step = 0; if ((rom[bit / 8] >> (bit % 8) & 1) != one) state = kQuiet; else if (++bit == 64) { state = kCommand; bit = 0; in = 0; } return; }
    if (state == kMatch) { if ((rom[bit / 8] >> (bit % 8) & 1) != one) state = kQuiet; else if (++bit == 64) { state = kCommand; bit = 0; in = 0; } return; }
    if (state != kRomCommand && state != kCommand && state != kWritePad) return;
    in = static_cast<uint8_t>(in >> 1 | (one ? 0x80 : 0));
    if (++bit % 8) return;
    if (state == kWritePad) { pad[1 + bit / 8] = bit / 8 == 3 ? static_cast<uint8_t>((in & 0x60) | 0x1F) : in; if (bit == 24) state = kQuiet; return; }
    uint8_t command = in;
    bit = 0; in = 0; step = 0;
    if (state == kRomCommand) {
      if (command == 0xF0 || (command == 0xEC && alarm())) state = kSearch;
      else if (command == 0x55) state = kMatch;
      else if (command == 0xCC) state = kCommand;
      else if (command == 0x33) send(rom, 8);
      else state = kQuiet;
      return;
    }
    static const uint8_t yes = 0xFF;
    switch (command) {
      case 0x44: { state = kConverting; ready = realMicros() + 93750ULL * (1 << (pad[4] >> 5 & 3)); break; }
      case 0xBE: measure(); pad[8] = checksum(pad, 8); send(pad, 9); break;
      case 0x4E: state = kWritePad; break;
      case 0x48: memcpy(saved, pad + 2, 3); send(&yes, 1); break;
      case 0xB8: memcpy(pad + 2, saved, 3); send(&yes, 1); break;
      case 0xB4: send(&yes, 1); break;   // it has its own power wire
      default: state = kQuiet;
    }
  }
  /** The value appears when the time for the measurement is over. */
  void measure() {
    if (!ready || realMicros() < ready) return;
    ready = 0;
    int lost = 3 - (pad[4] >> 5 & 3), raw = static_cast<int>(lround(celsius * 16)) >> lost << lost;
    pad[0] = static_cast<uint8_t>(raw); pad[1] = static_cast<uint8_t>(raw >> 8);
  }
  bool alarm() { measure(); int t = static_cast<int16_t>(pad[0] | pad[1] << 8) >> 4; return t >= static_cast<int8_t>(pad[2]) || t <= static_cast<int8_t>(pad[3]); }
};

static struct Bus { std::vector<Sensor> sensors; bool low = false; uint64_t lowSince = 0, answerFrom = 0, answerUntil = 0; } buses[kPins];
static std::mutex busMutex;

/** list = "0102030405:21.5 ...", the number of a sensor in hex and its temperature. "-" = the wires are not right, nobody answers. */
void oneWireDevices(int pin, const char *list) {
  std::lock_guard<std::mutex> lock(busMutex);
  Bus &bus = buses[pin];
  std::vector<Sensor> now;
  bool any = false;
  char id[20];
  float celsius;
  for (int used = 0; *list; list += used) {
    used = 0;
    if (sscanf(list, " %19[0-9a-f]:%f%n", id, &celsius, &used) < 2 || !used) break;
    any = true;
    Sensor s;
    std::string number = unhex(id);
    for (size_t i = 0; i < 6; i++) s.rom[1 + i] = i < number.size() ? static_cast<uint8_t>(number[i]) : 0;
    s.rom[7] = checksum(s.rom, 7);
    for (Sensor &old : bus.sensors) if (!memcmp(old.rom, s.rom, 8)) s = old;
    s.celsius = celsius;
    now.push_back(s);
  }
  bus.sensors = now;
  oneWire[pin] = any;
}

static void changed(int pin) {
  Bus &bus = buses[pin];
  bool low = (pins[pin].mode & OUTPUT) == OUTPUT && !pins[pin].output;
  if (low == bus.low) return;
  uint64_t t = delayedMicros();
  bus.low = low;
  if (low) { bus.lowSince = t; return; }
  uint64_t length = t - bus.lowSince;
  if (length >= 400) {
    for (Sensor &s : bus.sensors) s.reset();
    bus.answerFrom = t + 20; bus.answerUntil = bus.sensors.empty() ? 0 : t + 140;
    return;
  }
  bool one = length <= 20, line = true;
  for (Sensor &s : bus.sensors) if (one && s.gives()) line = s.give() && line; else s.take(one);
  bus.answerFrom = bus.lowSince; bus.answerUntil = line ? 0 : bus.lowSince + 45;
}

bool oneWireMode(int pin, uint8_t) { if (!oneWire[pin]) return false; std::lock_guard<std::mutex> lock(busMutex); changed(pin); return true; }
bool oneWireWrite(int pin, uint8_t) { if (!oneWire[pin]) return false; std::lock_guard<std::mutex> lock(busMutex); changed(pin); return true; }
bool oneWireRead(int pin, int *level) {
  if (!oneWire[pin]) return false;
  std::lock_guard<std::mutex> lock(busMutex);
  Bus &bus = buses[pin];
  uint64_t t = delayedMicros();
  *level = !(bus.low || (t >= bus.answerFrom && t < bus.answerUntil));
  return true;
}
}  // namespace sim
