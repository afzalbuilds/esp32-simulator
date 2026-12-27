// Some bytes that stay. They are kept with the saved settings: a new board has 255 everywhere, and only commit() saves.
#pragma once
#include <cstring>
#include "Arduino.h"

class EEPROMClass {
 public:
  explicit EEPROMClass(const char *name = "eeprom") : name_(name) {}
  ~EEPROMClass() { delete[] data_; }
  bool begin(size_t size);
  void end();
  bool commit();
  bool isDirty() { return dirty_; }
  uint16_t length() { return static_cast<uint16_t>(size_); }
  uint8_t *getDataPtr() { dirty_ = true; return data_; }

  uint8_t read(int address) { return good(address, 1) ? data_[address] : 0; }
  void write(int address, uint8_t value) { if (good(address, 1) && data_[address] != value) { data_[address] = value; dirty_ = true; } }
  void update(int address, uint8_t value) { write(address, value); }
  template <typename T> T &get(int address, T &value) { if (good(address, sizeof(T))) memcpy(reinterpret_cast<uint8_t *>(&value), data_ + address, sizeof(T)); return value; }
  template <typename T> const T &put(int address, const T &value) { writeBytes(address, &value, sizeof(T)); return value; }
  template <typename T> T readAll(int address, T &value) { return get(address, value); }
  template <typename T> size_t writeAll(int address, const T &value) { return writeBytes(address, &value, sizeof(T)); }

  uint8_t readByte(int a) { return as<uint8_t>(a); }
  int8_t readChar(int a) { return as<int8_t>(a); }
  uint8_t readUChar(int a) { return as<uint8_t>(a); }
  int16_t readShort(int a) { return as<int16_t>(a); }
  uint16_t readUShort(int a) { return as<uint16_t>(a); }
  int32_t readInt(int a) { return as<int32_t>(a); }
  uint32_t readUInt(int a) { return as<uint32_t>(a); }
  int32_t readLong(int a) { return as<int32_t>(a); }
  uint32_t readULong(int a) { return as<uint32_t>(a); }
  int64_t readLong64(int a) { return as<int64_t>(a); }
  uint64_t readULong64(int a) { return as<uint64_t>(a); }
  float readFloat(int a) { return as<float>(a); }
  double readDouble(int a) { return as<double>(a); }
  bool readBool(int a) { return readByte(a) == 1; }
  size_t readBytes(int address, void *out, size_t size) { if (!good(address, size)) return 0; memcpy(out, data_ + address, size); return size; }
  size_t readString(int address, char *out, size_t size);
  String readString(int address);

  size_t writeByte(int a, uint8_t v) { return writeAll(a, v); }
  size_t writeChar(int a, int8_t v) { return writeAll(a, v); }
  size_t writeUChar(int a, uint8_t v) { return writeAll(a, v); }
  size_t writeShort(int a, int16_t v) { return writeAll(a, v); }
  size_t writeUShort(int a, uint16_t v) { return writeAll(a, v); }
  size_t writeInt(int a, int32_t v) { return writeAll(a, v); }
  size_t writeUInt(int a, uint32_t v) { return writeAll(a, v); }
  size_t writeLong(int a, int32_t v) { return writeAll(a, v); }
  size_t writeULong(int a, uint32_t v) { return writeAll(a, v); }
  size_t writeLong64(int a, int64_t v) { return writeAll(a, v); }
  size_t writeULong64(int a, uint64_t v) { return writeAll(a, v); }
  size_t writeFloat(int a, float v) { return writeAll(a, v); }
  size_t writeDouble(int a, double v) { return writeAll(a, v); }
  size_t writeBool(int a, bool v) { return writeByte(a, v ? 1 : 0); }
  size_t writeString(int address, const char *text) { size_t n = strlen(text); return writeBytes(address, text, n + 1) ? n : 0; }
  size_t writeString(int address, const String &text) { return writeString(address, text.c_str()); }
  size_t writeBytes(int address, const void *data, size_t size) { if (!good(address, size)) return 0; if (memcmp(data_ + address, data, size)) { memcpy(data_ + address, data, size); dirty_ = true; } return size; }

 private:
  std::string name_;
  uint8_t *data_ = nullptr;
  size_t size_ = 0;
  bool dirty_ = false;
  bool good(int address, size_t size);
  template <typename T> T as(int address) { T v = T(); return get(address, v); }
};
extern EEPROMClass EEPROM;
