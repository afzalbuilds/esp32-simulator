// Arduino's String class, written on top of std::string.
#pragma once
#include <cstdint>
#include <cstdlib>
#include <cstring>
#include <string>
#include <type_traits>

class __FlashStringHelper;
#define F(text) (reinterpret_cast<const __FlashStringHelper *>(text))
#define FPSTR(text) (reinterpret_cast<const __FlashStringHelper *>(text))

class String {
 public:
  String() {}
  String(const char *text) : s_(text ? text : ""), none_(!text) {}
  String(const char *text, unsigned int length) : s_(text ? std::string(text, length) : std::string()) {}
  String(const uint8_t *text, unsigned int length) : String(reinterpret_cast<const char *>(text), length) {}
  String(const __FlashStringHelper *text) : String(reinterpret_cast<const char *>(text)) {}
  String(const std::string &text) : s_(text) {}
  String(const String &) = default;
  String(String &&) = default;
  explicit String(char c) : s_(1, c) {}
  explicit String(unsigned char value, unsigned char base = 10) : s_(number(value, base)) {}
  explicit String(int value, unsigned char base = 10) : s_(number(value, base)) {}
  explicit String(unsigned int value, unsigned char base = 10) : s_(number(value, base)) {}
  explicit String(long value, unsigned char base = 10) : s_(number(value, base)) {}
  explicit String(unsigned long value, unsigned char base = 10) : s_(number(value, base)) {}
  explicit String(long long value, unsigned char base = 10) : s_(number(value, base)) {}
  explicit String(unsigned long long value, unsigned char base = 10) : s_(number(value, base)) {}
  explicit String(float value, unsigned int decimals = 2) : s_(decimal(value, decimals)) {}
  explicit String(double value, unsigned int decimals = 2) : s_(decimal(value, decimals)) {}

  String &operator=(const String &) = default;
  String &operator=(String &&) = default;
  String &operator=(const char *text) { s_ = text ? text : ""; none_ = !text; return *this; }
  String &operator=(const __FlashStringHelper *text) { return *this = reinterpret_cast<const char *>(text); }

  bool concat(const String &t) { s_ += t.s_; return true; }
  bool concat(const char *t) { if (t) s_ += t; return t != nullptr; }
  bool concat(const char *t, unsigned int n) { if (t) s_.append(t, n); return t != nullptr; }
  bool concat(const uint8_t *t, unsigned int n) { return concat(reinterpret_cast<const char *>(t), n); }
  bool concat(const __FlashStringHelper *t) { return concat(reinterpret_cast<const char *>(t)); }
  bool concat(char c) { s_ += c; return true; }
  template <typename T> bool concat(T value) { return concat(String(value)); }
  template <typename T> String &operator+=(const T &value) { concat(value); return *this; }

  unsigned int length() const { return static_cast<unsigned int>(s_.size()); }
  bool isEmpty() const { return s_.empty(); }
  void clear() { s_.clear(); }
  bool reserve(unsigned int size) { s_.reserve(size); return true; }
  const char *c_str() const { return s_.c_str(); }
  char *begin() { return &s_[0]; }
  char *end() { return begin() + length(); }
  const char *begin() const { return c_str(); }
  const char *end() const { return c_str() + length(); }
  explicit operator bool() const { return !none_ || !s_.empty(); }   // false after String(nullptr)

  int compareTo(const String &t) const {   // the distance between the first letters that are not the same, as strcmp() on the board
    const char *a = c_str(), *b = t.c_str();
    while (*a && *a == *b) { a++; b++; }
    return static_cast<unsigned char>(*a) - static_cast<unsigned char>(*b);
  }
  bool equals(const String &t) const { return s_ == t.s_; }
  bool equals(const char *t) const { return s_ == (t ? t : ""); }
  bool equalsIgnoreCase(const String &t) const { return strcasecmp(c_str(), t.c_str()) == 0; }
  bool operator==(const String &t) const { return equals(t); }
  bool operator==(const char *t) const { return equals(t); }
  bool operator!=(const String &t) const { return !equals(t); }
  bool operator!=(const char *t) const { return !equals(t); }
  bool operator<(const String &t) const { return s_ < t.s_; }
  bool operator>(const String &t) const { return s_ > t.s_; }
  bool operator<=(const String &t) const { return s_ <= t.s_; }
  bool operator>=(const String &t) const { return s_ >= t.s_; }
  bool startsWith(const String &t) const { return startsWith(t, 0); }
  bool startsWith(const String &t, unsigned int from) const { return from <= length() && s_.compare(from, t.length(), t.s_) == 0; }
  bool endsWith(const String &t) const { return length() >= t.length() && s_.compare(length() - t.length(), t.length(), t.s_) == 0; }

