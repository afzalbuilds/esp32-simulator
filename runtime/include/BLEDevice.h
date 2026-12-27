// Bluetooth Low Energy. The phone in the page can connect to the board, and so can a board in another window.
#pragma once
#include <functional>
#include <map>
#include <memory>
#include <string>
#include <vector>
#include "Arduino.h"
#include "esp_bt_defs.h"

class BLEServer; class BLEService; class BLECharacteristic; class BLEDescriptor; class BLEClient; class BLERemoteService; class BLERemoteCharacteristic; class BLEAdvertisedDevice; class BLEScan;
typedef uint8_t esp_ble_auth_req_t;
typedef uint8_t esp_ble_io_cap_t;
#define ESP_LE_AUTH_NO_BOND 0
#define ESP_LE_AUTH_BOND 1
#define ESP_LE_AUTH_REQ_SC_MITM_BOND 13
#define ESP_IO_CAP_OUT 0
#define ESP_IO_CAP_NONE 3

class BLEUUID {
 public:
  BLEUUID() {}
  BLEUUID(String text) { read(text.c_str()); }
  BLEUUID(const char *text) { read(text); }
  BLEUUID(uint16_t v) { number(v, 4); }
  BLEUUID(uint32_t v) { number(v, 8); }
  BLEUUID(uint8_t *data, size_t size, bool msbFirst);
  uint8_t bitSize() const { return text_.empty() ? 0 : text_.size() == 4 ? 16 : text_.size() == 8 ? 32 : 128; }
  bool equals(const BLEUUID &o) const { return full() == o.full(); }
  bool operator==(const BLEUUID &o) const { return equals(o); }
  bool operator!=(const BLEUUID &o) const { return !equals(o); }
  BLEUUID to128() const { return BLEUUID(full().c_str()); }
  String toString() const { return text_.empty() ? String("<NULL>") : String(full()); }
  static BLEUUID fromString(String text) { return BLEUUID(text); }
  std::string full() const;
  const std::string &simShort() const { return text_; }
 private:
  std::string text_;   // 4, 8 or 36 letters, small
  void read(const char *text);
  void number(uint32_t v, int digits) { char s[9]; snprintf(s, sizeof s, "%0*lx", digits, static_cast<unsigned long>(v)); text_ = s; }
};

class BLEAddress {
 public:
  BLEAddress() {}
  BLEAddress(const uint8_t *address, uint8_t type = 0) : type_(type) { memcpy(bytes_, address, 6); }
  BLEAddress(const String &text, uint8_t type = 0);
  BLEAddress(const char *text, uint8_t type = 0) : BLEAddress(String(text), type) {}
  bool equals(const BLEAddress &o) const { return memcmp(bytes_, o.bytes_, 6) == 0; }
  bool operator==(const BLEAddress &o) const { return equals(o); }
  bool operator!=(const BLEAddress &o) const { return !equals(o); }
  bool operator<(const BLEAddress &o) const { return memcmp(bytes_, o.bytes_, 6) < 0; }
  uint8_t *getNative() { return bytes_; }
  uint8_t getType() const { return type_; }
  String toString() const;
 private:
  uint8_t bytes_[6] = {}, type_ = 0;
};

/** What the callbacks get with the Bluedroid library of the ESP32. */
typedef union {
  struct { uint16_t conn_id; uint8_t link_role; esp_bd_addr_t remote_bda; } connect;
  struct { uint16_t conn_id; esp_bd_addr_t remote_bda; int reason; } disconnect;
  struct { uint16_t conn_id; uint32_t trans_id; esp_bd_addr_t bda; uint16_t handle, offset; bool is_long, need_rsp; } read;
  struct { uint16_t conn_id; uint32_t trans_id; esp_bd_addr_t bda; uint16_t handle, offset; bool need_rsp, is_prep; uint16_t len; uint8_t *value; } write;
  struct { uint16_t conn_id, mtu; } mtu;
} esp_ble_gatts_cb_param_t;

