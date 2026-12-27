#pragma once
#include "Stream.h"
/** Text that can be written and read like Serial. */
class StreamString : public Stream, public String {
 public:
  size_t write(const uint8_t *data, size_t size) override { concat(data, static_cast<unsigned int>(size)); return size; }
  size_t write(uint8_t c) override { return write(&c, 1); }
  using Print::write;
  int available() override { return static_cast<int>(length()); }
  int read() override { int c = peek(); if (c >= 0) remove(0, 1); return c; }
  int peek() override { return length() ? static_cast<uint8_t>(charAt(0)) : -1; }
  void flush() override {}
};
