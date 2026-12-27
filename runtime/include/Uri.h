// The address that a function of the web server answers. See also uri/UriBraces.h, uri/UriGlob.h and uri/UriRegex.h.
#pragma once
#include <vector>
#include "Arduino.h"
class Uri {
 public:
  Uri(const char *uri) : _uri(uri) {}
  Uri(const String &uri) : _uri(uri) {}
  Uri(const __FlashStringHelper *uri) : _uri(uri) {}
  virtual ~Uri() {}
  virtual Uri *clone() const { return new Uri(_uri); }
  virtual void initPathArgs(std::vector<String> &) {}
  virtual bool canHandle(const String &uri, std::vector<String> &) { return _uri == uri; }
 protected:
  const String _uri;
};