class BLEDescriptorCallbacks { public: virtual ~BLEDescriptorCallbacks() {} virtual void onRead(BLEDescriptor *) {} virtual void onWrite(BLEDescriptor *) {} };
class BLEDescriptor {
 public:
  BLEDescriptor(const char *uuid, uint16_t maxLength = 100) : uuid_(uuid) { (void)maxLength; }
  BLEDescriptor(BLEUUID uuid, uint16_t maxLength = 100) : uuid_(uuid) { (void)maxLength; }
  virtual ~BLEDescriptor() {}
  BLEUUID getUUID() const { return uuid_; }
  uint16_t getHandle() const { return handle_; }
  size_t getLength() const { return value_.size(); }
  uint8_t *getValue() const { return reinterpret_cast<uint8_t *>(const_cast<char *>(value_.data())); }
  void setValue(const uint8_t *data, size_t size) { value_.assign(reinterpret_cast<const char *>(data), size); }
  void setValue(const String &value) { value_.assign(value.c_str(), value.length()); }
  void setAccessPermissions(uint16_t) {}
  void setCallbacks(BLEDescriptorCallbacks *callbacks) { callbacks_ = callbacks; }
  BLECharacteristic *getCharacteristic() const { return characteristic_; }
  String toString() const { return "UUID: " + uuid_.toString(); }
 protected:
  friend class BLECharacteristic; friend struct SimBle;
  BLEUUID uuid_;
  std::string value_;
  uint16_t handle_ = 0;
  BLEDescriptorCallbacks *callbacks_ = nullptr;
  BLECharacteristic *characteristic_ = nullptr;
};
/** With this descriptor the phone can switch on the messages of a characteristic. */
class BLE2902 : public BLEDescriptor {
 public:
  BLE2902() : BLEDescriptor(BLEUUID(static_cast<uint16_t>(0x2902))) { value_.assign(2, '\0'); }
  bool getNotifications() { return value_[0] & 1; }
  bool getIndications() { return value_[0] & 2; }
  void setNotifications(bool on) { value_[0] = static_cast<char>((value_[0] & ~1) | (on ? 1 : 0)); }
  void setIndications(bool on) { value_[0] = static_cast<char>((value_[0] & ~2) | (on ? 2 : 0)); }
};
class BLE2901 : public BLEDescriptor { public: BLE2901() : BLEDescriptor(BLEUUID(static_cast<uint16_t>(0x2901))) {} void setDescription(const String &text) { setValue(text); } };
class BLE2904 : public BLEDescriptor {
 public:
  static const uint8_t FORMAT_BOOLEAN = 1, FORMAT_UINT8 = 4, FORMAT_UINT16 = 6, FORMAT_UINT32 = 8, FORMAT_SINT8 = 12, FORMAT_SINT16 = 14, FORMAT_SINT32 = 16, FORMAT_FLOAT32 = 20, FORMAT_FLOAT64 = 21, FORMAT_UTF8 = 25;
  BLE2904() : BLEDescriptor(BLEUUID(static_cast<uint16_t>(0x2904))) { value_.assign(7, '\0'); value_[4] = 1; }
  void setFormat(uint8_t v) { value_[0] = static_cast<char>(v); }
  void setExponent(int8_t v) { value_[1] = static_cast<char>(v); }
  void setUnit(uint16_t v) { value_[2] = static_cast<char>(v); value_[3] = static_cast<char>(v >> 8); }
  void setNamespace(uint8_t v) { value_[4] = static_cast<char>(v); }
  void setDescription(uint16_t v) { value_[5] = static_cast<char>(v); value_[6] = static_cast<char>(v >> 8); }
};

