// Saved settings. They survive a restart and a new upload. "Erase flash" in the page removes them.
#pragma once
#include <cmath>
#include <map>
#include <string>
#include "WString.h"

typedef enum { PT_I8, PT_U8, PT_I16, PT_U16, PT_I32, PT_U32, PT_I64, PT_U64, PT_STR, PT_BLOB, PT_INVALID } PreferenceType;

class Preferences {
 public:
  ~Preferences() { end(); }
  bool begin(const char *name, bool readOnly = false, const char *partition = nullptr);
  void end();
  bool clear();
  bool remove(const char *key);
  bool isKey(const char *key);
  size_t freeEntries();
  PreferenceType getType(const char *key);

  size_t putChar(const char *k, int8_t v) { return put(k, PT_I8, &v, 1); }
  size_t putUChar(const char *k, uint8_t v) { return put(k, PT_U8, &v, 1); }
  size_t putShort(const char *k, int16_t v) { return put(k, PT_I16, &v, 2); }
  size_t putUShort(const char *k, uint16_t v) { return put(k, PT_U16, &v, 2); }
  size_t putInt(const char *k, int32_t v) { return put(k, PT_I32, &v, 4); }
  size_t putUInt(const char *k, uint32_t v) { return put(k, PT_U32, &v, 4); }
  size_t putLong(const char *k, int32_t v) { return putInt(k, v); }
  size_t putULong(const char *k, uint32_t v) { return putUInt(k, v); }
  size_t putLong64(const char *k, int64_t v) { return put(k, PT_I64, &v, 8); }
  size_t putULong64(const char *k, uint64_t v) { return put(k, PT_U64, &v, 8); }
  size_t putFloat(const char *k, float v) { return put(k, PT_BLOB, &v, 4); }
  size_t putDouble(const char *k, double v) { return put(k, PT_BLOB, &v, 8); }
  size_t putBool(const char *k, bool v) { return putUChar(k, v); }
  size_t putString(const char *k, const char *v) { return put(k, PT_STR, v, strlen(v)); }
  size_t putString(const char *k, const String &v) { return put(k, PT_STR, v.c_str(), v.length()); }
  size_t putBytes(const char *k, const void *v, size_t size) { return put(k, PT_BLOB, v, size); }

  int8_t getChar(const char *k, int8_t d = 0) { return get(k, PT_I8, d); }
  uint8_t getUChar(const char *k, uint8_t d = 0) { return get(k, PT_U8, d); }
  int16_t getShort(const char *k, int16_t d = 0) { return get(k, PT_I16, d); }
  uint16_t getUShort(const char *k, uint16_t d = 0) { return get(k, PT_U16, d); }
  int32_t getInt(const char *k, int32_t d = 0) { return get(k, PT_I32, d); }
  uint32_t getUInt(const char *k, uint32_t d = 0) { return get(k, PT_U32, d); }
  int32_t getLong(const char *k, int32_t d = 0) { return getInt(k, d); }
  uint32_t getULong(const char *k, uint32_t d = 0) { return getUInt(k, d); }
  int64_t getLong64(const char *k, int64_t d = 0) { return get(k, PT_I64, d); }
  uint64_t getULong64(const char *k, uint64_t d = 0) { return get(k, PT_U64, d); }
  float getFloat(const char *k, float d = NAN) { return get(k, PT_BLOB, d); }
  double getDouble(const char *k, double d = NAN) { return get(k, PT_BLOB, d); }
  bool getBool(const char *k, bool d = false) { return getUChar(k, d); }
  String getString(const char *k, const String &d = String());
  size_t getString(const char *k, char *out, size_t size);
  size_t getStringLength(const char *k);   // with the 0 at the end
  size_t getBytesLength(const char *k);
  size_t getBytes(const char *k, void *out, size_t size);

 private:
  std::string space_;
  bool open_ = false, readOnly_ = false;
  size_t put(const char *key, PreferenceType type, const void *data, size_t size);
  const std::string *find(const char *key, PreferenceType type);
  template <typename T> T get(const char *key, PreferenceType type, T fallback) {
    const std::string *v = find(key, type);
    if (v && v->size() == sizeof(T)) memcpy(&fallback, v->data(), sizeof(T));
    return fallback;
  }
};
