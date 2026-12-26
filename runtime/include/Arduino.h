// Stand-in for the ESP32 Arduino core 3.x. Written from the public documentation.
// A function that is missing here is not simulated yet: see docs/LIMITS.md.
#pragma once
#include <algorithm>
#include <cctype>
#include <cinttypes>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <functional>
#include <sys/time.h>
#include <time.h>

#include "WString.h"
#include "WCharacter.h"
#include "Print.h"
#include "Stream.h"
#include "IPAddress.h"
#include "HardwareSerial.h"
#include "pins_arduino.h"
#include "pgmspace.h"
#include "Esp.h"

#define HIGH 0x1
#define LOW 0x0
#define INPUT 0x01
#define OUTPUT 0x03
#define PULLUP 0x04
#define INPUT_PULLUP 0x05
#define PULLDOWN 0x08
#define INPUT_PULLDOWN 0x09
#define OPEN_DRAIN 0x10
#define OUTPUT_OPEN_DRAIN 0x13
#define RISING 0x01
#define FALLING 0x02
#define CHANGE 0x03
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
#define F_CPU 240000000L
#define clockCyclesPerMicrosecond() (F_CPU / 1000000L)
#define clockCyclesToMicroseconds(c) ((c) / clockCyclesPerMicrosecond())
#define microsecondsToClockCycles(us) ((us) * clockCyclesPerMicrosecond())
#define digitalPinToInterrupt(p) (p)
#define NOT_A_PIN -1
#define interrupts()
#define noInterrupts()
#define sei()
#define cli()
#define SET_LOOP_TASK_STACK_SIZE(size)
#define IRAM_ATTR
#define ARDUINO_ISR_ATTR
#define ICACHE_RAM_ATTR
#define DRAM_ATTR

using std::abs;
using std::isinf;
using std::isnan;
using std::max;
using std::min;
using std::round;

typedef uint8_t byte;
typedef bool boolean;
typedef uint16_t word;
inline uint16_t makeWord(uint16_t w) { return w; }
inline uint16_t makeWord(uint8_t high, uint8_t low) { return static_cast<uint16_t>((high << 8) | low); }
#define word(...) makeWord(__VA_ARGS__)

void setup();
void loop();

void pinMode(uint8_t pin, uint8_t mode);
void digitalWrite(uint8_t pin, uint8_t value);
int digitalRead(uint8_t pin);
uint16_t analogRead(uint8_t pin);
uint32_t analogReadMilliVolts(uint8_t pin);
void analogReadResolution(uint8_t bits);
typedef enum { ADC_0db, ADC_2_5db, ADC_6db, ADC_11db } adc_attenuation_t;
void analogSetAttenuation(adc_attenuation_t attenuation);
void analogSetPinAttenuation(uint8_t pin, adc_attenuation_t attenuation);

void analogWrite(uint8_t pin, int value);
void analogWriteResolution(uint8_t pin, uint8_t bits);
void analogWriteFrequency(uint8_t pin, uint32_t frequency);
bool ledcAttach(uint8_t pin, uint32_t frequency, uint8_t bits);
bool ledcAttachChannel(uint8_t pin, uint32_t frequency, uint8_t bits, uint8_t channel);
bool ledcWrite(uint8_t pin, uint32_t duty);
uint32_t ledcRead(uint8_t pin);
uint32_t ledcWriteTone(uint8_t pin, uint32_t frequency);
bool ledcDetach(uint8_t pin);
void tone(uint8_t pin, unsigned int frequency, unsigned long duration = 0);
void noTone(uint8_t pin);

unsigned long pulseIn(uint8_t pin, uint8_t state, unsigned long timeout = 1000000UL);
inline unsigned long pulseInLong(uint8_t pin, uint8_t state, unsigned long timeout = 1000000UL) { return pulseIn(pin, state, timeout); }
void shiftOut(uint8_t dataPin, uint8_t clockPin, uint8_t order, uint8_t value);
uint8_t shiftIn(uint8_t dataPin, uint8_t clockPin, uint8_t order);
void attachInterrupt(uint8_t pin, std::function<void(void)> handler, int mode);
void detachInterrupt(uint8_t pin);

uint32_t millis();
uint32_t micros();
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
void yield();

long random(long limit);
long random(long from, long limit);
void randomSeed(unsigned long seed);
long map(long value, long fromLow, long fromHigh, long toLow, long toHigh);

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

void configTime(long gmtOffset, int daylightOffset, const char *server1, const char *server2 = nullptr, const char *server3 = nullptr);
void configTzTime(const char *tz, const char *server1, const char *server2 = nullptr, const char *server3 = nullptr);
bool getLocalTime(struct tm *info, uint32_t ms = 5000);

// A sketch must never change the clock of the computer.
int simSetTimeOfDay(const struct timeval *tv, const void *tz);
#define settimeofday(tv, tz) simSetTimeOfDay(tv, tz)