class BLECharacteristicCallbacks {
 public:
  typedef enum { SUCCESS_INDICATE, SUCCESS_NOTIFY, ERROR_INDICATE_DISABLED, ERROR_NOTIFY_DISABLED, ERROR_GATT, ERROR_NO_CLIENT, ERROR_NO_SUBSCRIBER, ERROR_INDICATE_TIMEOUT, ERROR_INDICATE_FAILURE } Status;
  virtual ~BLECharacteristicCallbacks() {}
  virtual void onRead(BLECharacteristic *) {}
  virtual void onWrite(BLECharacteristic *) {}
  virtual void onRead(BLECharacteristic *c, esp_ble_gatts_cb_param_t *) { onRead(c); }
  virtual void onWrite(BLECharacteristic *c, esp_ble_gatts_cb_param_t *) { onWrite(c); }
  virtual void onNotify(BLECharacteristic *) {}
  virtual void onStatus(BLECharacteristic *, Status, uint32_t) {}
};
class BLECharacteristic {
 public:
  static const uint32_t PROPERTY_READ = 1 << 0, PROPERTY_WRITE = 1 << 1, PROPERTY_NOTIFY = 1 << 2, PROPERTY_BROADCAST = 1 << 3, PROPERTY_INDICATE = 1 << 4, PROPERTY_WRITE_NR = 1 << 5,
                        PROPERTY_READ_ENC = 0, PROPERTY_READ_AUTHEN = 0, PROPERTY_READ_AUTHOR = 0, PROPERTY_WRITE_ENC = 0, PROPERTY_WRITE_AUTHEN = 0, PROPERTY_WRITE_AUTHOR = 0, indicationTimeout = 1000;
  BLECharacteristic(const char *uuid, uint32_t properties = 0) : uuid_(uuid), properties_(properties) {}
  BLECharacteristic(BLEUUID uuid, uint32_t properties = 0) : uuid_(uuid), properties_(properties) {}
  virtual ~BLECharacteristic() {}
  void addDescriptor(BLEDescriptor *d);
  BLEDescriptor *getDescriptorByUUID(const char *uuid) const { return getDescriptorByUUID(BLEUUID(uuid)); }
  BLEDescriptor *getDescriptorByUUID(BLEUUID uuid) const;
  BLEUUID getUUID() const { return uuid_; }
  uint16_t getHandle() const { return handle_; }
  esp_gatt_char_prop_t getProperties() const { return static_cast<esp_gatt_char_prop_t>(properties_); }
  String getValue() const;
  uint8_t *getData();
  size_t getLength() const;
  void setValue(const uint8_t *data, size_t size);
  void setValue(const String &value) { setValue(reinterpret_cast<const uint8_t *>(value.c_str()), value.length()); }
  void setValue(const char *value) { setValue(reinterpret_cast<const uint8_t *>(value), strlen(value)); }
  void setValue(const std::string &value) { setValue(reinterpret_cast<const uint8_t *>(value.data()), value.size()); }
  void setValue(uint16_t v) { setValue(reinterpret_cast<uint8_t *>(&v), sizeof v); }
  void setValue(uint32_t v) { setValue(reinterpret_cast<uint8_t *>(&v), sizeof v); }
  void setValue(int v) { setValue(reinterpret_cast<uint8_t *>(&v), sizeof v); }
  void setValue(float v) { setValue(reinterpret_cast<uint8_t *>(&v), sizeof v); }
  void setValue(double v) { setValue(reinterpret_cast<uint8_t *>(&v), sizeof v); }
  void setCallbacks(BLECharacteristicCallbacks *callbacks);
  void notify(bool notification = true);
  void indicate() { notify(false); }
  void setAccessPermissions(uint16_t) {}
  void setReadProperty(bool on) { property(PROPERTY_READ, on); }
  void setWriteProperty(bool on) { property(PROPERTY_WRITE, on); }
  void setNotifyProperty(bool on) { property(PROPERTY_NOTIFY, on); }
  void setIndicateProperty(bool on) { property(PROPERTY_INDICATE, on); }
  void setBroadcastProperty(bool on) { property(PROPERTY_BROADCAST, on); }
  void setWriteNoResponseProperty(bool on) { property(PROPERTY_WRITE_NR, on); }
  BLEService *getService() const { return service_; }
  String toString() const { return "UUID: " + uuid_.toString(); }
 private:
  friend class BLEService; friend struct SimBle;
  BLEUUID uuid_;
  uint32_t properties_;
  std::string value_;
  uint16_t handle_ = 0;
  std::vector<BLEDescriptor *> descriptors_;
  BLECharacteristicCallbacks *callbacks_ = nullptr;
  BLEService *service_ = nullptr;
  void property(uint32_t which, bool on) { properties_ = on ? properties_ | which : properties_ & ~which; }
};
class BLEService {
 public:
  BLECharacteristic *createCharacteristic(const char *uuid, uint32_t properties) { return createCharacteristic(BLEUUID(uuid), properties); }
  BLECharacteristic *createCharacteristic(BLEUUID uuid, uint32_t properties);
  void addCharacteristic(BLECharacteristic *c);
  BLECharacteristic *getCharacteristic(const char *uuid) { return getCharacteristic(BLEUUID(uuid)); }
  BLECharacteristic *getCharacteristic(BLEUUID uuid);
  BLEUUID getUUID() { return uuid_; }
  BLEServer *getServer() { return server_; }
  uint16_t getHandle() { return handle_; }
  bool start();
  void stop();
  String toString() { return "UUID: " + uuid_.toString(); }
 private:
  friend class BLEServer; friend struct SimBle;
  BLEService(BLEUUID uuid, uint32_t handles, BLEServer *server) : uuid_(uuid), handles_(handles), server_(server) {}
  BLEUUID uuid_;
  uint32_t handles_;
  uint16_t handle_ = 0;
  bool started_ = false;
  BLEServer *server_;
  std::vector<BLECharacteristic *> characteristics_;
};
class BLEServerCallbacks {
 public:
  virtual ~BLEServerCallbacks() {}
  virtual void onConnect(BLEServer *) {}
  virtual void onDisconnect(BLEServer *) {}
  virtual void onConnect(BLEServer *, esp_ble_gatts_cb_param_t *) {}
  virtual void onDisconnect(BLEServer *, esp_ble_gatts_cb_param_t *) {}
  virtual void onMtuChanged(BLEServer *, esp_ble_gatts_cb_param_t *) {}
};
class BLEAdvertising;
class BLEServer {
 public:
  BLEService *createService(const char *uuid) { return createService(BLEUUID(uuid)); }
  BLEService *createService(BLEUUID uuid, uint32_t handles = 15, uint8_t instance = 0);
  BLEService *getServiceByUUID(const char *uuid) { return getServiceByUUID(BLEUUID(uuid)); }
  BLEService *getServiceByUUID(BLEUUID uuid);
  void removeService(BLEService *service);
  void start() {}
  BLEAdvertising *getAdvertising();
  void startAdvertising();
  void advertiseOnDisconnect(bool on) { again_ = on; }
  void setCallbacks(BLEServerCallbacks *callbacks) { callbacks_ = callbacks; }
  uint32_t getConnectedCount();
  uint16_t getConnId() { return last_; }
  uint16_t getPeerMTU(uint16_t connection);
  void disconnect(uint16_t connection);
  bool requestConnParams(uint8_t *, uint16_t, uint16_t, uint16_t, uint16_t) { return true; }
  void updateConnParams(uint8_t *, uint16_t, uint16_t, uint16_t, uint16_t) {}
 private:
  friend struct SimBle;
  std::vector<BLEService *> services_;
  BLEServerCallbacks *callbacks_ = nullptr;
  bool again_ = false;
  uint16_t last_ = 0;
};

