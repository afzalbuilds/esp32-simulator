// Inside of the runtime. Sketches never include this file.
//
// The sketch process talks to the server in text lines, over a TCP connection inside of this computer.
// The first line has the password of this run, so that no other program can take part.
//   to the server:    M pin mode time | W pin level | P pin duty frequency | B baud, B usb | H hint text | L wifi-state | X reason
//                     F pin share frequency: it switches faster than the page draws, F pin: not any more
//                     w pin level time: one change of a pin that a chip listens to (microseconds since the start)
//                     k id: answer when everything before it is done     V pin millivolts: analog output, V pin: not any more
//                     i id out|in|pdm-out|pdm-in clk ws data rate bits sides: an I2S port works at these pins, i id: not any more. bits: clocks for each side. sides: 1 left, 2 right, 3 both
//                     a id count data: sound that goes out. For each step left and right with 16 bits. Without data: silence
//                     S sck miso mosi mode data: bytes on an SPI bus. "18+25": two pins have this signal. The same in Q id spi and Q id sd
//                     Z pin data: colors for a chain of NeoPixels
//                     U number rx tx baud | u number data time: the serial ports that go to pins
//                     O port, o port: the sketch opened or closed a server
//                     Q id question: the server answers with J. Q id i2c ..., Q id spi ..., Q id sd ...
//                     A ssid password: own network, A: not any more      b ...: Bluetooth, see bluetooth.cpp
//                     n ...: ESP-NOW, see espnow.cpp. The server sends it to all other boards
//                     R: it is ready, so the server says everything       z 1 seconds, z 0: deep sleep, only in real hardware mode
//                     m name instance type:port:texts ...: MDNS.begin() and MDNS.addService(), m: MDNS.end(). texts: key, 0, value, 0 ... Q id mdns name, Q id mdns type s: questions about other boards
//                     y flow data: real firmware sends a message to all in the network (mDNS). The answer has the same letter
//                     t ...: CAN, see twai.cpp and server/can.mjs. The answer has the same letter
//                     h ...: USB keyboard and mouse, see usbhid.cpp. The answer has the same letter
//                     d port address port data: a message with UDP to another board, or to all of them. The first port is that of the sketch
//                     j address: the phone is in the own network of the board     g data: the answer of the DNS server in the sketch
//                     l lights: the matrix of an Arduino Uno R4 WiFi, 12 x 8 lights row by row. One hex digit for each: 0 is dark, f is as bright as it can be
//                     v 1|0: the answer to v, the chip starts again, or it did not notice it. Only in real hardware mode
//                     f: the flash memory has the new program and the new files. Only in real hardware mode
//   from the server:  D pin level   | A pin millivolts | T pin celsius humidity 22|11, U pin: a DHT sensor is there, or not any more
//                     K id | J id answer | N router settings | G (go) | b ... | n ...
//                     E pin 0|1: send every change of this pin          Y 0: no chip answers on SPI. Y 1 pin ...: one can, while one of these pins is LOW. Y 1: always
//                     O pin id:celsius ...: DS18B20 sensors             Q trigger echo centimeters: distance sensor
//                     C pin value: touch pin                            I pin delay time time ...;pin ...: pulses on inputs, LOW first. i: HIGH first
//                     V number data: serial ports at pins               C port id: somebody wants to talk to a server of the sketch (sent as "c"). C port id address: it is another board, or the phone
//                     j: the phone of the page joins the own network of the board      g data: it asks the DNS server in the sketch
//                     d port address port group|- data: a message with UDP from another board. The first port is that of the sketch. d = address,address ...: all other boards, only for real hardware mode
//                     M data side clk ws pdm dB hertz offset claps: a microphone with I2S, or with PDM. M data side: not any more
//                     s cs,sck,name,gigabytes ...: memory cards, v: the voltage falls for a moment. Only for real hardware mode, see server/real/core.mjs
// Data is always written in hex.
#pragma once
#include <atomic>
#include <cstdint>
#include <functional>
#include <string>
#include <vector>
#include "board.h"

class Print;
extern "C" volatile uint32_t simPortOut[2];   // see esp32-hal.h

