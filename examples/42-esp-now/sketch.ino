// ESP-NOW sends small messages from board to board. It works without a router and without the internet.
#include <WiFi.h>
#include <esp_now.h>

const int BUTTON = 4, LAMP = 18;
const uint8_t EVERYBODY[6] = {0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF};   // or the address of one board

struct Message {
  bool pressed;
  uint32_t number;
};

// Runs when a message arrives.
void onReceive(const esp_now_recv_info_t *info, const uint8_t *data, int length) {
  if (length != sizeof(Message)) return;
  Message message;
  memcpy(&message, data, sizeof(message));
  digitalWrite(LAMP, message.pressed);
  Serial.printf("Message %u: button %s\n", (unsigned)message.number, message.pressed ? "pressed" : "free");
}

void setup() {
  Serial.begin(115200);
  pinMode(BUTTON, INPUT_PULLUP);
  pinMode(LAMP, OUTPUT);

  WiFi.mode(WIFI_STA);
  if (esp_now_init() != ESP_OK) {
    Serial.println("ESP-NOW does not start");
    return;
  }
  esp_now_register_recv_cb(onReceive);

  esp_now_peer_info_t peer = {};
  memcpy(peer.peer_addr, EVERYBODY, 6);
  esp_now_add_peer(&peer);
  Serial.println("My address is " + WiFi.macAddress());
}

void loop() {
  static bool before = false;
  static uint32_t number = 0;
  bool pressed = digitalRead(BUTTON) == LOW;
  if (pressed != before) {
    before = pressed;
    Message message = {pressed, ++number};
    esp_now_send(EVERYBODY, (const uint8_t *)&message, sizeof(message));
  }
  delay(20);
}