class BLEAdvertisementData {
 public:
  void setName(String v) { name = v; has = true; }
  void setShortName(String v) { setName(v); }
  void setCompleteServices(BLEUUID v) { services.push_back(v); has = true; }
  void setPartialServices(BLEUUID v) { setCompleteServices(v); }
  void setManufacturerData(String v) { manufacturer.assign(v.c_str(), v.length()); has = true; }
  void setServiceData(BLEUUID uuid, String v) { data.push_back({uuid, std::string(v.c_str(), v.length())}); has = true; }
  void setFlags(uint8_t) { has = true; }
  void setAppearance(uint16_t) {}
  void setPreferredParams(uint16_t, uint16_t) {}
  void addTxPower() {}
  String name;
  std::vector<BLEUUID> services;
  std::string manufacturer;
  std::vector<std::pair<BLEUUID, std::string>> data;
  bool has = false;
};
class BLEAdvertising {
 public:
  void addServiceUUID(BLEUUID uuid) { services_.push_back(uuid); }
  void addServiceUUID(const char *uuid) { services_.push_back(BLEUUID(uuid)); }
  bool removeServiceUUID(BLEUUID uuid);
  bool removeServiceUUID(const char *uuid) { return removeServiceUUID(BLEUUID(uuid)); }
  bool start();
  bool stop();
  void reset() { services_.clear(); own_ = BLEAdvertisementData(); answer_ = BLEAdvertisementData(); }
  bool setAdvertisementData(BLEAdvertisementData &data) { own_ = data; own_.has = true; return true; }
  bool setScanResponseData(BLEAdvertisementData &data) { answer_ = data; answer_.has = true; return true; }
  void setScanResponse(bool on) { more_ = on; }
  void setAdvertisementType(uint8_t type) { type_ = type; }
  void setMinPreferred(uint16_t) {}
  void setMaxPreferred(uint16_t) {}
  void setMinInterval(uint16_t) {}
  void setMaxInterval(uint16_t) {}
  void setAppearance(uint16_t) {}
  void setScanFilter(bool, bool) {}
 private:
  friend struct SimBle;
  std::vector<BLEUUID> services_;
  BLEAdvertisementData own_, answer_;
  bool more_ = true;
  uint8_t type_ = 0;
};
#define ADV_TYPE_IND 0
#define ADV_TYPE_NONCONN_IND 3

