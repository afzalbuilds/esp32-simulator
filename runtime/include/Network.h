#pragma once
#include "WiFi.h"
class NetworkManager : public NetworkEvents {
 public:
  bool begin() { return true; }
  int hostByName(const char *host, IPAddress &result) { return WiFi.hostByName(host, result); }
  uint8_t *macAddress(uint8_t *out) { return WiFi.macAddress(out); }
  String macAddress() { return WiFi.macAddress(); }
  bool isOnline() { return WiFi.isConnected(); }
};
extern NetworkManager Network;
