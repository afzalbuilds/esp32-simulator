#pragma once
#include "WString.h"
class HEXBuilder {
 public:
  static size_t hex2bytes(unsigned char *out, size_t most, const char *text);
  static size_t hex2bytes(unsigned char *out, size_t most, const String &text) { return hex2bytes(out, most, text.c_str()); }
  static String bytes2hex(const unsigned char *data, size_t size);
  static size_t bytes2hex(char *out, size_t most, const unsigned char *data, size_t size);
  static bool isHexString(const char *text, size_t length);
  static bool isHexString(const String &text) { return isHexString(text.c_str(), text.length()); }
};