class BLEAdvertisedDevice {
 public:
  BLEAddress getAddress() { return address_; }
  String getName() { return name_; }
  int getRSSI() { return rssi_; }
  String getManufacturerData() { return String(manufacturer_.data(), static_cast<unsigned int>(manufacturer_.size())); }
  BLEUUID getServiceUUID() { return getServiceUUID(0); }
  BLEUUID getServiceUUID(int i) { return i >= 0 && static_cast<size_t>(i) < services_.size() ? services_[i] : BLEUUID(); }
  int getServiceUUIDCount() { return static_cast<int>(services_.size()); }
  String getServiceData() { return getServiceData(0); }
  String getServiceData(int i) { return i >= 0 && static_cast<size_t>(i) < data_.size() ? String(data_[i].second.data(), static_cast<unsigned int>(data_[i].second.size())) : String(); }
  BLEUUID getServiceDataUUID() { return getServiceDataUUID(0); }
  BLEUUID getServiceDataUUID(int i) { return i >= 0 && static_cast<size_t>(i) < data_.size() ? data_[i].first : BLEUUID(); }
  int getServiceDataCount() { return static_cast<int>(data_.size()); }
  bool isAdvertisingService(BLEUUID uuid) { for (auto &s : services_) if (s == uuid) return true; return false; }
  bool isConnectable() { return connectable_; }
  bool haveName() { return name_.length() > 0; }
  bool haveRSSI() { return true; }
  bool haveServiceUUID() { return !services_.empty(); }
  bool haveServiceData() { return !data_.empty(); }
  bool haveManufacturerData() { return !manufacturer_.empty(); }
  bool haveAppearance() { return false; }
  bool haveTXPower() { return false; }
  int8_t getTXPower() { return 0; }
  uint16_t getAppearance() { return 0; }
  uint8_t getAddressType() { return 0; }
  BLEScan *getScan();
  String toString();
 private:
  friend struct SimBle;
  BLEAddress address_;
  String name_;
  int rssi_ = 0;
  bool connectable_ = true;
  std::string manufacturer_;
  std::vector<BLEUUID> services_;
  std::vector<std::pair<BLEUUID, std::string>> data_;
};
class BLEAdvertisedDeviceCallbacks { public: virtual ~BLEAdvertisedDeviceCallbacks() {} virtual void onResult(BLEAdvertisedDevice device) = 0; };
class BLEScanResults {
 public:
  int getCount() { return static_cast<int>(devices_.size()); }
  BLEAdvertisedDevice getDevice(uint32_t i) { return i < devices_.size() ? devices_[i] : BLEAdvertisedDevice(); }
  void dump() { for (auto &d : devices_) Serial.println(d.toString()); }
 private:
  friend struct SimBle; friend class BLEScan;
  std::vector<BLEAdvertisedDevice> devices_;
};
class BLEScan {
 public:
  void setActiveScan(bool) {}
  void setInterval(uint16_t) {}
  void setWindow(uint16_t) {}
  void setAdvertisedDeviceCallbacks(BLEAdvertisedDeviceCallbacks *callbacks, bool duplicates = false, bool = true) { callbacks_ = callbacks; duplicates_ = duplicates; }
  /** Seconds. 0 = until stop(). */
  BLEScanResults *start(uint32_t seconds, bool goOn = false);
  bool start(uint32_t seconds, void (*done)(BLEScanResults), bool goOn = false);
  bool stop();
  bool isScanning();
  BLEScanResults *getResults() { return &results_; }
  void clearResults();
  void erase(BLEAddress address);
 private:
  friend struct SimBle;
  BLEScanResults results_;
  BLEAdvertisedDeviceCallbacks *callbacks_ = nullptr;
  bool duplicates_ = false;
  void (*done_)(BLEScanResults) = nullptr;
};

