// Simulated Wi-Fi station. The "router" is controlled in the page: name, password, signal, internet on or off.
#pragma once
#include <functional>
#include "Arduino.h"
#include "WiFiClient.h"
#include "WiFiUdp.h"

typedef enum {
  WL_NO_SHIELD = 255, WL_STOPPED = 254, WL_IDLE_STATUS = 0, WL_NO_SSID_AVAIL = 1, WL_SCAN_COMPLETED = 2, WL_CONNECTED = 3,
  WL_CONNECT_FAILED = 4, WL_CONNECTION_LOST = 5, WL_DISCONNECTED = 6
} wl_status_t;
typedef enum { WIFI_MODE_NULL = 0, WIFI_MODE_STA, WIFI_MODE_AP, WIFI_MODE_APSTA } wifi_mode_t;
#define WIFI_OFF WIFI_MODE_NULL
#define WIFI_STA WIFI_MODE_STA
#define WIFI_AP WIFI_MODE_AP
#define WIFI_AP_STA WIFI_MODE_APSTA
typedef enum { WIFI_AUTH_OPEN = 0, WIFI_AUTH_WPA2_PSK = 3 } wifi_auth_mode_t;

class WiFiClass {
 public:
  wl_status_t begin(const char *ssid, const char *password = nullptr, int32_t channel = 0, const uint8_t *bssid = nullptr, bool connect = true);
  wl_status_t begin(const String &ssid, const String &password = String()) { return begin(ssid.c_str(), password.c_str()); }
  bool disconnect(bool wifiOff = false, bool eraseAp = false);
  bool reconnect();
  bool mode(wifi_mode_t mode);
  wifi_mode_t getMode();
  wl_status_t status();
  bool isConnected() { return status() == WL_CONNECTED; }
  uint8_t waitForConnectResult(unsigned long timeout = 60000);
  bool setAutoReconnect(bool on);
  bool getAutoReconnect();
  bool setSleep(bool) { return true; }
  bool setHostname(const char *name);
  const char *getHostname();
  String SSID() const;
  int8_t RSSI();
  IPAddress localIP();
  IPAddress gatewayIP();
  IPAddress subnetMask();
  IPAddress dnsIP(uint8_t = 0);
  String macAddress();
  int hostByName(const char *host, IPAddress &result);
  int16_t scanNetworks();
  String SSID(uint8_t index);
  int32_t RSSI(uint8_t index);
  wifi_auth_mode_t encryptionType(uint8_t index);
  void scanDelete() {}
};
extern WiFiClass WiFi;
