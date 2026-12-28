// Wi-Fi, a web page and Bluetooth LE in one sketch. Together they are too big for the usual Partition Scheme.
#include <BLEDevice.h>
#include <WebServer.h>
#include <WiFi.h>

#define SERVICE "7a1c0001-5b2d-4c3e-8f4a-9b5c6d7e8f90"
#define VALUE "7a1c0002-5b2d-4c3e-8f4a-9b5c6d7e8f90"

WebServer server(80);
BLECharacteristic *value;
int visits = 0;

void setup() {
  Serial.begin(115200);
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  Serial.println("Wi-Fi is ready.");

  BLEDevice::init("Both");
  BLEServer *ble = BLEDevice::createServer();
  BLEService *service = ble->createService(SERVICE);
  value = service->createCharacteristic(VALUE, BLECharacteristic::PROPERTY_READ);
  value->setValue("no visit");
  service->start();
  BLEDevice::getAdvertising()->addServiceUUID(SERVICE);
  BLEDevice::startAdvertising();
  Serial.println("Bluetooth is ready.");

  server.on("/", [] {
    visits++;
    value->setValue(String("visits: ") + visits);
    server.send(200, "text/plain", "Hello from Wi-Fi");
  });
  server.begin();
}

void loop() {
  server.handleClient();
  delay(2);
}
