#pragma once
#include <memory>
#include <string>
#include "Udp.h"

struct SimPort;   // see src/wifi.cpp
class NetworkUDP : public UDP {
 public:
  ~NetworkUDP() { stop(); }
  uint8_t begin(uint16_t port) override;
  uint8_t begin(IPAddress, uint16_t port) { return begin(port); }
  uint8_t beginMulticast(IPAddress group, uint16_t port);
  int beginMulticastPacket() { return group_ == IPAddress() ? 0 : beginPacket(group_, port_); }
  int beginPacket() { return fromPort_ ? beginPacket(fromIp_, fromPort_) : 0; }
  void clear() { in_.clear(); at_ = 0; }
  void stop() override;
  int beginPacket(IPAddress ip, uint16_t port) override;
  int beginPacket(const char *host, uint16_t port) override;
  int endPacket() override;
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t *data, size_t size) override { out_.append(reinterpret_cast<const char *>(data), size); return size; }
  using Print::write;
  int parsePacket() override;
  int available() override { return static_cast<int>(in_.size() - at_); }
  int read() override { return available() ? static_cast<uint8_t>(in_[at_++]) : -1; }
  int read(unsigned char *out, size_t size) override;
  int read(char *out, size_t size) override { return read(reinterpret_cast<unsigned char *>(out), size); }
  int peek() override { return available() ? static_cast<uint8_t>(in_[at_]) : -1; }
  IPAddress remoteIP() override { return fromIp_; }
  uint16_t remotePort() override { return fromPort_; }

 private:
  int fd_ = -1;
  std::string in_, out_, time_;   // time_: the answer to a question for the time
  size_t at_ = 0;
  std::shared_ptr<SimPort> open_;   // messages of other boards arrive there
  IPAddress toIp_, fromIp_, group_, known_;   // known_: a board or a real device, the last question about it
  uint32_t knownAt_ = 0;
  bool board_ = false;
  uint16_t toPort_ = 0, fromPort_ = 0, port_ = 0;
};
typedef NetworkUDP WiFiUDP;
