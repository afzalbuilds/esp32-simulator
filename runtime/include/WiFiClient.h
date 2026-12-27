// TCP client. The connection is made by the server of the simulator, so that Wi-Fi and internet can be switched off there.
#pragma once
#include <memory>
#include "Client.h"

class NetworkClient : public Client {
 public:
  NetworkClient() {}
  explicit NetworkClient(int socket);   // a visitor of a server in the sketch
  int connect(IPAddress ip, uint16_t port) override { return connect(ip.toString().c_str(), port); }
  int connect(const char *host, uint16_t port) override;
  int connect(IPAddress ip, uint16_t port, int32_t timeoutMs) { connectMs_ = timeoutMs; return connect(ip, port); }
  int connect(const char *host, uint16_t port, int32_t timeoutMs) { connectMs_ = timeoutMs; return connect(host, port); }
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t *data, size_t size) override;
  size_t write(Stream &from);
  size_t write_P(const char *data, size_t size) { return write(reinterpret_cast<const uint8_t *>(data), size); }
  using Print::write;
  int available() override;
  int read() override;
  int read(uint8_t *out, size_t size) override;
  size_t readBytes(char *out, size_t size) override;
  size_t readBytes(uint8_t *out, size_t size) override { return readBytes(reinterpret_cast<char *>(out), size); }
  int peek() override;
  void flush() override {}
  void clear() { while (available()) read(); }
  void stop() override;
  uint8_t connected() override;
  operator bool() override { return connected(); }
  bool operator==(const NetworkClient &o) const { return socket_ == o.socket_; }
  bool operator!=(const NetworkClient &o) const { return !(*this == o); }
  int setNoDelay(bool on) { noDelay_ = on; return 1; }
  bool getNoDelay() { return noDelay_; }
  void setConnectionTimeout(uint32_t ms) { connectMs_ = static_cast<int32_t>(ms); }
  int fd() const;
  IPAddress remoteIP() const;
  uint16_t remotePort() const;
  IPAddress localIP() const;
  uint16_t localPort() const;
  void simFrom(IPAddress ip, uint16_t port) { if (socket_) { socket_->ip = ip; socket_->port = port; } }

 protected:
  virtual std::string request(const char *host, uint16_t port);
  int32_t connectMs_ = 10000;

 private:
  struct Socket { int fd; IPAddress ip; uint16_t port = 0; explicit Socket(int f) : fd(f) {} ~Socket(); Socket(const Socket &) = delete; Socket &operator=(const Socket &) = delete; };
  std::shared_ptr<Socket> socket_;
  bool noDelay_ = false;
};
typedef NetworkClient WiFiClient;
