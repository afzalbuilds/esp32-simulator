// Stand-in for the ESP32 Arduino core 3.x. Written from the public documentation.
// A function that is missing here is not simulated yet: see docs/LIMITS.md.
#pragma once
#include "esp32-hal.h"
#include "soc/soc.h"
#include "binary.h"
#include "pgmspace.h"
#include "pins_arduino.h"

#define LSBFIRST 0
#define MSBFIRST 1
#define PI 3.1415926535897932384626433832795
#define HALF_PI 1.5707963267948966192313216916398
#define TWO_PI 6.283185307179586476925286766559
#define EULER 2.718281828459045235360287471352
#define DEG_TO_RAD 0.017453292519943295769236907684886
#define RAD_TO_DEG 57.295779513082320876798154814105

#define constrain(x, low, high) ((x) < (low) ? (low) : ((x) > (high) ? (high) : (x)))
#define radians(d) ((d) * DEG_TO_RAD)
#define degrees(r) ((r) * RAD_TO_DEG)
#define sq(x) ((x) * (x))
#define lowByte(w) ((uint8_t)((w) & 0xff))
#define highByte(w) ((uint8_t)((w) >> 8))
#define bitRead(v, b) (((v) >> (b)) & 0x01)
#define bitSet(v, b) ((v) |= (1UL << (b)))
#define bitClear(v, b) ((v) &= ~(1UL << (b)))
#define bitWrite(v, b, x) ((x) ? bitSet(v, b) : bitClear(v, b))
#define bitToggle(v, b) ((v) ^= (1UL << (b)))
#define bit(b) (1UL << (b))
#define _BV(b) (1UL << (b))
#define clockCyclesPerMicrosecond() (F_CPU / 1000000L)
#define clockCyclesToMicroseconds(c) ((c) / clockCyclesPerMicrosecond())
#define microsecondsToClockCycles(us) ((us) * clockCyclesPerMicrosecond())
#define interrupts() simExitCritical(NULL)
#define noInterrupts() simEnterCritical(NULL)
#define sei() simExitCritical(NULL)
#define cli() simEnterCritical(NULL)
#define SET_LOOP_TASK_STACK_SIZE(size)
#define ARDUINO_RUNNING_CORE CONFIG_ARDUINO_RUNNING_CORE

typedef uint8_t byte;
typedef bool boolean;
typedef uint16_t word;

#ifdef __cplusplus
extern "C" {
#endif
void shiftOut(uint8_t dataPin, uint8_t clockPin, uint8_t order, uint8_t value);
uint8_t shiftIn(uint8_t dataPin, uint8_t clockPin, uint8_t order);
// Numbers to text. The C library of Windows has most of them already.
#ifndef _WIN32
char *itoa(int value, char *out, int base);
char *ltoa(long value, char *out, int base);
char *lltoa(long long value, char *out, int base);
char *ultoa(unsigned long value, char *out, int base);
char *ulltoa(unsigned long long value, char *out, int base);
#endif
char *utoa(unsigned int value, char *out, int base);
char *dtostrf(double value, signed char width, unsigned char decimals, char *out);
#ifdef __cplusplus
}

#include <algorithm>
#include <cctype>
#include <cinttypes>
#include <cmath>
#include <functional>
#include <sys/time.h>
#include <time.h>
#ifndef __time_t_defined
#define __time_t_defined   // the C library of the board has this name. Libraries look for it before they make a time_t of their own.
#endif

#include "WString.h"
#include "WCharacter.h"
#include "Print.h"
#include "Stream.h"
#include "IPAddress.h"
#include "Client.h"
#include "Server.h"
#include "Udp.h"
#include "HardwareSerial.h"
#include "Esp.h"

using std::abs;
using std::isinf;
using std::isnan;
using std::max;
using std::min;
using std::round;

inline uint16_t makeWord(uint16_t w) { return w; }
inline uint16_t makeWord(uint8_t high, uint8_t low) { return static_cast<uint16_t>((high << 8) | low); }
#define word(...) makeWord(__VA_ARGS__)

void setup();
void loop();

void tone(uint8_t pin, unsigned int frequency, unsigned long duration = 0);
void noTone(uint8_t pin);
unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout = 1000000UL);
inline unsigned long pulseInLong(uint8_t pin, uint8_t state, unsigned long timeout = 1000000UL) { return pulseIn(pin, state, timeout); }
void attachInterrupt(uint8_t pin, std::function<void(void)> handler, int mode);

long random(long limit);
long random(long from, long limit);
void randomSeed(unsigned long seed);
long map(long value, long fromLow, long fromHigh, long toLow, long toHigh);

void configTime(long gmtOffset, int daylightOffset, const char *server1, const char *server2 = nullptr, const char *server3 = nullptr);
void configTzTime(const char *tz, const char *server1, const char *server2 = nullptr, const char *server3 = nullptr);
bool getLocalTime(struct tm *info, uint32_t ms = 5000);
TaskHandle_t getArduinoLoopTaskHandle();
size_t getArduinoLoopTaskStackSize();

// A sketch must never change the clock of the computer.
int simSetTimeOfDay(const struct timeval *tv, const void *tz);
#define settimeofday(tv, tz) simSetTimeOfDay(tv, tz)
#endif
// On some boards a sketch writes other numbers than those of the GPIOs. Then this file has the functions with a pin again, as macros: see
// server/boards.mjs. It must come last. SIM_RAW_PINS: a library that gives its numbers to the chip as they are, see runtime/compat.
#if defined(SIM_NUMBERS) && !defined(SIM_RAW_PINS)
#include SIM_NUMBERS
#endif
