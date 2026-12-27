// Several networks. run() takes the best one that is there.
#pragma once
#include <vector>
#include "WiFi.h"
class WiFiMulti {
 public:
  bool addAP(const char *ssid, const char *password = nullptr) { if (!ssid || !*ssid || strlen(ssid) > 31) return false; list_.push_back({ssid, password ? password : ""}); return true; }
  uint8_t run(uint32_t timeout = 5000, bool scanHidden = false);
  void APlistClean() { list_.clear(); }
  void setStrictMode(bool) {}
  void setAllowOpenAP(bool) {}
 private:
  struct Entry { String ssid, password; };
  std::vector<Entry> list_;
};
