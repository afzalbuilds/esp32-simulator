// Two boards with the same program. One offers values with Bluetooth LE, the other one finds it, connects and uses them.
#include <BLE2902.h>
#include <BLEDevice.h>

const char *SERVICE = "8f1d0100-6a4b-4d0e-9f52-3c1b7a5e2d10", *TEXT = "8f1d0101-6a4b-4d0e-9f52-3c1b7a5e2d10", *COUNT = "8f1d0102-6a4b-4d0e-9f52-3c1b7a5e2d10", *ADDRESS = "8f1d0103-6a4b-4d0e-9f52-3c1b7a5e2d10";
BLECharacteristic *counter = nullptr;
BLEAdvertisedDevice *other = nullptr;
volatile bool visitor = false;

/** A long text that can be checked: a, b, c ... */
String longText(int length) { String s; for (int i = 0; i < length; i++) s += char('a' + i % 26); return s; }
void check(const char *what, const String &s, unsigned length) { Serial.printf("%s %u bytes, %s\n", what, (unsigned)s.length(), s == longText(length) ? "all right" : "WRONG"); }

class Visits : public BLEServerCallbacks {
  void onConnect(BLEServer *) override { visitor = true; Serial.println("The other board is here"); }
  void onDisconnect(BLEServer *) override { visitor = false; Serial.println("The other board is gone"); }
};
class Writes : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override { check("Written:", c->getValue(), 90); }
};
class Looks : public BLEAdvertisedDeviceCallbacks {
  void onResult(BLEAdvertisedDevice d) override {
    if (!d.haveServiceUUID() || !d.isAdvertisingService(BLEUUID(SERVICE))) return;
    other = new BLEAdvertisedDevice(d);
    d.getScan()->stop();
  }
};

void offer() {
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new Visits());
  BLEService *service = server->createService(BLEUUID(SERVICE), 20);
  BLECharacteristic *text = service->createCharacteristic(TEXT, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_WRITE);
  text->setCallbacks(new Writes());
  text->setValue(longText(120));
  counter = service->createCharacteristic(COUNT, BLECharacteristic::PROPERTY_NOTIFY);
  counter->addDescriptor(new BLE2902());
  service->createCharacteristic(ADDRESS, BLECharacteristic::PROPERTY_READ)->setValue(BLEDevice::getAddress().toString());
  service->start();
  BLEDevice::getAdvertising()->addServiceUUID(SERVICE);
  BLEDevice::getAdvertising()->setScanResponse(true);
  BLEDevice::startAdvertising();
  Serial.println("Waiting for the other board");
}

void look() {
  BLEScan *scan = BLEDevice::getScan();
  scan->setAdvertisedDeviceCallbacks(new Looks());
  scan->setActiveScan(true);
  scan->start(8, false);
  if (!other) { Serial.println("Nobody is here"); return; }
  Serial.println("Found " + other->getName());
  BLEClient *client = BLEDevice::createClient();
  if (!client->connect(other)) { Serial.println("No connection"); return; }
  BLERemoteService *service = client->getService(SERVICE);
  BLERemoteCharacteristic *text = service ? service->getCharacteristic(TEXT) : nullptr, *count = service ? service->getCharacteristic(COUNT) : nullptr;
  if (!text || !count) { Serial.println("The values are missing"); return; }
  check("Read:", text->readValue(), 120);
  String address = service->getCharacteristic(ADDRESS)->readValue(), seen = other->getAddress().toString();
  Serial.println(address == seen ? "The address is right" : "The address is " + address + ", but it looks like " + seen);
  text->writeValue(longText(90), true);
  count->registerForNotify([](BLERemoteCharacteristic *, uint8_t *data, size_t length, bool) { Serial.printf("Message %d, %u byte\n", data[0], (unsigned)length); });
  delay(1500);
  client->disconnect();
  Serial.println("It is over");
}

void setup() {
  Serial.begin(115200);
  BLEDevice::init("Board with values");
  Serial.println("Ready");
}

void loop() {
  static uint8_t n = 0;
  if (Serial.available()) { String word = Serial.readStringUntil('\n'); if (word == "offer") offer(); else if (word == "look") look(); }
  if (visitor) { n++; counter->setValue(&n, 1); counter->notify(); }
  delay(200);
}
