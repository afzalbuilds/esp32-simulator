// Updates from the Arduino IDE over Wi-Fi are not simulated: the button Run is the upload. The rest of the sketch works.
#pragma once
#include <functional>
#include "Update.h"
#include "WiFi.h"
typedef enum { OTA_AUTH_ERROR, OTA_BEGIN_ERROR, OTA_CONNECT_ERROR, OTA_RECEIVE_ERROR, OTA_END_ERROR } ota_error_t;
class ArduinoOTAClass {
 public:
  typedef std::function<void(void)> THandlerFunction;
  typedef std::function<void(ota_error_t)> THandlerFunction_Error;
  typedef std::function<void(unsigned int, unsigned int)> THandlerFunction_Progress;
  ArduinoOTAClass &setPort(uint16_t) { return *this; }
  ArduinoOTAClass &setHostname(const char *) { return *this; }
  String getHostname() { return WiFi.getHostname(); }
  ArduinoOTAClass &setPassword(const char *) { return *this; }
  ArduinoOTAClass &setPasswordHash(const char *) { return *this; }
  ArduinoOTAClass &setRebootOnSuccess(bool) { return *this; }
  ArduinoOTAClass &setMdnsEnabled(bool) { return *this; }
  ArduinoOTAClass &onStart(THandlerFunction) { return *this; }
  ArduinoOTAClass &onEnd(THandlerFunction) { return *this; }
  ArduinoOTAClass &onError(THandlerFunction_Error) { return *this; }
  ArduinoOTAClass &onProgress(THandlerFunction_Progress) { return *this; }
  void begin();
  void end() {}
  void handle() {}
  int getCommand() { return U_FLASH; }
};
extern ArduinoOTAClass ArduinoOTA;
