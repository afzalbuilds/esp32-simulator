// Board 2 of 2: it shows all rooms on its display, and calls a room when you touch it.
// The tab "Guide" explains it.
// Board 1 is the project "Two rooms: sensor". Open it in a second window.
#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
#include <WiFi.h>
#include <esp_now.h>
#include "messages.h"
#include "touch.h"

SPIClass screenBus(HSPI), touchBus(VSPI);        // the display and its touch panel have a bus each
Adafruit_ILI9341 screen(&screenBus, 2, 15);      // the bus, DC, CS
Touch touch(33, 36);                             // T_CS, T_IRQ
const int SCREEN_LIGHT = 21;

const int MOST = 3, HIGH_OF_ROOM = 66;           // so many rooms fit on the display
const unsigned long TOO_OLD = 10000;             // after 10 seconds without news, the values are old

struct Mail { uint8_t address[6]; Report report; };
struct Room { Mail mail; unsigned long heard; uint32_t lost; bool old; };
Room rooms[MOST];
int known = 0;
QueueHandle_t mailbox;                           // from the radio to loop()

// Runs when a message arrives. It must be quick, so it only puts the message into the mailbox.
void onReceive(const esp_now_recv_info_t *info, const uint8_t *data, int length) {
  if (length != sizeof(Report)) return;
  Mail mail;
  memcpy(mail.address, info->src_addr, 6);
  memcpy(&mail.report, data, sizeof(Report));
  mail.report.room[sizeof(mail.report.room) - 1] = 0;   // never trust a text from the radio
  xQueueSend(mailbox, &mail, 0);
}

void draw(int i) {
  const Room &room = rooms[i];
  const Report &r = room.mail.report;
  int y = 34 + i * (HIGH_OF_ROOM + 2);
  uint16_t back = room.old ? 0x4208 : r.open ? 0xA000 : ILI9341_NAVY;   // gray, red, blue
  screen.fillRoundRect(4, y, 312, HIGH_OF_ROOM, 8, back);
  screen.setTextColor(ILI9341_WHITE);
  screen.setTextSize(2);
  screen.setCursor(14, y + 8);
  screen.print(r.room);
  screen.setCursor(170, y + 8);
  if (isnan(r.celsius)) screen.print("no sensor");
  else screen.printf("%.1f C %.0f%%", r.celsius, r.humidity);
  screen.setCursor(14, y + 38);
  screen.print(room.old ? "No news" : r.open ? "Window open" : "Window closed");
  screen.drawRoundRect(236, y + 30, 70, 30, 6, ILI9341_WHITE);
  screen.setCursor(247, y + 38);
  screen.print("Call");
}

void take(const Mail &mail) {
  int i = 0;
  while (i < known && strcmp(rooms[i].mail.report.room, mail.report.room)) i++;
  if (i == MOST) return;                         // no place for one more room
  if (i == known) {
    known++;
    rooms[i] = {};
    Serial.printf("New room: %s\n", mail.report.room);
    esp_now_peer_info_t peer = {};               // the address is necessary for the call
    memcpy(peer.peer_addr, mail.address, 6);
    if (!esp_now_is_peer_exist(mail.address)) esp_now_add_peer(&peer);
  } else if (mail.report.number > rooms[i].mail.report.number + 1) {
    rooms[i].lost += mail.report.number - rooms[i].mail.report.number - 1;
    Serial.printf("%s: %u messages lost\n", mail.report.room, (unsigned)rooms[i].lost);
  }
  rooms[i].mail = mail;
  rooms[i].heard = millis();
  rooms[i].old = false;
  Serial.printf("%s: %.1f C, window %s\n", mail.report.room, mail.report.celsius,
                mail.report.open ? "open" : "closed");
  draw(i);
}

void setup() {
  Serial.begin(115200);
  mailbox = xQueueCreate(8, sizeof(Mail));
  screenBus.begin(14, 12, 13, 15);               // SCK, MISO, MOSI, CS
  screen.begin();
  screen.setRotation(1);                         // 320 wide, 240 high
  screen.fillScreen(ILI9341_BLACK);
  screen.setTextColor(ILI9341_YELLOW);
  screen.setTextSize(2);
  screen.setCursor(10, 10);
  screen.print("My rooms");
  pinMode(SCREEN_LIGHT, OUTPUT);
  digitalWrite(SCREEN_LIGHT, HIGH);
  touchBus.begin(25, 39, 32, 33);
  touch.begin(touchBus);
  touch.edges(200, 3700, 240, 3800);             // your own board has other numbers, see touch.h

  WiFi.mode(WIFI_STA);
  if (esp_now_init() != ESP_OK) Serial.println("ESP-NOW does not start");
  esp_now_register_recv_cb(onReceive);
  Serial.println("Waiting for the rooms");
}

void loop() {
  Mail mail;
  while (xQueueReceive(mailbox, &mail, 0)) take(mail);

  for (int i = 0; i < known; i++) {
    if (!rooms[i].old && millis() - rooms[i].heard > TOO_OLD) {
      rooms[i].old = true;
      Serial.printf("%s: no news\n", rooms[i].mail.report.room);
      draw(i);
    }
  }

  static bool before = false;
  int x, y;
  bool touched = touch.read(x, y);
  if (touched && !before && x > 220 && y > 34) {
    int i = (y - 34) / (HIGH_OF_ROOM + 2);
    if (i < known) {
      Call call = {2};
      esp_now_send(rooms[i].mail.address, (const uint8_t *)&call, sizeof(call));
      Serial.printf("Calling %s\n", rooms[i].mail.report.room);
    }
  }
  before = touched;
  delay(20);
}
