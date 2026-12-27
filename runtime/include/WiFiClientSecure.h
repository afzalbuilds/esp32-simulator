// Encrypted client. The certificate given with setCACert() is really checked, as on the board.
#pragma once
#include "WiFiClient.h"

class NetworkClientSecure : public NetworkClient {
 public:
  NetworkClientSecure() { connectMs_ = 30000; }  // the same limits as on the board
  using NetworkClient::connect;
  int connect(const char *host, uint16_t port) override;
  void setCACert(const char *pem) { ca_ = pem ? pem : ""; insecure_ = bundle_ = false; }
  void setCACertBundle(const uint8_t *, size_t = 0) { ca_.clear(); insecure_ = false; bundle_ = true; }   // all public certificates, from Node.js
  void setInsecure() { ca_.clear(); insecure_ = true; }
  bool verify(const char *fingerprint, const char *host);
  void setCertificate(const char *pem) { certificate_ = pem ? pem : ""; }   // for servers that want to see who the board is
  void setPrivateKey(const char *pem) { key_ = pem ? pem : ""; }
  void setHandshakeTimeout(unsigned long seconds) { handshakeMs_ = seconds * 1000; }
  int lastError(char *out, size_t size);

 protected:
  std::string request(const char *host, uint16_t port) override;

 private:
  unsigned long handshakeMs_ = 120000;
  std::string ca_, certificate_, key_;
  bool insecure_ = false, bundle_ = false;
};
typedef NetworkClientSecure WiFiClientSecure;
