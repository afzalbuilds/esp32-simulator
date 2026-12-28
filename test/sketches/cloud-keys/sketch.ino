#include <WiFi.h>
#include "thingProperties.h"

// A sketch as Arduino Cloud makes it: it uses the names of its keys, and no line says where they are.
void setup() {
  Serial.begin(115200);
  hello(SSID);
  Serial.println(strlen(SECRET_OPTIONAL_PASS));
  Serial.println(WiFi.macAddress().length());
}

void loop() { delay(10); }

void hello(const char *name) { Serial.printf("The network is %s.\n", name); }
