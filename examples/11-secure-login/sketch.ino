// A real encrypted connection to the Arduino Cloud server.
// The device ID and the key are invented, so the right answer
// of the server is "no".
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <ArduinoMqttClient.h>
#include "root_ca.h"          // checks that the server is real

const char SERVER[] = "iot.arduino.cc";
const char DEVICE_ID[] = "11111111-2222-4333-8444-555555555555";
const char KEY[] = "placeholder-not-a-real-key";

WiFiClientSecure secure;
MqttClient mqtt(secure);

void setup() {
  Serial.begin(115200);
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  Serial.println("Wi-Fi is connected");

  secure.setCACert(ROOT_CA);
  if (!secure.connect(SERVER, 8884)) {
    Serial.println("No encrypted connection");
    return;
  }
  Serial.println("The connection is encrypted");
  secure.stop();

  mqtt.setId(DEVICE_ID);
  mqtt.setUsernamePassword(DEVICE_ID, KEY);
  if (mqtt.connect(SERVER, 8884)) Serial.println("Logged in");
  else Serial.printf("Login refused, code %d\n",
                     mqtt.connectError());
}

void loop() {}
