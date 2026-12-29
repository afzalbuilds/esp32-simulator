// Without a bus, the chip does not hear itself, so its error counter goes up until it has to leave. The chips differ in what the driver says then.
#include "driver/twai.h"

void status(const char *when) {
  twai_status_info_t s;
  uint32_t alerts = 0;
  twai_read_alerts(&alerts, 0);
  twai_get_status_info(&s);
  Serial.printf("%s: state %d, out %u, counters %u %u, failed %u, alerts %x\n", when, s.state, (unsigned)s.msgs_to_tx, (unsigned)s.tx_error_counter, (unsigned)s.rx_error_counter, (unsigned)s.tx_failed_count, (unsigned)alerts);
}

void setup() {
  Serial.begin(115200);
  delay(1500);
  twai_general_config_t g = TWAI_GENERAL_CONFIG_DEFAULT(GPIO_NUM_5, GPIO_NUM_4, TWAI_MODE_NORMAL);
  g.alerts_enabled = TWAI_ALERT_ALL;
  twai_timing_config_t t = TWAI_TIMING_CONFIG_500KBITS();
  twai_filter_config_t f = TWAI_FILTER_CONFIG_ACCEPT_ALL();
  Serial.printf("install %s\n", esp_err_to_name(twai_driver_install(&g, &t, &f)));
  Serial.printf("start %s\n", esp_err_to_name(twai_start()));
  twai_message_t m = {};
  m.identifier = 0x123;
  m.data_length_code = 1;
  twai_transmit(&m, 0);
  m.identifier = 0x124;
  twai_transmit(&m, 0);
  delay(500);
  status("alone");
  Serial.printf("recover %s\n", esp_err_to_name(twai_initiate_recovery()));
  delay(100);
  status("after");
}

void loop() { delay(100); }