namespace sim {

constexpr int kPins = 49;   // the chip with the most GPIOs is the ESP32-S3. Which of them a board has is in board.gpio
enum Level { kLow = 0, kHigh = 1, kFloating = 2 };

struct Pin {
  std::atomic<uint8_t> mode{0};
  std::atomic<uint8_t> output{0};
  std::atomic<uint8_t> input{kFloating};
  std::atomic<int> millivolts{-1};
  std::atomic<bool> exact{false};       // a chip listens to this pin
  std::atomic<int> touch{-1};
};
extern Pin pins[kPins];

/** Some libraries write the levels of 32 pins through a pointer. Nothing sees that at once, so every function looks for it. */
extern std::atomic<uint32_t> portKnown[2];
void portsChanged();
inline void ports() { if (__atomic_load_n(&simPortOut[0], __ATOMIC_RELAXED) != portKnown[0] || __atomic_load_n(&simPortOut[1], __ATOMIC_RELAXED) != portKnown[1]) portsChanged(); }

struct Router { std::string ssid, password; bool on = false, internet = false; int rssi = -50; };
Router router();

void send(const char *format, ...) __attribute__((format(printf, 1, 2)));   // goes out at once, with everything that waits
void queue(const std::string &line);                                       // goes out with the next one, or after a few milliseconds
void flushQueue();
std::string ask(const std::string &question);                              // waits for the answer. "" = no answer
void outputsChanged();                                                     // the next reading of a pin must wait for the server
void sync();                                                               // now the server knows everything, and its news are here
void spiLoses(uint8_t pin, const char *function);   // this function gives the pin another task
void soundLoses(uint8_t pin, const char *function);
void busTakes(uint8_t pin, const char *bus);        // digitalWrite() does nothing at this pin until the next pinMode()
void microphone(const char *line);
void hint(const char *format, ...) __attribute__((format(printf, 1, 2)));  // shown in the page once, not in Serial
void clockTick(bool internet);
void wifiTick();                                                           // called every few milliseconds
void inputChanged(int pin, int level);
void countPulse(int pin, int level);      // for the pulse counter: this pin has a new level
bool isCounted(int pin);
Print &monitor();                         // the Serial Monitor: Serial of the sketch
void countOwnPwm(int pin);                 // the PWM of this pin is about to change: count its pulses until now
bool ownPulses(int pin, uint64_t from, uint64_t to, int64_t *rises, int64_t *falls);   // of the PWM that the sketch makes on this pin
[[noreturn]] void reboot(const char *reason);
[[noreturn]] void leaveProgram(const std::string &reason);                  // the last line for the server, and the end
int openServer(const std::string &request);                                // a new connection to the server, or -1
std::string hex(const void *data, size_t size);
inline std::string hex(const std::string &s) { return hex(s.data(), s.size()); }
std::string unhex(const char *s, size_t length = ~static_cast<size_t>(0));

uint64_t realMicros();
uint64_t now();                    // the time that the sketch sees
uint64_t frameClock(uint32_t us);  // while a sensor sends its data: a clock that does not depend on the load of the computer
void endFrame();                   // the real time again
void waitUntil(uint64_t time);     // exact, for the time that a bus needs
/** For a function that was planned for a time: micros() starts there, also when the computer was a little late. */
struct Punctual { explicit Punctual(uint64_t planned); ~Punctual(); };

// Sensors with a timing protocol answer here instead of in the page. true = this pin belongs to such a sensor.
struct Dht { std::atomic<bool> present{false}, old{false}; std::atomic<float> celsius{20}, humidity{50}; };
extern Dht dht[kPins];
bool dhtRead(int pin, int *level);
void dhtPinMode(int pin, uint8_t mode);
void dhtWrite(int pin, uint8_t level);

extern std::atomic<bool> oneWire[kPins];
void oneWireDevices(int pin, const char *list);
bool oneWireMode(int pin, uint8_t mode);
bool oneWireWrite(int pin, uint8_t level);
bool oneWireRead(int pin, int *level);
uint64_t delayedMicros();          // the sum of all delayMicroseconds() of this thread
void sonarDevice(int trigger, int echo, float centimeters);
void sonarWrite(int pin, uint8_t level);

/** Pulses on an input with exact times. digitalRead(), pulseIn() and interrupts see them as if they came from outside. */
struct PulseRow { int pin; uint64_t start; std::vector<uint32_t> lengths; uint8_t first; };   // first: 0 = begins with LOW
void playPulses(const std::vector<PulseRow> &rows);
bool pulsesRead(int pin, int *level);
bool pulsesMeasure(int pin, int state, uint64_t timeout, unsigned long *width);

// Other parts of the runtime.
void bluetoothLine(const char *line);
void bluetoothTick();
void keyboardLights(int leds);     // Caps Lock and others, from the computer at the USB port
void radioTakes(uint32_t bytes);   // free memory that the radio needs for itself
void radio(int which);             // 1 = Wi-Fi, 2 = Bluetooth
void boardLine(const char *line);
void boardTick();
void canLine(const char *line);
void uartReceived(int number, const std::string &data);
void visitor(int port, const std::string &id);
void datagram(const char *line);                    // a message with UDP
void phoneJoins();
void phoneAsks(const std::string &question);        // the DNS server of the sketch

}  // namespace sim
