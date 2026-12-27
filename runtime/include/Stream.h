#pragma once
#include "Print.h"

enum LookaheadMode { SKIP_ALL, SKIP_NONE, SKIP_WHITESPACE };
#define NO_IGNORE_CHAR '\x01'

class Stream : public Print {
 public:
  virtual int available() = 0;
  virtual int read() = 0;
  virtual int peek() = 0;
  void setTimeout(unsigned long ms) { timeout_ = ms; }
  unsigned long getTimeout() { return timeout_; }
  bool find(const char *target);
  bool find(const uint8_t *target) { return find(reinterpret_cast<const char *>(target)); }
  bool find(const char *target, size_t length) { return find(String(target, static_cast<unsigned int>(length)).c_str()); }
  bool find(char target) { const char text[2] = {target, 0}; return find(text); }
  bool findUntil(const char *target, const char *end);
  long parseInt(LookaheadMode skip = SKIP_ALL, char ignore = NO_IGNORE_CHAR);
  float parseFloat(LookaheadMode skip = SKIP_ALL, char ignore = NO_IGNORE_CHAR);
  virtual size_t readBytes(char *out, size_t size);
  virtual size_t readBytes(uint8_t *out, size_t size) { return readBytes(reinterpret_cast<char *>(out), size); }
  size_t readBytesUntil(char end, char *out, size_t size);
  size_t readBytesUntil(char end, uint8_t *out, size_t size) { return readBytesUntil(end, reinterpret_cast<char *>(out), size); }
  virtual String readString();
  String readStringUntil(char end);

 protected:
  unsigned long timeout_ = 1000;
  int timedRead();
  int timedPeek();
  std::string number(LookaheadMode skip, char ignore, bool point);
};
