// Every line "=name value" is one answer. compare.mjs puts the answers of the real board, of real hardware mode and of the usual way side by side.
#pragma once
#include <Arduino.h>
#include <stdarg.h>
// Pins of the DevKit V1 with nothing connected, and without a job when the board starts.
#ifndef PIN_A
#define PIN_A 18
#define PIN_B 19
#define PIN_C 23
#define PIN_D 27
#endif
inline void say(const char *name, const char *format, ...) __attribute__((format(printf, 2, 3)));
inline void say(const char *name, const char *format, ...) {
  char text[300]; va_list args; va_start(args, format); vsnprintf(text, sizeof text, format, args); va_end(args);
  Serial.printf("=%s %s\n", name, text);
}
inline void num(const char *name, double value, int digits = 0) { say(name, "%.*f", digits, value); }
inline void begin() { Serial.begin(115200); delay(300); Serial.println(); Serial.println("=begin 1"); }
inline void finish() { Serial.println("=end 1"); Serial.flush(); }
