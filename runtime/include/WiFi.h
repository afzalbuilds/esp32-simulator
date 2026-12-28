// Simulated Wi-Fi. The "router" is controlled in the page: name, password, signal, internet on or off.
// A server in the sketch, and an own network (access point), get an address on this computer. The page shows it.
#pragma once
#include <functional>
#include "Arduino.h"
#include "NetworkEvents.h"
#include "WiFiClient.h"
#include "WiFiServer.h"
#include "WiFiUdp.h"

typedef enum {
  WL_NO_SHIELD = 255, WL_STOPPED = 254, WL_IDLE_STATUS = 0, WL_NO_SSID_AVAIL = 1, WL_SCAN_COMPLETED = 2, WL_CONNECTED = 3,
  WL_CONNECT_FAILED = 4, WL_CONNECTION_LOST = 5, WL_DISCONNECTED = 6
} wl_status_t;
#define WIFI_OFF WIFI_MODE_NULL
#define WIFI_STA WIFI_MODE_STA
#define WIFI_AP WIFI_MODE_AP
#define WIFI_AP_STA WIFI_MODE_APSTA
#define WiFiMode_t wifi_mode_t
#define WL_NO_MODULE WL_NO_SHIELD
#define WIFI_SCAN_RUNNING (-1)
#define WIFI_SCAN_FAILED (-2)
#define WL_MAC_ADDR_LENGTH 6
typedef enum {
  WIFI_POWER_21dBm = 84, WIFI_POWER_20_5dBm = 82, WIFI_POWER_20dBm = 80, WIFI_POWER_19_5dBm = 78, WIFI_POWER_19dBm = 76, WIFI_POWER_18_5dBm = 74, WIFI_POWER_17dBm = 68, WIFI_POWER_15dBm = 60,
  WIFI_POWER_13dBm = 52, WIFI_POWER_11dBm = 44, WIFI_POWER_8_5dBm = 34, WIFI_POWER_7dBm = 28, WIFI_POWER_5dBm = 20, WIFI_POWER_2dBm = 8, WIFI_POWER_MINUS_1dBm = -4
} wifi_power_t;

class WiFiClass : public NetworkEvents {
 public:
  // ---------- as a guest of a router ----------
  wl_status_t begin(const char *ssid, const char *password = nullptr, int32_t channel = 0, const uint8_t *bssid = nullptr, bool connect = true);
  wl_status_t begin(const String &ssid, const String &password = String(), int32_t channel = 0, const uint8_t *bssid = nullptr, bool connect = true) { return begin(ssid.c_str(), password.c_str(), channel, bssid, connect); }
  wl_status_t begin();   // the network that was saved in the flash
  bool config(IPAddress local, IPAddress gateway, IPAddress subnet, IPAddress dns1 = IPAddress(), IPAddress dns2 = IPAddress());
  bool setDNS(IPAddress dns1, IPAddress dns2 = IPAddress()) { dns_ = dns1; dns2_ = dns2; return true; }
  bool disconnect(bool wifiOff = false, bool eraseAp = false, unsigned long = 100);
  bool disconnectAsync(bool wifiOff = false, bool eraseAp = false) { return disconnect(wifiOff, eraseAp); }
  bool eraseAP();
  bool reconnect();
  bool mode(wifi_mode_t mode);
  wifi_mode_t getMode();
  bool enableSTA(bool on) { wifi_mode_t m = getMode(); return mode(static_cast<wifi_mode_t>(on ? m | WIFI_MODE_STA : m & ~WIFI_MODE_STA)); }
  bool enableAP(bool on) { wifi_mode_t m = getMode(); return mode(static_cast<wifi_mode_t>(on ? m | WIFI_MODE_AP : m & ~WIFI_MODE_AP)); }
  wl_status_t status();
  bool isConnected() { return status() == WL_CONNECTED; }
  uint8_t waitForConnectResult(unsigned long timeout = 60000);
  void persistent(bool on) { persistent_ = on; }
  bool setAutoReconnect(bool on);
  bool getAutoReconnect();
  bool setAutoConnect(bool) { return true; }
  bool setSleep(bool on) { sleep_ = on ? WIFI_PS_MIN_MODEM : WIFI_PS_NONE; return true; }
  bool setSleep(wifi_ps_type_t type) { sleep_ = type; return true; }
  wifi_ps_type_t getSleep() { return sleep_; }
  bool setTxPower(wifi_power_t power) { power_ = power; return true; }
  wifi_power_t getTxPower() { return power_; }
  void setMinSecurity(wifi_auth_mode_t) {}
  void setScanMethod(wifi_scan_method_t) {}
  void setSortMethod(wifi_sort_method_t) {}
  bool setHostname(const char *name);
  const char *getHostname();
  bool hostname(const String &name) { return setHostname(name.c_str()); }
  String SSID() const;
  String psk() const;
  uint8_t *BSSID(uint8_t *out = nullptr);
  String BSSIDstr();
  int8_t RSSI();
  int32_t channel();
  int setChannel(uint8_t channel, wifi_second_chan_t = WIFI_SECOND_CHAN_NONE) { channel_ = channel; return 0; }
  IPAddress localIP();
  IPAddress gatewayIP();
  IPAddress subnetMask();
  IPAddress dnsIP(uint8_t = 0);
  IPAddress broadcastIP();
  IPAddress networkID();
  uint8_t subnetCIDR() { return isConnected() ? 24 : 0; }
  uint8_t *macAddress(uint8_t *out);
  String macAddress();
  int hostByName(const char *host, IPAddress &result);
  void printDiag(Print &out);
  const char *disconnectReasonName(wifi_err_reason_t reason);