// ---------- the board as the one who connects ----------
class BLEClientCallbacks { public: virtual ~BLEClientCallbacks() {} virtual void onConnect(BLEClient *) = 0; virtual void onDisconnect(BLEClient *) = 0; };
typedef std::function<void(BLERemoteCharacteristic *characteristic, uint8_t *data, size_t length, bool isNotify)> notify_callback;
class BLERemoteCharacteristic {
 public:
  bool canRead() { return properties_ & BLECharacteristic::PROPERTY_READ; }
  bool canWrite() { return properties_ & BLECharacteristic::PROPERTY_WRITE; }
  bool canWriteNoResponse() { return properties_ & BLECharacteristic::PROPERTY_WRITE_NR; }
  bool canNotify() { return properties_ & BLECharacteristic::PROPERTY_NOTIFY; }
  bool canIndicate() { return properties_ & BLECharacteristic::PROPERTY_INDICATE; }
  bool canBroadcast() { return properties_ & BLECharacteristic::PROPERTY_BROADCAST; }
  BLEUUID getUUID() { return uuid_; }
  uint16_t getHandle() { return handle_; }
  BLERemoteService *getRemoteService() { return service_; }
  String readValue();
  uint8_t readUInt8() { return number<uint8_t>(); }
  uint16_t readUInt16() { return number<uint16_t>(); }
  uint32_t readUInt32() { return number<uint32_t>(); }
  float readFloat() { return number<float>(); }
  bool writeValue(uint8_t *data, size_t length, bool response = false);
  bool writeValue(String value, bool response = false) { return writeValue(reinterpret_cast<uint8_t *>(const_cast<char *>(value.c_str())), value.length(), response); }
  bool writeValue(uint8_t value, bool response = false) { return writeValue(&value, 1, response); }
  void registerForNotify(notify_callback f, bool notifications = true, bool = true);
  bool subscribe(bool notifications = true, notify_callback f = nullptr, bool = true) { registerForNotify(f, notifications); return true; }
  bool unsubscribe(bool = true) { registerForNotify(nullptr); return true; }
  String toString() { return "Characteristic: uuid: " + uuid_.toString(); }
 private:
  friend struct SimBle; friend class BLERemoteService;
  BLEUUID uuid_;
  uint16_t handle_ = 0;
  uint32_t properties_ = 0;
  BLERemoteService *service_ = nullptr;
  notify_callback notify_;
  template <typename T> T number() { String s = readValue(); T v = 0; if (s.length() >= sizeof v) memcpy(&v, s.c_str(), sizeof v); return v; }
};
class BLERemoteService {
 public:
  BLERemoteCharacteristic *getCharacteristic(const char *uuid) { return getCharacteristic(BLEUUID(uuid)); }
  BLERemoteCharacteristic *getCharacteristic(BLEUUID uuid);
  std::map<std::string, BLERemoteCharacteristic *> *getCharacteristics() { return &characteristics_; }
  BLEUUID getUUID() { return uuid_; }
  BLEClient *getClient() { return client_; }
  String getValue(BLEUUID uuid) { BLERemoteCharacteristic *c = getCharacteristic(uuid); return c ? c->readValue() : String(); }
  void setValue(BLEUUID uuid, String value) { if (BLERemoteCharacteristic *c = getCharacteristic(uuid)) c->writeValue(value); }
  String toString() { return "Service: uuid: " + uuid_.toString(); }
 private:
  friend struct SimBle; friend class BLERemoteCharacteristic;
  BLEUUID uuid_;
  int number_ = 0;
  BLEClient *client_ = nullptr;
  std::map<std::string, BLERemoteCharacteristic *> characteristics_;
};
class BLEClient {
 public:
  bool connect(BLEAdvertisedDevice *device) { return device && connect(device->getAddress()); }
  bool connect(BLEAddress address, uint8_t type = 0xFF, uint32_t timeout = portMAX_DELAY);
  int disconnect(uint8_t reason = 0);
  bool isConnected() { return connection_ >= 0; }
  BLEAddress getPeerAddress() { return address_; }
  int getRssi();
  BLERemoteService *getService(const char *uuid) { return getService(BLEUUID(uuid)); }
  BLERemoteService *getService(BLEUUID uuid);
  std::map<std::string, BLERemoteService *> *getServices() { return &services_; }
  String getValue(BLEUUID service, BLEUUID characteristic) { BLERemoteService *s = getService(service); return s ? s->getValue(characteristic) : String(); }
  void setValue(BLEUUID service, BLEUUID characteristic, String value) { if (BLERemoteService *s = getService(service)) s->setValue(characteristic, value); }
  void setClientCallbacks(BLEClientCallbacks *callbacks) { callbacks_ = callbacks; }
  uint16_t getConnId() { return static_cast<uint16_t>(connection_); }
  uint16_t getMTU() { return mtu_; }
  bool setMTU(uint16_t mtu) { mtu_ = mtu; return true; }
  String toString() { return "peer address: " + address_.toString(); }
 private:
  friend struct SimBle; friend class BLERemoteCharacteristic; friend class BLEDevice;
  BLEClient() {}
  int connection_ = -1;
  uint16_t mtu_ = 23;
  BLEAddress address_;
  std::map<std::string, BLERemoteService *> services_;
  BLEClientCallbacks *callbacks_ = nullptr;
};

