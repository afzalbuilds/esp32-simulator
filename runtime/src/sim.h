// Inside of the runtime. Sketches never include this file.
//
// The sketch process talks to the server in text lines, over a TCP connection inside of this computer.
// The first line has the password of this run, so that no other program can take part.
//   to the server:    M pin mode id | W pin level | P pin duty frequency | B baud | H hint text | L wifi-state | X reason
//                     F pin share frequency: it switches faster than the page draws, F pin: not any more
//   from the server:  D pin level   | A pin millivolts | T pin celsius humidity | K id | N router settings | G (go)
#pragma once
#include <atomic>
#include <cstdint>
#include <string>

namespace sim {

constexpr int kPins = 40;
enum Level { kLow = 0, kHigh = 1, kFloating = 2 };

struct Pin {
  std::atomic<uint8_t> mode{0};
  std::atomic<uint8_t> output{0};
  std::atomic<uint8_t> input{kFloating};
  std::atomic<int> millivolts{-1};
};
extern Pin pins[kPins];

struct Router { std::string ssid, password; bool on = false, internet = false; int rssi = -50; };
Router router();

void send(const char *format, ...) __attribute__((format(printf, 1, 2)));
void hint(const char *format, ...) __attribute__((format(printf, 1, 2)));  // shown in the page once, not in Serial
void wifiTick();                                                          // called every few milliseconds
void inputChanged(int pin, int level);
[[noreturn]] void reboot(const char *reason);
int openServer(const std::string &request);                               // a new connection to the server, or -1

uint64_t realMicros();
void advanceMicros(uint32_t us);   // virtual time while a sensor sends its data
void settleMicros();               // wait until real time has caught up

// Sensors with a timing protocol answer here instead of in the page.
struct Dht { std::atomic<bool> present{false}; std::atomic<float> celsius{20}, humidity{50}; };
extern Dht dht[kPins];
bool dhtRead(int pin, int *level);
void dhtPinMode(int pin, uint8_t mode);
void dhtWrite(int pin, uint8_t level);

}  // namespace sim
