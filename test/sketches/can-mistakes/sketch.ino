// The rules of the CAN bus and of its driver, told by commands: go, start, stop, off, send, many, read, clear, status, alerts, recover.
#include "driver/twai.h"

const char *word_(esp_err_t e) { static char b[40]; snprintf(b, sizeof b, "%s", esp_err_to_name(e)); return b; }

void go(int kbit, char mode, unsigned code, unsigned mask, int single, int out, int in) {
  twai_general_config_t g = TWAI_GENERAL_CONFIG_DEFAULT(GPIO_NUM_5, GPIO_NUM_4, mode == 'a' ? TWAI_MODE_NO_ACK : mode == 'l' ? TWAI_MODE_LISTEN_ONLY : TWAI_MODE_NORMAL);
  g.tx_queue_len = out; g.rx_queue_len = in; g.alerts_enabled = TWAI_ALERT_ALL;
  twai_timing_config_t t = TWAI_TIMING_CONFIG_500KBITS(), t125 = TWAI_TIMING_CONFIG_125KBITS(), t1000 = TWAI_TIMING_CONFIG_1MBITS(), t50 = TWAI_TIMING_CONFIG_50KBITS();
  if (kbit == 125) t = t125;
  if (kbit == 1000) t = t1000;
  if (kbit == 50) t = t50;
  if (kbit == 1) { t.quanta_resolution_hz = 0; t.brp = 5; }   // there is no such speed
  if (kbit == 2) t.tseg_1 = 30;                               // the driver does not see this mistake
  twai_filter_config_t f = {code, mask, single != 0};
  esp_err_t a = twai_driver_install(&g, &t, &f);
  Serial.printf("install %s", word_(a));
  Serial.printf(", start %s\n", word_(twai_start()));
}
twai_message_t frame(unsigned id, unsigned flags, int dlc) {
  twai_message_t m = {};
  m.flags = flags; m.identifier = id; m.data_length_code = dlc;
  for (int i = 0; i < dlc && i < 8; i++) m.data[i] = 0x10 * i + dlc;
  return m;
}
void status() {
  twai_status_info_t s;
  esp_err_t e = twai_get_status_info(&s);
  if (e != ESP_OK) { Serial.printf("status %s\n", word_(e)); return; }
  Serial.printf("state %d, out %u, in %u, counters %u %u, failed %u, missed %u, lost %u, errors %s\n", s.state, (unsigned)s.msgs_to_tx, (unsigned)s.msgs_to_rx, (unsigned)s.tx_error_counter, (unsigned)s.rx_error_counter, (unsigned)s.tx_failed_count,
    (unsigned)s.rx_missed_count, (unsigned)s.arb_lost_count, s.bus_error_count ? "yes" : "no");
}

void setup() { Serial.begin(115200); Serial.setTimeout(50); Serial.println("ready"); }
void loop() {
  if (!Serial.available()) { delay(1); return; }
  String line = Serial.readStringUntil('\n');
  line.trim();
  unsigned a = 0, b = 0; int c = 0, d = 0, e = 0, f = 0; char m = 'n';
  const char *s = line.c_str();
  if (sscanf(s, "go %d %c %x %x %d %d %d", &c, &m, &a, &b, &d, &e, &f) == 7) go(c, m, a, b, d, e, f);
  else if (sscanf(s, "go %d %c", &c, &m) == 2) go(c, m, 0, 0xFFFFFFFF, 1, 5, 5);
  else if (sscanf(s, "send %x %u %d", &a, &b, &c) == 3) { twai_message_t t = frame(a, b, c); Serial.printf("send %s\n", word_(twai_transmit(&t, 50))); }
  else if (sscanf(s, "many %x %d %d", &a, &c, &d) == 3) {   // so many frames, one after the other
    unsigned long start = micros();
    int good = 0;
    for (int i = 0; i < c; i++) { twai_message_t t = frame(a, 0, d); good += twai_transmit(&t, 1000) == ESP_OK; }
    twai_status_info_t w;
    do twai_get_status_info(&w); while (w.msgs_to_tx);
    Serial.printf("many %d in %lu us each\n", good, (micros() - start) / c);
  } else if (line == "read") {
    twai_message_t t;
    esp_err_t r = twai_receive(&t, 500);
    if (r != ESP_OK) Serial.printf("read %s\n", word_(r));
    else { Serial.printf("got %X flags %u dlc %d:", (unsigned)t.identifier, (unsigned)(t.flags & 3), t.data_length_code); for (int i = 0; i < t.data_length_code && i < 8 && !t.rtr; i++) Serial.printf(" %02X", t.data[i]); Serial.println("."); }
  } else if (line == "alerts") { uint32_t x = 0; esp_err_t r = twai_read_alerts(&x, 100); Serial.printf("alerts %05X %s\n", (unsigned)x, word_(r)); }
  else if (line == "status") status();
  else if (line == "start") Serial.printf("start %s\n", word_(twai_start()));
  else if (line == "stop") Serial.printf("stop %s\n", word_(twai_stop()));
  else if (line == "off") Serial.printf("off %s\n", word_(twai_driver_uninstall()));
  else if (line == "clear") Serial.printf("clear %s %s\n", twai_clear_transmit_queue() == ESP_OK ? "ok" : "no", twai_clear_receive_queue() == ESP_OK ? "ok" : "no");
  else if (line == "recover") Serial.printf("recover %s\n", word_(twai_initiate_recovery()));
  else Serial.println("what?");
}
