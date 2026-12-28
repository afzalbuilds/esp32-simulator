// What Update says when something is wrong. The answers were compared with the real firmware: this test runs in both ways.
#include <HTTPUpdate.h>
#include <Update.h>
#include <WiFi.h>
#include <esp_ota_ops.h>

uint8_t piece[5000];

void say(const char *what, bool good) {
  Serial.printf("%s: %d, error %d %s, %u of %u\n", what, good, Update.getError(), Update.errorString(), (unsigned)Update.progress(), (unsigned)Update.size());
}
void place(const char *what, const esp_partition_t *p) {
  if (!p) { Serial.printf("%s: none\n", what); return; }
  Serial.printf("%s: %s, type %d.%d, 0x%x, %u KB\n", what, p->label, p->type, p->subtype, (unsigned)p->address, (unsigned)p->size / 1024);
}

void setup() {
  Serial.begin(115200);
  delay(300);
  place("running", esp_ota_get_running_partition());
  place("next", esp_ota_get_next_update_partition(NULL));
  place("files", esp_partition_find_first(ESP_PARTITION_TYPE_DATA, ESP_PARTITION_SUBTYPE_DATA_SPIFFS, NULL));
  Serial.printf("room %u KB, back %d\n", (unsigned)ESP.getFreeSketchSpace() / 1024, Update.canRollBack());

  Update.onProgress([](size_t now, size_t all) { Serial.printf("[%u/%u]", (unsigned)now, (unsigned)all); });
  say("end before begin", Update.end());
  say("size 0", Update.begin(0));
  say("too big", Update.begin(5000000));
  say("bad command", Update.begin(100, 7));
  say("unknown size", Update.begin());
  say("again", Update.begin(5000));
  Update.abort();
  say("abort", false);

  piece[0] = 0xE9;
  Update.begin(5000);
  Serial.printf("too much %u\n", (unsigned)Update.write(piece, 5001 > sizeof piece ? sizeof piece : 5001));
  say("all", Update.isFinished());
  Update.abort();
  Update.begin(3000);
  Serial.printf("too much %u\n", (unsigned)Update.write(piece, 5000));
  say("space", false);
  Update.begin(5000);
  Update.write(piece, 4999);
  say("one is missing", Update.end());
  Update.begin(5000);
  piece[0] = 1;
  Update.write(piece, 5000);
  say("wrong first byte", Update.end());
  piece[0] = 0xE9;
  Update.begin(5000);
  Serial.printf("md5 short %d, right length %d\n", Update.setMD5("12"), Update.setMD5("0123456789abcdef0123456789abcdef"));
  Update.write(piece, 5000);
  say("md5", Update.end());
  Update.begin(5000);
  Update.write(piece, 5000);
  say("not a program", Update.end());
  Update.clearError();
  say("cleared", !Update.hasError());

  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(100);
  WiFiClient client;
  httpUpdate.onStart([] { Serial.println("start"); });
  const char *files[] = {"missing", "same", "text", "nothing", "broken"};
  for (const char *file : files) {
    int r = httpUpdate.update(client, String("http://updates.example/") + file, "1.0");
    Serial.printf("%s: %d, error %d %s\n", file, r, httpUpdate.getLastError(), httpUpdate.getLastErrorString().c_str());
  }
  Serial.println("DONE");
}

void loop() {}