  char charAt(unsigned int i) const { return i < length() ? s_[i] : 0; }
  void setCharAt(unsigned int i, char c) { if (i < length()) s_[i] = c; }
  char operator[](unsigned int i) const { return charAt(i); }
  char &operator[](unsigned int i) { static char none; none = 0; return i < length() ? s_[i] : none; }
  void getBytes(unsigned char *out, unsigned int size, unsigned int from = 0) const {
    if (!out || !size) return;
    unsigned int n = from < length() ? length() - from : 0;
    if (n > size - 1) n = size - 1;
    if (n) memcpy(out, s_.data() + from, n);
    out[n] = 0;
  }
  void toCharArray(char *out, unsigned int size, unsigned int from = 0) const { getBytes(reinterpret_cast<unsigned char *>(out), size, from); }

  int indexOf(char c, unsigned int from = 0) const { return found(s_.find(c, from)); }
  int indexOf(const String &t, unsigned int from = 0) const { return found(s_.find(t.s_, from)); }
  int lastIndexOf(char c) const { return found(s_.rfind(c)); }
  int lastIndexOf(char c, unsigned int from) const { return found(s_.rfind(c, from)); }
  int lastIndexOf(const String &t) const { return t.isEmpty() ? -1 : found(s_.rfind(t.s_)); }
  int lastIndexOf(const String &t, unsigned int from) const { return t.isEmpty() ? -1 : found(s_.rfind(t.s_, from)); }
  String substring(unsigned int from) const { return substring(from, length()); }
  String substring(unsigned int from, unsigned int to) const {
    if (from > to) { unsigned int swap = from; from = to; to = swap; }
    if (from >= length()) return String();
    return String(s_.substr(from, to - from));
  }

  void replace(char a, char b) { for (char &c : s_) if (c == a) c = b; }
  void replace(const String &a, const String &b) {
    if (a.isEmpty()) return;
    for (size_t at = 0; (at = s_.find(a.s_, at)) != std::string::npos; at += b.s_.size()) s_.replace(at, a.s_.size(), b.s_);
  }
  void remove(unsigned int index) { if (index < length()) s_.erase(index); }
  void remove(unsigned int index, unsigned int count) { if (index < length()) s_.erase(index, count); }
  void toLowerCase() { for (char &c : s_) if (c >= 'A' && c <= 'Z') c += 32; }
  void toUpperCase() { for (char &c : s_) if (c >= 'a' && c <= 'z') c -= 32; }
  void trim() {
    const char *space = " \t\r\n\v\f";
    size_t a = s_.find_first_not_of(space);
    if (a == std::string::npos) { s_.clear(); return; }
    s_ = s_.substr(a, s_.find_last_not_of(space) - a + 1);
  }
  long toInt() const { long long v = strtoll(c_str(), nullptr, 10); return static_cast<long>(v > INT32_MAX ? INT32_MAX : v < INT32_MIN ? INT32_MIN : v); }   // too big: the biggest number, as on the board
  float toFloat() const { return static_cast<float>(atof(c_str())); }
  double toDouble() const { return atof(c_str()); }

 private:
  std::string s_;
  bool none_ = false;
  static int found(size_t at) { return at == std::string::npos ? -1 : static_cast<int>(at); }
  static std::string decimal(double value, unsigned int decimals);
  template <typename T> static std::string number(T value, unsigned char base) {
    if (base < 2 || base > 36) base = 10;
    // As on the board: an int has a minus only in base 10 and else shows its 32 bits. A long and a long long always have it.
    bool minus = value < 0 && (base == 10 || !std::is_same<T, int>::value);
    unsigned long long v = minus ? 0ULL - static_cast<unsigned long long>(value)
                         : (value < 0 && sizeof(T) <= 8 ? static_cast<uint32_t>(value) : static_cast<unsigned long long>(value));
    std::string out;
    do { int d = static_cast<int>(v % base); out.insert(out.begin(), static_cast<char>(d < 10 ? '0' + d : 'a' + d - 10)); v /= base; } while (v);
    return minus ? "-" + out : out;
  }
};

typedef String StringSumHelper;
inline const String emptyString;
inline String operator+(const String &a, const String &b) { String r(a); r.concat(b); return r; }
inline String operator+(const String &a, const char *b) { String r(a); r.concat(b); return r; }
inline String operator+(const char *a, const String &b) { String r(a); r.concat(b); return r; }
inline String operator+(const String &a, const __FlashStringHelper *b) { String r(a); r.concat(b); return r; }
template <typename T> inline String operator+(const String &a, const T &b) { String r(a); r.concat(b); return r; }
template <typename T, typename = typename std::enable_if<std::is_arithmetic<T>::value>::type> inline String operator+(T a, const String &b) { String r(a); r.concat(b); return r; }   // 'x' + text, 5 + text
inline bool operator==(const char *a, const String &b) { return b == a; }
inline bool operator!=(const char *a, const String &b) { return b != a; }
