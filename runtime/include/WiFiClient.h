// TCP client. The connection is made by the server of the simulator, so that Wi-Fi and internet can be switched off there.
#pragma once
#include <memory>
#include "Client.h"

class NetworkClient : public Client {
 public:
  int connect(IPAddress ip, uint16_t port) override { return connect(ip.toString().c_str(), port); }
  int connect(const char *host, uint16_t port) override;
  int connect(IPAddress ip, uint16_t port, int32_t timeoutMs) { connectMs_ = timeoutMs; return connect(ip, port); }
  int connect(const char *host, uint16_t port, int32_t timeoutMs) { connectMs_ = timeoutMs; return connect(host, port); }
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t *data, size_t size) override;
  using Print::write;
  int available() override;
  int read() override;
  int read(uint8_t *out, size_t size) override;
  int peek() override;
  void flush() override {}
  void clear() { while (available()) read(); }
  void stop() override;
  uint8_t connected() override;
  operator bool() override { return connected(); }
  int setNoDelay(bool) { return 1; }
  void setConnectionTimeout(uint32_t ms) { connectMs_ = ms; }

 protected:
  virtual std::string request(const char *host, uint16_t port);
  int32_t connectMs_ = 10000;

 private:
  struct Socket { int fd; explicit Socket(int f) : fd(f) {} ~Socket(); Socket(const Socket &) = delete; Socket &operator=(const Socket &) = delete; };
  std::shared_ptr<Socket> socket_;
};
typedef NetworkClient WiFiClient;
