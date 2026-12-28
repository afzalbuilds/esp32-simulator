// The name of the board in the network, for example "esp32.local". The boards in the other windows see it, and the phone of the page.
#pragma once
#include <vector>
#include "WiFi.h"
class MDNSResponder {
 public:
  bool begin(const char *name) { return begin(String(name ? name : "")); }
  bool begin(const String &name);
  void end();
  void setInstanceName(String name);
  void setInstanceName(const char *name) { setInstanceName(String(name)); }
  bool addService(const char *service, const char *protocol, uint16_t port);
  bool addService(String service, String protocol, uint16_t port) { return addService(service.c_str(), protocol.c_str(), port); }
  bool addServiceTxt(char *service, char *protocol, char *key, char *value) { return note(service, protocol, key, value); }
  void addServiceTxt(const char *service, const char *protocol, const char *key, const char *value) { note(service, protocol, key, value); }
  void addServiceTxt(String service, String protocol, String key, String value) { note(service.c_str(), protocol.c_str(), key.c_str(), value.c_str()); }
  void enableArduino(uint16_t port = 3232, bool password = false);
  void disableArduino();
  /** The address of another board, or 0.0.0.0. Without ".local". */
  IPAddress queryHost(const char *name, uint32_t timeout = 2000);
  IPAddress queryHost(String name, uint32_t timeout = 2000) { return queryHost(name.c_str(), timeout); }
  /** Which boards have this service? It always takes three seconds. */
  int queryService(const char *service, const char *protocol);
  int queryService(String service, String protocol) { return queryService(service.c_str(), protocol.c_str()); }
  String hostname(int i) { return at(i).host; }
  String instanceName(int i) { return at(i).name; }
  IPAddress address(int i) { return at(i).ip; }
  uint16_t port(int i) { return at(i).port; }
  int numTxt(int i) { return static_cast<int>(at(i).text.size()); }
  bool hasTxt(int i, const char *key) { for (auto &t : at(i).text) if (t.first == key) return true; return false; }
  String txt(int i, const char *key) { for (auto &t : at(i).text) if (t.first == key) return t.second; return String(); }
  String txt(int i, int n) { auto &t = at(i).text; return n >= 0 && n < static_cast<int>(t.size()) ? t[static_cast<size_t>(n)].second : String(); }
  String txtKey(int i, int n) { auto &t = at(i).text; return n >= 0 && n < static_cast<int>(t.size()) ? t[static_cast<size_t>(n)].first : String(); }
 private:
  typedef std::vector<std::pair<String, String>> Text;
  struct Service { String type; uint16_t port; Text text; };
  struct Found { String name, host; IPAddress ip; uint16_t port = 0; Text text; };
  bool note(const char *service, const char *protocol, const char *key, const char *value);
  bool remove(const char *type);
  void tell();
  const Found &at(int i) const { static const Found nobody; return i >= 0 && i < static_cast<int>(found_.size()) ? found_[static_cast<size_t>(i)] : nobody; }
  bool on_ = false;
  String host_, name_;
  std::vector<Service> services_;
  std::vector<Found> found_;
};
extern MDNSResponder MDNS;
