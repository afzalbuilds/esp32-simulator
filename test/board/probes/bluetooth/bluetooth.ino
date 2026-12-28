// Bluetooth LE without a second device. It prints no names of other devices.
#include "probe.h"
#include <BLE2902.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <esp_mac.h>
void setup() {
  begin(); size_t h = ESP.getFreeHeap(); uint32_t t = millis(); BLEDevice::init("Probe"); num("init.ms", millis() - t); num("init.memory", h - ESP.getFreeHeap()); uint8_t m[6]; esp_read_mac(m, ESP_MAC_BT); char a[20]; snprintf(a, sizeof a, "%02x:%02x:%02x:%02x:%02x:%02x", m[0], m[1], m[2], m[3], m[4], m[5]); say("address", "%s", BLEDevice::getAddress().toString() == a ? "the Bluetooth MAC" : "another one"); num("mtu", BLEDevice::getMTU());
  BLEServer *s = BLEDevice::createServer(); BLEService *v = s->createService("4fafc201-1fb5-459e-8fcc-c5c9c331914b"); BLECharacteristic *c = v->createCharacteristic("beb5483e-36e1-4688-b7f5-ea07361b26a8", BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY); c->addDescriptor(new BLE2902()); c->setValue("hello"); say("value", "%s %d", c->getValue().c_str(), (int)c->getLength()); say("uuid", "%s", c->getUUID().toString().c_str()); v->start(); c->notify(); BLEDevice::getAdvertising()->addServiceUUID(v->getUUID()); BLEDevice::startAdvertising(); num("connected", s->getConnectedCount()); num("server.memory", h - ESP.getFreeHeap());
  BLEScan *scan = BLEDevice::getScan(); scan->setActiveScan(true); t = millis(); BLEScanResults *r = scan->start(2, false); num("scan.ms", millis() - t); say("scan", "%s", r->getCount() >= 0 ? "ok" : "failed"); scan->clearResults(); finish();
}
void loop() { delay(1000); }
