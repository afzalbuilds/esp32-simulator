// The name "something.local". Nobody outside of the simulator can see it: a hint in the page shows the real address.
#pragma once
#include "WiFi.h"
class MDNSResponder {
 public:
  bool begin(const char *name);
  bool begin(const String &name) { return begin(name.c_str()); }
  void end() {}
  void setInstanceName(const String &) {}
  bool addService(const char *, const char *, uint16_t) { return true; }
  bool addService(const String &, const String &, uint16_t) { return true; }
  bool addServiceTxt(const char *, const char *, const char *, const char *) { return true; }
  void addServiceTxt(const String &, const String &, const String &, const String &) {}
  void enableArduino(uint16_t = 3232, bool = false) {}
  void disableArduino() {}
  IPAddress queryHost(const char *, uint32_t timeout = 2000) { delay(timeout); return IPAddress(); }
  IPAddress queryHost(const String &name, uint32_t timeout = 2000) { return queryHost(name.c_str(), timeout); }
  int queryService(const char *, const char *) { delay(3000); return 0; }
  int queryService(const String &, const String &) { return queryService("", ""); }
  String hostname(int) { return String(); }
  IPAddress address(int) { return IPAddress(); }
  IPAddress IP(int) { return IPAddress(); }
  uint16_t port(int) { return 0; }
  int numTxt(int) { return 0; }
  bool hasTxt(int, const char *) { return false; }
  String txt(int, const char *) { return String(); }
};
extern MDNSResponder MDNS;