  // ---------- which networks are there ----------
  int16_t scanNetworks(bool async = false, bool showHidden = false, bool passive = false, uint32_t msPerChannel = 300, uint8_t channel = 0, const char *ssid = nullptr, const uint8_t *bssid = nullptr);
  int16_t scanComplete();
  void scanDelete();
  String SSID(uint8_t index);
  int32_t RSSI(uint8_t index);
  wifi_auth_mode_t encryptionType(uint8_t index);
  uint8_t *BSSID(uint8_t index, uint8_t *out = nullptr);
  String BSSIDstr(uint8_t index);
  int32_t channel(uint8_t index);

  // ---------- an own network ----------
  bool softAP(const char *ssid, const char *password = nullptr, int channel = 1, int hidden = 0, int maxConnections = 4, bool ftm = false);
  bool softAP(const String &ssid, const String &password = String(), int channel = 1, int hidden = 0, int maxConnections = 4, bool ftm = false) { return softAP(ssid.c_str(), password.c_str(), channel, hidden, maxConnections, ftm); }
  bool softAPConfig(IPAddress local, IPAddress gateway, IPAddress subnet, IPAddress lease = IPAddress(), IPAddress dns = IPAddress());
  bool softAPdisconnect(bool wifiOff = false);
  uint8_t softAPgetStationNum();
  IPAddress softAPIP();
  IPAddress softAPBroadcastIP();
  IPAddress softAPNetworkID();
  IPAddress softAPSubnetMask();
  uint8_t softAPSubnetCIDR() { return 24; }
  String softAPSSID() const;
  uint8_t *softAPmacAddress(uint8_t *out);
  String softAPmacAddress();
  const char *softAPgetHostname() { return getHostname(); }
  bool softAPsetHostname(const char *name) { return setHostname(name); }

 private:
  bool persistent_ = true;
  wifi_ps_type_t sleep_ = WIFI_PS_MIN_MODEM;
  wifi_power_t power_ = WIFI_POWER_19_5dBm;
  int32_t channel_ = 1;
  IPAddress ip_, gateway_, subnet_, dns_, dns2_;
};
extern WiFiClass WiFi;
/** Some libraries ask here. On the board it is the part of WiFi that knows the radio. */
struct WiFiGenericClass {
  static wifi_mode_t getMode() { return WiFi.getMode(); }
  static bool mode(wifi_mode_t m) { return WiFi.mode(m); }
  static int hostByName(const char *host, IPAddress &result) { return WiFi.hostByName(host, result); }
  static const char *getHostname() { return WiFi.getHostname(); }
  static bool setHostname(const char *name) { return WiFi.setHostname(name); }
};
