// The numbers of WiFi.status(), as they were measured on a real board with a real router on 28 December 2026.
#include <HTTPClient.h>
#include <WiFi.h>

volatile int reason = 0;

void onEvent(arduino_event_id_t event, arduino_event_info_t info) {
  if (event == ARDUINO_EVENT_WIFI_STA_DISCONNECTED && !reason) reason = info.wifi_sta_disconnected.reason;
}

// Every new number, until the board is in the network or the time is over. 1 is only there for some milliseconds, so it can be missed: not shown.
void watch(const char *name, unsigned long ms) {
  unsigned long from = millis();
  int last = -1;
  Serial.printf("%s:", name);
  while (millis() - from < ms && last != WL_CONNECTED) {
    int now = WiFi.status();
    if (now != last && now != WL_NO_SSID_AVAIL) {
      Serial.printf(" %d", now);
      last = now;
    }
    delay(5);
  }
  Serial.printf(", reason %d\n", reason);
}

void setup() {
  Serial.begin(115200);
  Serial.printf("before: %d\n", WiFi.status());
  WiFi.onEvent(onEvent);
  WiFi.mode(WIFI_STA);
  delay(100);
  Serial.printf("station: %d\n", WiFi.status());

  WiFi.begin("Simulator-WiFi", "wrong-password");
  watch("wrong password", 5000);
  WiFi.disconnect();
  delay(100);

  reason = 0;
  WiFi.begin("no-network-with-this-name", "12345678");
  watch("wrong name", 4000);
  WiFi.disconnect();
  delay(100);

  reason = 0;
  WiFi.begin("Simulator-WiFi", "12345678");
  watch("right", 8000);

  HTTPClient http;
  http.begin("http://example.com/");
  int code = http.GET(), length = http.getString().length();
  Serial.printf("page: %d, %s\n", code, length > 0 && (http.getSize() == length || http.getSize() == -1) ? "size right" : "size wrong");
  http.end();

  reason = 0;
  WiFi.begin("Simulator-WiFi", "12345678");  // the board is already there. It leaves and joins again
  delay(50);
  watch("again", 8000);

  reason = 0;
  WiFi.disconnect();
  delay(100);
  Serial.printf("left: %d, reason %d\n", WiFi.status(), reason);
  reason = 0;
  WiFi.reconnect();
  watch("reconnect", 8000);
  Serial.println("ready");
}

void loop() { delay(100); }
