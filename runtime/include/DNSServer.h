// Tells a phone in the own network of the board where names are. With "*", all names lead to the board, and the phone opens its page by itself.
// It answers by itself, so processNextRequest() has nothing to do, as in the ESP32 package 3.x.
#pragma once
#include "WiFi.h"
enum class DNSReplyCode : uint16_t { NoError = 0, FormError = 1, ServerFailure = 2, NonExistentDomain = 3, NotImplemented = 4, Refused = 5, YXDomain = 6, YXRRSet = 7, NXRRSet = 8 };
class DNSServer {
 public:
  DNSServer() {}
  explicit DNSServer(const String &name) : name_(name) {}
  ~DNSServer() { stop(); }
  DNSServer(const DNSServer &) = delete;
  DNSServer &operator=(const DNSServer &) = delete;
  void processNextRequest() {}
  void setErrorReplyCode(const DNSReplyCode &code) { code_ = code; }
  void setTTL(const uint32_t &seconds) { ttl_ = seconds; }
  bool start();
  bool start(uint16_t port, const String &name, const IPAddress &ip);
  void stop();
  bool isCaptive() const { return name_.isEmpty(); }
  bool isUp() { return up_; }
  std::string simAnswer(const std::string &question) const;   // the bytes of the messages
  bool simAt(uint16_t port) const { return up_ && port_ == port; }
 private:
  bool open();
  bool up_ = false;
  uint16_t port_ = 53;
  uint32_t ttl_ = 60;
  DNSReplyCode code_ = DNSReplyCode::NonExistentDomain;
  String name_;
  IPAddress ip_;
};
