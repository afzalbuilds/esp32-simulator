// Checksums. add() may be called many times. calculate() ends it.
#pragma once
#include <memory>
#include "HEXBuilder.h"
#include "Stream.h"
#include "WString.h"
class SimHash;   // see src/hash.cpp
class HashBuilder : public HEXBuilder {
 public:
  virtual ~HashBuilder();
  virtual void begin();
  virtual void add(const uint8_t *data, size_t size);
  void add(const char *text) { add(reinterpret_cast<const uint8_t *>(text), strlen(text)); }
  void add(char *text) { add(static_cast<const char *>(text)); }
  void add(const String &text) { add(reinterpret_cast<const uint8_t *>(text.c_str()), text.length()); }
  void addHexString(const char *text);
  void addHexString(const String &text) { addHexString(text.c_str()); }
  virtual bool addStream(Stream &stream, size_t most);
  virtual void calculate();
  virtual void getBytes(uint8_t *out);
  virtual void getChars(char *out);
  virtual String toString();
  virtual size_t getHashSize() const { return size_; }
 protected:
  HashBuilder(int kind, size_t size) : kind_(kind), size_(size) { begin(); }
 private:
  int kind_;
  size_t size_;
  uint8_t result_[32] = {};
  std::shared_ptr<SimHash> state_;
};
