// Connections that call a function of the sketch when something happens. ESPAsyncWebServer and some MQTT libraries stand on it.
// The library "Async TCP" talks directly to the network code of the chip, so it cannot work here. This file takes its place:
// the same names, written for this simulator.
#pragma once
#include <functional>
#include <memory>
#include "WiFi.h"
#include "lwip/tcpbase.h"

#define ASYNC_WRITE_FLAG_COPY 0x01
#define ASYNC_WRITE_FLAG_MORE 0x02
class AsyncClient;
typedef std::function<void(void *, AsyncClient *)> AcConnectHandler;
typedef std::function<void(void *, AsyncClient *, size_t size, uint32_t ms)> AcAckHandler;
typedef std::function<void(void *, AsyncClient *, int8_t error)> AcErrorHandler;
typedef std::function<void(void *, AsyncClient *, void *data, size_t size)> AcDataHandler;
typedef std::function<void(void *, AsyncClient *, uint32_t ms)> AcTimeoutHandler;

class AsyncClient {
 public:
  AsyncClient();
  explicit AsyncClient(const NetworkClient &visitor);
  virtual ~AsyncClient();
  AsyncClient(const AsyncClient &) = delete;
  AsyncClient &operator=(const AsyncClient &) = delete;

  bool connect(const char *host, uint16_t port);
  bool connect(const IPAddress &ip, uint16_t port) { return connect(ip.toString().c_str(), port); }
  void close(bool now = false);
  int8_t abort();
  bool free() { return disconnected(); }

  size_t space() const;
  bool canSend() const { return space() > 0; }
  size_t add(const char *data, size_t size, uint8_t flags = ASYNC_WRITE_FLAG_COPY);
  bool send();
  size_t write(const char *data, size_t size, uint8_t flags = ASYNC_WRITE_FLAG_COPY);
  size_t write(const char *text) { return write(text, strlen(text)); }
  size_t ack(size_t size) { return size; }
  void ackLater() {}

  uint8_t state() const;
  bool connecting() const { return state() == SYN_SENT; }
  bool connected() const { return state() == ESTABLISHED; }
  bool disconnecting() const { return state() == FIN_WAIT_1; }
  bool disconnected() const { return state() == CLOSED; }
  bool freeable() const { return disconnected(); }
  uint16_t getMss() const { return 1436; }
  uint32_t getRxTimeout() const;
  void setRxTimeout(uint32_t seconds);
  uint32_t getAckTimeout() const { return ackMs_; }
  void setAckTimeout(uint32_t ms) { ackMs_ = ms; }
  void setNoDelay(bool on) const { noDelay_ = on; }
  bool getNoDelay() { return noDelay_; }
  void setKeepAlive(uint32_t, uint8_t) {}
  uint32_t getRemoteAddress() const { return remoteIP(); }
  uint32_t getLocalAddress() const { return localIP(); }
  uint16_t getRemotePort() const { return remotePort(); }
  uint16_t getLocalPort() const { return localPort(); }
  IPAddress remoteIP() const;
  IPAddress localIP() const;
  uint16_t remotePort() const;
  uint16_t localPort() const;

  void onConnect(AcConnectHandler f, void *arg = nullptr);
  void onDisconnect(AcConnectHandler f, void *arg = nullptr);
  void onAck(AcAckHandler f, void *arg = nullptr);
  void onError(AcErrorHandler f, void *arg = nullptr);
  void onData(AcDataHandler f, void *arg = nullptr);
  void onTimeout(AcTimeoutHandler f, void *arg = nullptr);
  void onPoll(AcConnectHandler f, void *arg = nullptr);
  static const char *errorToString(int8_t error);
  const char *stateToString() const;

  struct State;
  std::shared_ptr<State> simState() const { return s_; }

 private:
  std::shared_ptr<State> s_;
  uint32_t ackMs_ = 5000;
  mutable bool noDelay_ = false;
};

class AsyncServer {
 public:
  explicit AsyncServer(uint16_t port) : server_(port) {}
  AsyncServer(IPAddress, uint16_t port) : server_(port) {}
  ~AsyncServer() { end(); }
  void onClient(AcConnectHandler f, void *arg) { call_ = std::move(f); arg_ = arg; }
  void begin();
  void end();
  void setNoDelay(bool on) { server_.setNoDelay(on); }
  bool getNoDelay() { return server_.getNoDelay(); }
  uint8_t status() const { return open_ ? LISTEN : CLOSED; }
  bool simStep();

 private:
  NetworkServer server_;
  AcConnectHandler call_;
  void *arg_ = nullptr;
  bool open_ = false;
};
