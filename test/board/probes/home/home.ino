// A real Wi-Fi network: a wrong password, the right one, leaving, coming back, names, a web page, the time.
// The name and the password come from a file of the user (compare.mjs --wifi). Never print them here, and no address either: only "yes" or a number.
#include "probe.h"
#include "arduino_secrets.h"
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <WiFiMulti.h>
#include <WiFiUdp.h>
static uint32_t from; static volatile int shown = 0, lastReason = 0, connected = 0, addresses = 0, lost = 0, drops = 0;
void onEvent(arduino_event_id_t e, arduino_event_info_t i) {
  int reason = e == ARDUINO_EVENT_WIFI_STA_DISCONNECTED ? i.wifi_sta_disconnected.reason : 0;
  if (reason) { lastReason = reason; drops = drops + 1; }
  if (e == ARDUINO_EVENT_WIFI_STA_CONNECTED) connected = connected + 1;
  if (e == ARDUINO_EVENT_WIFI_STA_GOT_IP) addresses = addresses + 1;
  if (e == ARDUINO_EVENT_WIFI_STA_LOST_IP) lost = lost + 1;
  if (shown < 40) { shown = shown + 1; Serial.printf("#event %s after %lu ms, reason %d %s\n", WiFi.eventName(e), (unsigned long)(millis() - from), reason, reason ? WiFi.disconnectReasonName((wifi_err_reason_t)reason) : ""); }
}
/** Shows every new status with its time. Ends with the status "until", or after so many ms. */
static int watch(const char *name, uint32_t ms, int until = -1) {
  int last = -1, longest = -1; uint32_t since = millis(), best = 0; String seen;
  while (millis() - from < ms) {
    int s = WiFi.status();
    if (s != last) {
      if (last >= 0 && millis() - since > best) { best = millis() - since; longest = last; }
      Serial.printf("#%s status %d after %lu ms\n", name, s, (unsigned long)(millis() - from));
      if (seen.indexOf(String(" ") + s + " ") < 0) seen += String(" ") + s + " ";
      last = s; since = millis();
    }
    if (s == until) break;
    delay(5);
  }
  if (millis() - since > best) longest = last;
  Serial.printf("=%s.seen %s\n=%s.mostly %d\n", name, seen.c_str(), name, longest);
  return last;
}
static bool join(const char *name, uint32_t ms = 20000) { int s = watch(name, ms, WL_CONNECTED); char key[40]; snprintf(key, sizeof key, "%s.ms", name); num(key, millis() - from); snprintf(key, sizeof key, "%s.status", name); num(key, s); return s == WL_CONNECTED; }
static const char *yes(bool b) { return b ? "yes" : "no"; }

