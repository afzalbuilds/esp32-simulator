// DHT22: the sketch pulls the line low, the sensor answers with 40 bits.
// A 0 is 26 microseconds high, a 1 is 70. The model counts reads and moves the clock by one microsecond for each,
// so a busy computer cannot destroy the data and the unmodified library works.
#include "../../include/Arduino.h"
#include "../sim.h"

namespace sim {
Dht dht[kPins];

static struct Line { uint64_t lowSince = 0; bool low = false; bool sending = false; uint32_t at = 0; uint8_t data[5]; } lines[kPins];

void dhtWrite(int pin, uint8_t level) {
  Line &l = lines[pin];
  if (level == 0 && !l.low) { l.low = true; l.lowSince = realMicros(); }
  if (level) l.low = false;
}

void dhtPinMode(int pin, uint8_t mode) {
  Line &l = lines[pin];
  if ((mode & OUTPUT) == OUTPUT) { l.sending = false; if (pins[pin].output == 0) dhtWrite(pin, 0); return; }
  if (!l.low) return;
  l.low = false;
  if (!dht[pin].present || realMicros() - l.lowSince < 800) return;  // the DHT22 needs at least 0.8 ms low
  int h = static_cast<int>(lround(dht[pin].humidity * 10));
  int t = static_cast<int>(lround(fabs(dht[pin].celsius) * 10));
  l.data[0] = h >> 8; l.data[1] = h; l.data[2] = (t >> 8) | (dht[pin].celsius < 0 ? 0x80 : 0); l.data[3] = t;
  l.data[4] = l.data[0] + l.data[1] + l.data[2] + l.data[3];
  l.at = 0;
  l.sending = true;
}

bool dhtRead(int pin, int *level) {
  Line &l = lines[pin];
  if (!l.sending) return false;
  uint32_t t = l.at++;
  advanceMicros(1);
  if (t < 80) { *level = 0; return true; }
  if (t < 160) { *level = 1; return true; }
  t -= 160;
  for (int i = 0; i < 40; i++) {
    uint32_t high = (l.data[i / 8] >> (7 - i % 8)) & 1 ? 70 : 26;
    if (t < 50) { *level = 0; return true; }
    if (t < 50 + high) { *level = 1; return true; }
    t -= 50 + high;
  }
  if (t < 50) { *level = 0; return true; }
  l.sending = false;
  settleMicros();
  *level = 1;
  return true;
}
}  // namespace sim
