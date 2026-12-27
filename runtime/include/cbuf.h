// A queue of letters with a fixed size.
#pragma once
#include <algorithm>
#include <cstring>
#include <string>

class cbuf {
 public:
  explicit cbuf(size_t size) : most_(size) { s_.reserve(size); }
  size_t resize(size_t size) { if (size >= s_.size()) most_ = size; return most_; }
  size_t resizeAdd(size_t more) { return resize(most_ + more); }
  size_t available() const { return s_.size(); }
  size_t size() { return most_; }
  size_t room() const { return most_ - s_.size(); }
  bool empty() const { return s_.empty(); }
  bool full() const { return !room(); }
  int peek() { return s_.empty() ? -1 : static_cast<unsigned char>(s_[0]); }
  int read() { int c = peek(); remove(1); return c; }
  size_t read(char *out, size_t size) { size_t n = std::min(size, s_.size()); memcpy(out, s_.data(), n); remove(n); return n; }
  size_t write(char c) { return write(&c, 1); }
  size_t write(const char *data, size_t size) { size_t n = std::min(size, room()); s_.append(data, n); return n; }
  void flush() { s_.clear(); }
  size_t remove(size_t size) { s_.erase(0, std::min(size, s_.size())); return s_.size(); }

 private:
  std::string s_;
  size_t most_;
};
