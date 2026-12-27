// DHT22 and DHT11: the sketch pulls the line low, the sensor answers with 40 bits.
// A 0 is 26 microseconds high, a 1 is 70. Every read takes one microsecond on a clock that belongs to this task,
// so a busy computer cannot destroy the data and the unmodified libraries work.
#include "../../include/Arduino.h"
#include "../sim.h"

namespace sim {
Dht dht[kPins];

static struct Line { uint64_t lowSince = 0; bool low = false; bool sending = false; uint64_t start = 0; uint8_t data[5]; } lines[kPins];

void dhtWrite(int pin, uint8_t level) {
  Line &l = lines[pin];
  if (level == 0 && !l.low) { l.low = true; l.lowSince = realMicros(); }
  if (level) l.low = false;
}

void dhtPinMode(int pin, uint8_t mode) {
  Line &l = lines[pin];
  endFrame();
  if ((mode & OUTPUT) == OUTPUT) { l.sending = false; if (pins[pin].output == 0) dhtWrite(pin, 0); return; }
  if (!l.low) return;
  l.low = false;
  if (!dht[pin].present || realMicros() - l.lowSince < (dht[pin].old ? 17000 : 800)) return;  // the DHT22 needs at least 0.8 ms low, the DHT11 18 ms
  int h = static_cast<int>(lround(dht[pin].humidity * 10));
  int t = static_cast<int>(lround(fabs(dht[pin].celsius) * 10));
  if (dht[pin].old) { l.data[0] = static_cast<uint8_t>(h / 10); l.data[1] = 0; l.data[2] = static_cast<uint8_t>(t / 10); l.data[3] = static_cast<uint8_t>(t % 10); }   // whole numbers, and tenths in a byte of their own
  else { l.data[0] = h >> 8; l.data[1] = h; l.data[2] = (t >> 8) | (dht[pin].celsius < 0 ? 0x80 : 0); l.data[3] = t; }
  l.data[4] = l.data[0] + l.data[1] + l.data[2] + l.data[3];
  l.start = 0;
  l.sending = true;
  frameClock(0);   // from here on: many sketches look at the clock first, and then at the line
}

bool dhtRead(int pin, int *level) {
  Line &l = lines[pin];
  if (!l.sending) return false;
  uint64_t time = frameClock(1);
  if (!l.start) l.start = time;   // the sensor begins with the first read
  uint64_t t = time - l.start;
  if (t < 80) { *level = 0; return true; }
  if (t < 160) { *level = 1; return true; }
  t -= 160;
  for (int i = 0; i < 40; i++) {
    uint32_t high = (l.data[i / 8] >> (7 - i % 8)) & 1 ? 70 : 26;
    if (t < 50) { *level = 0; return true; }
    if (t < 50 + high) { *level = 1; return true; }
    t -= 50 + high;
  }
  // The data is complete, and nobody needs the clock any more. The line is low for a last moment.
  *level = t < 50 ? 0 : 1;
  if (t >= 50) l.sending = false;
  endFrame();
  return true;
}
}  // namespace sim
