// A plant that gets water by itself. Between two looks at the soil the board sleeps.
// The tab "Guide" explains it.
#include <ArduinoMqttClient.h>
#include <WiFi.h>
#include "arduino_secrets.h"   // name and password of the router

const int SOIL = A0, PUMP = D10;
const int DRY = 2600, WET = 1100;           // millivolts, measured in dry air and in water
const unsigned long LONGEST = 4000;         // the pump never runs longer than 4 seconds at once
const uint64_t SLEEP = 10;                  // seconds. A real plant needs one look per hour: 3600

const char BROKER[] = "broker.hivemq.com";  // a free broker for tests. Everybody can read there!
const String TOPIC = "tuts/my-plant-1/";    // choose your own name, so that nobody else has the same one

// These values stay in deep sleep. All other variables begin new.
RTC_DATA_ATTR int looks = 0;                // how often the board looked at the soil
RTC_DATA_ATTR int watered = 0;              // how often the pump ran
RTC_DATA_ATTR int limit = 30;               // below this value the plant gets water

WiFiClient net;
MqttClient mqtt(net);

int moisture() {
  int sum = 0;
  for (int i = 0; i < 16; i++) sum += analogReadMilliVolts(SOIL);   // the middle of 16 values jumps less
  return constrain(map(sum / 16, DRY, WET, 0, 100), 0, 100);
}

/** Gives water until the soil is wet, or until the safety time is over. */
void giveWater() {
  watered++;
  Serial.println("The soil is dry: pump on");
  digitalWrite(PUMP, HIGH);
  for (unsigned long start = millis(); millis() - start < LONGEST && moisture() < limit + 20;) delay(50);
  digitalWrite(PUMP, LOW);
  Serial.println("Pump off");
}

/** Without Wi-Fi the plant still gets its water. So nothing here waits forever. */
bool connectAll() {
  WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS);
  for (int i = 0; i < 100 && WiFi.status() != WL_CONNECTED; i++) delay(100);
  if (WiFi.status() != WL_CONNECTED) return false;
  mqtt.setId("tuts-" + String((uint32_t)ESP.getEfuseMac(), HEX));   // every board needs its own name
  return mqtt.connect(BROKER, 1883);
}

void send(const char *name, int value) {
  mqtt.beginMessage(TOPIC + name, true);    // true: the broker keeps the newest value
  mqtt.print(value);
  mqtt.endMessage();
}

// Runs when a message comes. Do not use mqtt.parseMessage() here: it loses a message
// that comes together with the answer of the broker.
void onLimit(int size) {
  int wish = mqtt.readString().toInt();
  if (wish < 5 || wish > 80 || wish == limit) return;
  limit = wish;
  Serial.printf("New limit: %d %%\n", limit);
}

/** You can change the limit from your phone. The broker keeps your message while the board sleeps. */
void readLimit() {
  mqtt.onMessage(onLimit);
  mqtt.subscribe(TOPIC + "limit");
  for (unsigned long start = millis(); millis() - start < 1000; delay(10)) mqtt.poll();
}

void setup() {
  pinMode(PUMP, OUTPUT);
  digitalWrite(PUMP, LOW);
  Serial.begin(115200);
  looks++;

  int before = moisture();
  Serial.printf("Look number %d: the soil has %d %%\n", looks, before);
  if (before < limit) giveWater();

  if (connectAll()) {
    send("soil", moisture());
    send("watered", watered);
    readLimit();
    mqtt.stop();
    Serial.println("Values sent");
  } else {
    Serial.println("No connection. The plant is fine without it.");
  }

  Serial.printf("Good night, %d seconds\n", (int)SLEEP);
  Serial.flush();
  esp_sleep_enable_timer_wakeup(SLEEP * 1000000ULL);
  esp_deep_sleep_start();                   // after the sleep, setup() runs again
}

void loop() {}                              // the board never comes here
