// Sends every name to the board, so that a phone opens the page by itself. The browser on this computer is not in that network, so nobody asks here.
#pragma once
#include "WiFi.h"
enum class DNSReplyCode : uint16_t { NoError = 0, FormError, ServerFailure, NonExistentDomain, NotImplemented, Refused, YXDomain, YXRRSet, NXRRSet };
class DNSServer {
 public:
  DNSServer() {}
  explicit DNSServer(const String &) {}
  void processNextRequest() {}
  void setErrorReplyCode(const DNSReplyCode &) {}
  void setTTL(const uint32_t &) {}
  bool start() { return start(53, "*", IPAddress(192, 168, 4, 1)); }
  bool start(uint16_t port, const String &name, const IPAddress &ip);
  void stop() { up_ = false; }
  bool isCaptive() const { return true; }
  bool isUp() const { return up_; }
 private:
  bool up_ = false;
};
