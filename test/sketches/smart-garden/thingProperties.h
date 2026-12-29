// Arduino Cloud writes this file for you. This one is only for the
// simulator. The keys stay in arduino_secrets.h.
#include <ArduinoIoTCloud.h>
#include <Arduino_ConnectionHandler.h>
#include "arduino_secrets.h"

const char DEVICE_LOGIN_NAME[] = SECRET_DEVICE_ID;

const char SSID[]       = SECRET_SSID;
const char PASS[]       = SECRET_OPTIONAL_PASS;
const char DEVICE_KEY[] = SECRET_DEVICE_KEY;

void onWateringChange();
void onAutoModeChange();
void onPumpChange();

CloudTemperatureSensor soil_temperature;
float soil_moisture;
CloudSchedule watering;
bool auto_mode;
bool pump;

void initProperties() {
  ArduinoCloud.setBoardId(DEVICE_LOGIN_NAME);
  ArduinoCloud.setSecretDeviceKey(DEVICE_KEY);
  ArduinoCloud.addProperty(soil_temperature, READ,
    60 * SECONDS, NULL);
  ArduinoCloud.addProperty(soil_moisture, READ,
    10 * SECONDS, NULL);
  ArduinoCloud.addProperty(watering, READWRITE, ON_CHANGE,
    onWateringChange);
  ArduinoCloud.addProperty(auto_mode, READWRITE, ON_CHANGE,
    onAutoModeChange);
  ArduinoCloud.addProperty(pump, READWRITE, ON_CHANGE,
    onPumpChange);
}

WiFiConnectionHandler ArduinoIoTPreferredConnection(SSID, PASS);
