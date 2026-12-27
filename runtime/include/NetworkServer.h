// TCP server. The page of the simulator shows its address on this computer.
#pragma once
#include "NetworkClient.h"

class NetworkServer {
 public:
  explicit NetworkServer(uint16_t port = 80, uint8_t = 4) : port_(port) {}
  NetworkServer(const IPAddress &, uint16_t port = 80, uint8_t = 4) : port_(port) {}
  ~NetworkServer() { end(); }
  void begin(uint16_t port = 0);
  void begin(uint16_t port, int) { begin(port); }
  NetworkClient accept();
  NetworkClient available() { return accept(); }
  bool hasClient();
  void end();
  void close() { end(); }
  void stop() { end(); }
  void setNoDelay(bool on) { noDelay_ = on; }
  bool getNoDelay() { return noDelay_; }
  int setTimeout(uint32_t) { return 0; }
  operator bool() { return open_; }

 private:
  uint16_t port_;
  bool open_ = false, noDelay_ = false;
};
typedef NetworkServer WiFiServer;