void setup() {
  begin(); WiFi.onEvent(onEvent); WiFi.persistent(false); WiFi.mode(WIFI_STA); delay(100);
  // 1. A wrong password. The number that the user sees, for 15 seconds.
  from = millis(); shown = 0; num("wrong.begin", WiFi.begin(SECRET_SSID, "this-is-wrong-1")); watch("wrong", 15000); num("wrong.reason", lastReason); num("wrong.end", WiFi.status()); say("wrong.ip", "%s", yes(WiFi.localIP() != IPAddress()));
  num("wrong.disconnect", WiFi.disconnect()); delay(500); num("wrong.after", WiFi.status());
  // 2. The right one.
  from = millis(); shown = 0; connected = addresses = lost = 0; num("right.begin", WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS));
  if (!join("right")) { say("stopped", "no connection"); WiFi.disconnect(true, true); return finish(); }
  delay(50); num("right.connected", connected); num("right.addresses", addresses); num("right.lost", lost);
  say("is.connected", "%s", yes(WiFi.isConnected())); say("ip", "%s", yes(WiFi.localIP() != IPAddress())); say("gateway", "%s", yes(WiFi.gatewayIP() != IPAddress())); say("mask", "%s", yes(WiFi.subnetMask() != IPAddress())); say("dns", "%s", yes(WiFi.dnsIP() != IPAddress())); say("dns2", "%s", yes(WiFi.dnsIP(1) != IPAddress()));
  say("ssid.same", "%s", yes(WiFi.SSID() == SECRET_SSID)); say("psk.same", "%s", yes(WiFi.psk() == SECRET_OPTIONAL_PASS)); num("bssid.length", WiFi.BSSIDstr().length()); say("rssi.ok", "%s", yes(WiFi.RSSI() < 0 && WiFi.RSSI() > -100)); say("channel.ok", "%s", yes(WiFi.channel() >= 1 && WiFi.channel() <= 14)); num("heap", ESP.getFreeHeap());
  num("wait.connected", WiFi.waitForConnectResult(1000)); from = millis(); num("begin.again", WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS)); num("begin.again.ms", millis() - from); delay(300); num("begin.again.status", WiFi.status()); join("again");
  // 3. Names, a web page, the time.
  IPAddress ip; from = millis(); num("name", WiFi.hostByName("example.com", ip)); num("name.ms", millis() - from); from = millis(); num("name.again", WiFi.hostByName("example.com", ip)); num("name.again.ms", millis() - from);
  IPAddress none(9, 9, 9, 9); from = millis(); num("name.none", WiFi.hostByName("no-such-name.invalid", none)); num("name.none.ms", millis() - from); say("name.none.ip", "%s", none == IPAddress() ? "empty" : none == IPAddress(9, 9, 9, 9) ? "as before" : "other");
  { HTTPClient h; from = millis(); num("http.begin", h.begin("http://example.com/")); int code = h.GET(); num("http", code); num("http.ms", millis() - from); String body = h.getString(); say("http.body", "%s", yes(body.indexOf("Example Domain") > 0)); say("http.size", "%s", yes(h.getSize() == (int)body.length() || h.getSize() == -1)); h.end(); h.begin("http://example.com/no-such-page"); num("http.404", h.GET()); h.end(); }
  { WiFiClient c; from = millis(); num("tcp", c.connect("example.com", 80)); num("tcp.ms", millis() - from); num("tcp.connected", c.connected()); num("tcp.available", c.available()); num("tcp.read", c.read()); num("tcp.peek", c.peek()); num("tcp.print", c.print("HEAD / HTTP/1.1\r\nHost: example.com\r\nConnection: close\r\n\r\n")); from = millis(); while (!c.available() && millis() - from < 5000) delay(1); say("tcp.answer", "%s", c.readStringUntil(' ').c_str()); from = millis(); while (c.connected() && millis() - from < 5000) { while (c.available()) c.read(); delay(1); } num("tcp.closed", c.connected()); num("tcp.write.closed", c.print("x")); c.stop(); num("tcp.stopped", c.connected()); }
  { WiFiClient c; from = millis(); num("refused", c.connect(WiFi.localIP(), 81)); num("refused.ms", millis() - from); }
  { WiFiClientSecure c; from = millis(); num("tls.nothing", c.connect("example.com", 443)); c.stop(); c.setInsecure(); from = millis(); num("tls", c.connect("example.com", 443)); num("tls.ms", millis() - from); num("tls.heap", ESP.getFreeHeap()); c.stop(); HTTPClient h; WiFiClientSecure s; s.setInsecure(); h.begin(s, "https://example.com/"); num("https", h.GET()); h.end(); s.stop(); s.setCACert("-----BEGIN CERTIFICATE-----\nbm8=\n-----END CERTIFICATE-----\n"); num("tls.badcert", s.connect("example.com", 443)); char text[80]; say("tls.badcert.error", "%s", yes(s.lastError(text, sizeof text) != 0)); }
  { WiFiUDP u; num("udp.begin", u.begin(4210)); num("udp.packet", u.beginPacket("example.com", 9)); num("udp.write", u.print("hello")); num("udp.end", u.endPacket()); num("udp.parse", u.parsePacket()); u.stop(); }
  { struct tm t; configTime(0, 0, "pool.ntp.org"); from = millis(); num("time", getLocalTime(&t, 10000)); num("time.ms", millis() - from); say("time.year", "%s", yes(t.tm_year > 125)); }
  // 4. Leaving, and coming back in each way that sketches use.
  from = millis(); shown = 0; lastReason = drops = lost = 0; num("leave", WiFi.disconnect()); num("leave.status.now", WiFi.status()); delay(300); num("leave.status", WiFi.status()); num("leave.reason", lastReason); say("leave.ip", "%s", yes(WiFi.localIP() != IPAddress())); say("leave.ssid", "[%s]", WiFi.SSID().c_str()); num("leave.rssi", WiFi.RSSI()); { IPAddress a; num("leave.name", WiFi.hostByName("example.com", a)); HTTPClient h; h.begin("http://example.com/"); num("leave.http", h.GET()); } delay(3000); num("leave.stays", WiFi.status()); num("leave.lost", lost);
  from = millis(); shown = 0; num("reconnect", WiFi.reconnect()); join("reconnect");
  from = millis(); shown = 0; lastReason = 0; num("reconnect.while", WiFi.reconnect()); num("reconnect.while.now", WiFi.status()); delay(20); join("while"); num("while.reason", lastReason);
  WiFi.disconnect(true); num("off.mode", WiFi.getMode()); num("off.status", WiFi.status()); delay(200); num("off.status.later", WiFi.status()); from = millis(); shown = 0; num("back.begin", WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS)); join("back");
  WiFi.mode(WIFI_OFF); num("mode.off.status", WiFi.status()); WiFi.mode(WIFI_STA); from = millis(); shown = 0; delay(1500); num("mode.on.status", WiFi.status());
  from = millis(); { WiFiMulti many; many.addAP("no-network-with-this-name", "12345678"); many.addAP(SECRET_SSID, SECRET_OPTIONAL_PASS); num("multi", many.run(15000)); num("multi.ms", millis() - from); }
  // 5. A name that is wrong while the board is in a network.
  from = millis(); shown = 0; lastReason = 0; num("other.begin", WiFi.begin("no-network-with-this-name", "12345678")); watch("other", 6000); num("other.reason", lastReason);
  WiFi.disconnect(true, true); delay(200); finish();
}
void loop() { delay(1000); }
