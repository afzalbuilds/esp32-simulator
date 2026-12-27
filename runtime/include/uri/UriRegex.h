#pragma once
#include <regex>
#include "../Uri.h"
/** A regular expression. The parts in round brackets are in server.pathArg(). */
class UriRegex : public Uri {
 public:
  explicit UriRegex(const char *uri) : Uri(uri) {}
  explicit UriRegex(const String &uri) : Uri(uri) {}
  Uri *clone() const override { return new UriRegex(_uri); }
  void initPathArgs(std::vector<String> &found) override { found.assign(std::regex(_uri.c_str()).mark_count(), String()); }
  bool canHandle(const String &uri, std::vector<String> &found) override {
    std::cmatch m;
    if (!std::regex_match(uri.c_str(), m, std::regex(_uri.c_str()))) return false;
    for (size_t i = 0; i < found.size() && i + 1 < m.size(); i++) found[i] = String(m[i + 1].str());
    return true;
  }
};
