// Bluetooth LE needs very little power. The board offers "characteristics": values that a phone can read or write.
#include <BLE2902.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <DHT.h>

// These two numbers are official, so an app knows that this is a temperature.
const BLEUUID SENSING((uint16_t)0x181A), TEMPERATURE((uint16_t)0x2A6E);
// For own things everybody can make own numbers.
const char *LAMP_VALUE = "8f1d0001-6a4b-4d0e-9f52-3c1b7a5e2d10";
const int LAMP = 4;

DHT dht(32, DHT22);
BLECharacteristic *temperature;
volatile bool connected = false;   // Bluetooth has a task of its own, so two tasks use it

class Connections : public BLEServerCallbacks {
  void onConnect(BLEServer *) override {
    connected = true;
    Serial.println("A phone is connected");
  }
  void onDisconnect(BLEServer *server) override {
    connected = false;
    Serial.println("The phone is gone");
    server->startAdvertising();   // so that it can come back
  }
};

class LampWrites : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic *c) override {
    String value = c->getValue();
    bool on = value.length() && (value[0] == 1 || value[0] == '1');
    digitalWrite(LAMP, on);
    Serial.printf("Lamp %s\n", on ? "on" : "off");
  }
};

void setup() {
  Serial.begin(115200);
  pinMode(LAMP, OUTPUT);
  dht.begin();

  BLEDevice::init("Thermometer");
  BLEServer *server = BLEDevice::createServer();
  server->setCallbacks(new Connections());

  BLEService *service = server->createService(SENSING);
  temperature = service->createCharacteristic(TEMPERATURE, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  temperature->addDescriptor(new BLE2902());   // with it the phone can switch the messages on
  BLECharacteristic *lamp = service->createCharacteristic(LAMP_VALUE, BLECharacteristic::PROPERTY_WRITE);
  lamp->setCallbacks(new LampWrites());
  service->start();

  server->getAdvertising()->addServiceUUID(SENSING);
  server->startAdvertising();
  Serial.println("Waiting for a phone");
}

void loop() {
  float celsius = dht.readTemperature();
  if (!isnan(celsius)) {
    int16_t value = round(celsius * 100);   // the rule for 2A6E: hundredths of a degree, two bytes
    temperature->setValue((uint8_t *)&value, 2);
    if (connected) temperature->notify();
  }
  delay(2000);
}
