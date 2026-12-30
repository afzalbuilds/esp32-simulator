// The computer sends a new sketch to the board over Wi-Fi. In the Arduino IDE the board is then a network port. Here it is the button "…",
// then "Send the sketch over Wi-Fi". See server/ota.mjs for the other side.
#pragma once
#include <functional>
#include "ESPmDNS.h"
#include "Update.h"
#include "WiFi.h"
#include "WiFiUdp.h"
typedef enum { OTA_IDLE, OTA_WAITAUTH, OTA_RUNUPDATE } ota_state_t;
typedef enum { OTA_AUTH_ERROR, OTA_BEGIN_ERROR, OTA_CONNECT_ERROR, OTA_RECEIVE_ERROR, OTA_END_ERROR } ota_error_t;
class ArduinoOTAClass {
 public:
  typedef std::function<void(void)> THandlerFunction;
  typedef std::function<void(ota_error_t)> THandlerFunction_Error;
  typedef std::function<void(unsigned int, unsigned int)> THandlerFunction_Progress;
  ArduinoOTAClass(UpdateClass *updater = &Update) : updater_(updater) {}
  ArduinoOTAClass &setPort(uint16_t port) { if (!on_ && !port_) port_ = port; return *this; }
  ArduinoOTAClass &setHostname(const char *name) { if (!on_ && !name_.length() && name) name_ = name; return *this; }
  String getHostname() { return name_; }
  ArduinoOTAClass &setPassword(const char *password);
  ArduinoOTAClass &setPasswordHash(const char *hash);
  ArduinoOTAClass &setPartitionLabel(const char *label) { label_ = label ? label : ""; return *this; }
  String getPartitionLabel() { return label_; }
  ArduinoOTAClass &setUpdaterInstance(UpdateClass *updater) { updater_ = updater; return *this; }
  ArduinoOTAClass &setRebootOnSuccess(bool on) { restart_ = on; return *this; }
  ArduinoOTAClass &setMdnsEnabled(bool on) { mdns_ = on; return *this; }
  ArduinoOTAClass &onStart(THandlerFunction fn) { start_ = fn; return *this; }
  ArduinoOTAClass &onEnd(THandlerFunction fn) { end_ = fn; return *this; }
  ArduinoOTAClass &onError(THandlerFunction_Error fn) { problem_ = fn; return *this; }
  ArduinoOTAClass &onProgress(THandlerFunction_Progress fn) { progress_ = fn; return *this; }
  void begin();
  void end();
  void handle();
  int getCommand() { return command_; }
  void setTimeout(int ms) { timeout_ = ms; }

 private:
  void message();
  void answer(const String &text);
  void take();
  void fail(ota_error_t e) { if (problem_) problem_(e); }
  UpdateClass *updater_;
  NetworkUDP udp_;
  String name_, password_, label_, nonce_, md5_;
  uint16_t port_ = 0, toPort_ = 0;
  IPAddress to_;
  int command_ = 0, timeout_ = 1000;
  size_t size_ = 0;
  bool on_ = false, restart_ = true, mdns_ = true;
  ota_state_t state_ = OTA_IDLE;
  THandlerFunction start_, end_;
  THandlerFunction_Error problem_;
  THandlerFunction_Progress progress_;
};
extern ArduinoOTAClass ArduinoOTA;
