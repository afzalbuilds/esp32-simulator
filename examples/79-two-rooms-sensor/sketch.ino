// Board 1 of 2: it stands in a room and sends temperature, humidity and the window.
// The tab "Guide" explains it.
// Board 2 is the project "Two rooms: display". Open it in a second window.
#include <DHT.h>
#include <WiFi.h>
#include <esp_now.h>
#include "messages.h"

const char ROOM[] = "Kitchen";              // every room needs its own name, at most 11 letters
const int SENSOR = D2, WINDOW = D3, BUZZER = D10;
const unsigned long EVERY = 3000;           // milliseconds between two reports
const uint8_t EVERYBODY[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};

DHT dht(SENSOR, DHT22);
volatile int beeps = 0;                     // the display wants so many beeps

// Runs when a message arrives. It only writes down the wish: a long job here would stop the radio.
void onReceive(const esp_now_recv_info_t *info, const uint8_t *data, int length) {
  if (length != sizeof(Call)) return;       // not for us, for example the report of another room
  Call call;
  memcpy(&call, data, sizeof(call));
  beeps = constrain(call.beeps, 1, 5);
}

void sendReport(bool open) {
  static uint32_t number = 0;
  Report report = {};
  strlcpy(report.room, ROOM, sizeof(report.room));
  report.celsius = dht.readTemperature();   // "not a number" when the sensor does not answer
  report.humidity = dht.readHumidity();
  delay(2);   // on this chip, a text can get stuck right after the DHT library
  report.open = open;
  report.number = ++number;
  esp_now_send(EVERYBODY, (const uint8_t *)&report, sizeof(report));
  Serial.printf("Report %u: %.1f C, %.0f %%, window %s\n", (unsigned)number,
                report.celsius, report.humidity, open ? "open" : "closed");
}

void setup() {
  Serial.begin(115200);
  pinMode(WINDOW, INPUT_PULLUP);
  pinMode(BUZZER, OUTPUT);
  dht.begin();
  WiFi.mode(WIFI_STA);
  if (esp_now_init() != ESP_OK) Serial.println("ESP-NOW does not start");
  esp_now_register_recv_cb(onReceive);
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, EVERYBODY, 6);
  esp_now_add_peer(&peer);
  Serial.printf("This is the room %s\n", ROOM);
}

void loop() {
  static unsigned long last = 0;
  static bool before = false;
  bool open = digitalRead(WINDOW) == HIGH;  // the magnet is away
  if (open != before || last == 0 || millis() - last > EVERY) {   // a window is urgent, so it does not wait
    before = open;
    last = millis();
    sendReport(open);
  }

  if (beeps > 0) {
    Serial.printf("The display calls: %d beeps\n", beeps);
    for (int left = beeps; left > 0; left--) {
      digitalWrite(BUZZER, HIGH);
      delay(150);
      digitalWrite(BUZZER, LOW);
      delay(100);
    }
    beeps = 0;
  }
  delay(20);
}
