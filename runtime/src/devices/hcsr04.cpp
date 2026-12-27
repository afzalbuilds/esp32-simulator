// HC-SR04: after a pulse of 10 microseconds on TRIG, the length of the pulse on ECHO is the time of the sound: there and back.
#include "../../include/Arduino.h"
#include "../sim.h"

namespace sim {
static struct Sonar { std::atomic<int> echo{-1}; std::atomic<float> centimeters{0}; uint64_t high = 0, busy = 0; } sonars[kPins];

void sonarDevice(int trigger, int echo, float centimeters) { sonars[trigger].centimeters = centimeters; sonars[trigger].echo = echo < kPins ? echo : -1; }

void sonarWrite(int pin, uint8_t level) {
  Sonar &s = sonars[pin];
  if (s.echo < 0) return;
  uint64_t t = realMicros();
  if (level) { s.high = t; return; }
  if (!s.high || t < s.busy) return;
  if (t - s.high < 9) { s.high = 0; hint("The HC-SR04 needs a pulse of at least 10 microseconds on TRIG."); return; }
  s.high = 0;
  float cm = s.centimeters;
  // Sound needs 58.3 microseconds for one centimeter and back. When nothing comes back, the sensor gives up after 38 ms.
  uint32_t width = cm < 2 || cm > 400 ? 38000 : static_cast<uint32_t>(lround(cm * 58.31));
  uint64_t start = t + 460;
  s.busy = start + width;
  playPulses({{s.echo, start, {width}, 1}});
}
}  // namespace sim