/** A connection without encryption is all that the simulator has. So these settings change nothing. */
class BLESecurity {
 public:
  static void setAuthenticationMode(uint8_t) { told(); }
  static void setAuthenticationMode(bool, bool, bool) { told(); }
  static void setCapability(uint8_t) {}
  static void setInitEncryptionKey(uint8_t = 0) {}
  static void setRespEncryptionKey(uint8_t = 0) {}
  static void setKeySize(uint8_t = 16) {}
  static uint32_t setPassKey(bool = false, uint32_t key = 123456) { told(); return key; }
  static void setStaticPIN(uint32_t) { told(); }
 private:
  static void told();
};

class BLEDevice {
 public:
  static bool init(String name = "");
  static void deinit(bool releaseMemory = false);
  static bool getInitialized();
  static BLEServer *createServer();
  static BLEServer *getServer();
  static BLEClient *createClient();
  static BLEScan *getScan();
  static BLEAdvertising *getAdvertising();
  static void startAdvertising() { getAdvertising()->start(); }
  static void stopAdvertising() { getAdvertising()->stop(); }
  static BLEAddress getAddress();
  static String getDeviceName();
  static esp_err_t setMTU(uint16_t mtu);
  static uint16_t getMTU();
  static void setPower(esp_power_level_t, esp_ble_power_type_t = ESP_BLE_PWR_TYPE_DEFAULT) {}
  static int getPower(esp_ble_power_type_t = ESP_BLE_PWR_TYPE_DEFAULT) { return 3; }
  static String toString() { return "BD Address: " + getAddress().toString(); }
};
