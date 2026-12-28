// Two boards find each other with a message to everybody. Then each one talks only with the other, and hears if a message arrived.
#include <WiFi.h>
#include <esp_now.h>

const uint8_t EVERYBODY[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};
uint8_t other[6];
volatile bool found = false, told = false;
volatile int arrived = -1;
uint8_t block[250];

void onReceive(const esp_now_recv_info_t *info, const uint8_t *data, int length) {
  if (length != 250 && (length != 5 || memcmp(data, "Hello", 5))) return;   // from the boards of another test
  if (!found) { memcpy(other, info->src_addr, 6); found = true; }
  if (length != 250) return;
  bool good = true;
  for (int i = 0; i < 250; i++) if (data[i] != (uint8_t)(i * 7 + 1)) good = false;
  Serial.println(good ? "A long message came, every byte is right" : "A long message came with mistakes");
}
void onSent(const esp_now_send_info_t *info, esp_now_send_status_t status) { arrived = status == ESP_NOW_SEND_SUCCESS; }

bool add(const uint8_t *address) {
  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, address, 6);
  return esp_now_add_peer(&peer) == ESP_OK;
}

void setup() {
  Serial.begin(115200);
  WiFi.mode(WIFI_STA);
  if (esp_now_init() != ESP_OK) { Serial.println("ESP-NOW does not start"); return; }
  esp_now_register_recv_cb(onReceive);
  esp_now_register_send_cb(onSent);
  add(EVERYBODY);
  for (int i = 0; i < 250; i++) block[i] = i * 7 + 1;
  Serial.println("Ready");
}

void loop() {
  if (!found) { esp_now_send(EVERYBODY, (const uint8_t *)"Hello", 5); delay(200); return; }
  if (!told) { told = true; esp_now_send(EVERYBODY, (const uint8_t *)"Hello", 5); delay(50); Serial.println(add(other) ? "Found the other board" : "Cannot add the other board"); }
  arrived = -1;
  esp_now_send(other, block, 250);
  for (int i = 0; i < 200 && arrived < 0; i++) delay(10);
  Serial.println(arrived < 0 ? "No answer from the radio" : arrived ? "It arrived" : "It got lost");
  delay(300);
}
