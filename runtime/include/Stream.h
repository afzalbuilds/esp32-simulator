#pragma once
#include "Print.h"

class Stream : public Print {
 public:
  virtual int available() = 0;
  virtual int read() = 0;
  virtual int peek() = 0;
  void setTimeout(unsigned long ms) { timeout_ = ms; }
  unsigned long getTimeout() { return timeout_; }
  bool find(const char *target);
  bool findUntil(const char *target, const char *end);
  long parseInt();
  float parseFloat();
  virtual size_t readBytes(char *out, size_t size);
  virtual size_t readBytes(uint8_t *out, size_t size) { return readBytes(reinterpret_cast<char *>(out), size); }
  size_t readBytesUntil(char end, char *out, size_t size);
  virtual String readString();
  String readStringUntil(char end);

 protected:
  unsigned long timeout_ = 1000;
  int timedRead();
  int timedPeek();
};
