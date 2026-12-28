#pragma once
#include <cstdarg>
#include <cstddef>
#include <ctime>
#include "WString.h"

#define DEC 10
#define HEX 16
#define OCT 8
#define BIN 2

class Print;
class Printable {
 public:
  virtual ~Printable() {}
  virtual size_t printTo(Print &p) const = 0;
};

class Print {
 public:
  virtual ~Print() {}
  virtual size_t write(uint8_t) = 0;
  virtual size_t write(const uint8_t *data, size_t size) { size_t n = 0; while (size--) n += write(*data++); return n; }
  size_t write(const char *text) { return text ? write(reinterpret_cast<const uint8_t *>(text), strlen(text)) : 0; }
  size_t write(const char *data, size_t size) { return write(reinterpret_cast<const uint8_t *>(data), size); }
  virtual int availableForWrite() { return 0; }
  virtual void flush() {}
  int getWriteError() { return error_; }
  void clearWriteError() { error_ = 0; }

  size_t printf(const char *format, ...) __attribute__((format(printf, 2, 3)));
  size_t vprintf(const char *format, va_list args);

  size_t print(const String &t) { return write(reinterpret_cast<const uint8_t *>(t.c_str()), t.length()); }
  size_t print(const char *t) { return write(t); }
  size_t print(const __FlashStringHelper *t) { return write(reinterpret_cast<const char *>(t)); }
  size_t print(char c) { return write(static_cast<uint8_t>(c)); }
  size_t print(bool v) { return print(static_cast<int>(v)); }
  // As on the board: only base 10 knows a minus, the others show the bits. And here, unlike in a String, the digits above 9 are capital letters.
  size_t print(unsigned char v, int base = DEC) { return whole(v, false, base); }
  size_t print(int v, int base = DEC) { return base == 10 ? whole(static_cast<unsigned long long>(v), v < 0, base) : whole(static_cast<uint32_t>(v), false, base); }
  size_t print(unsigned int v, int base = DEC) { return whole(v, false, base); }
  size_t print(long v, int base = DEC) { return base == 10 || v >= 0 ? whole(static_cast<unsigned long long>(v), v < 0, base) : whole(static_cast<uint32_t>(v), false, base); }
  size_t print(unsigned long v, int base = DEC) { return whole(v, false, base); }
  size_t print(long long v, int base = DEC) { return whole(static_cast<unsigned long long>(v), v < 0 && base == 10, base); }
  size_t print(unsigned long long v, int base = DEC) { return whole(v, false, base); }
  size_t print(double v, int decimals = 2);
  size_t print(const Printable &p) { return p.printTo(*this); }
  size_t print(struct tm *time, const char *format = nullptr);
  size_t println() { return write("\r\n"); }
  // No template here: libraries print arrays whose length is only known at run time.
  size_t println(const String & v) { size_t n = print(v); return n + println(); }
  size_t println(const char * v) { size_t n = print(v); return n + println(); }
  size_t println(const __FlashStringHelper * v) { size_t n = print(v); return n + println(); }
  size_t println(char v) { size_t n = print(v); return n + println(); }
  size_t println(bool v) { size_t n = print(v); return n + println(); }
  size_t println(const Printable & v) { size_t n = print(v); return n + println(); }
  size_t println(unsigned char v, int base = DEC) { size_t n = print(v, base); return n + println(); }
  size_t println(int v, int base = DEC) { size_t n = print(v, base); return n + println(); }
  size_t println(unsigned int v, int base = DEC) { size_t n = print(v, base); return n + println(); }
  size_t println(long v, int base = DEC) { size_t n = print(v, base); return n + println(); }
  size_t println(unsigned long v, int base = DEC) { size_t n = print(v, base); return n + println(); }
  size_t println(long long v, int base = DEC) { size_t n = print(v, base); return n + println(); }
  size_t println(unsigned long long v, int base = DEC) { size_t n = print(v, base); return n + println(); }
  size_t println(double v, int decimals = 2) { size_t n = print(v, decimals); return n + println(); }
  size_t println(struct tm *time, const char *format = nullptr) { size_t n = print(time, format); return n + println(); }

 protected:
  void setWriteError(int e = 1) { error_ = e; }

 private:
  size_t whole(unsigned long long value, bool minus, int base);
  int error_ = 0;
};
