// IPv4 addresses. IPv6 is not simulated.
#pragma once
#include "Print.h"

class IPAddress : public Printable {
 public:
  IPAddress() {}
  IPAddress(uint8_t a, uint8_t b, uint8_t c, uint8_t d) : b_{a, b, c, d} {}
  IPAddress(uint32_t address) { memcpy(b_, &address, 4); }
  IPAddress(const uint8_t *address) { memcpy(b_, address, 4); }
  bool fromString(const char *text);
  bool fromString(const String &text) { return fromString(text.c_str()); }
  String toString() const;
  operator uint32_t() const { uint32_t v; memcpy(&v, b_, 4); return v; }
  bool operator==(const IPAddress &o) const { return memcmp(b_, o.b_, 4) == 0; }
  bool operator!=(const IPAddress &o) const { return !(*this == o); }
  uint8_t operator[](int i) const { return b_[i]; }
  uint8_t &operator[](int i) { return b_[i]; }
  size_t printTo(Print &p) const override { return p.print(toString()); }

 private:
  uint8_t b_[4] = {0, 0, 0, 0};
};
#ifndef INADDR_NONE
#define INADDR_NONE ((uint32_t)0xffffffff)
#endif
