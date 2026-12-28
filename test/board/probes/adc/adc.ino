// The curve of the analog inputs. The analog output DAC1 is on GPIO 25, and the analog input ADC2 reads the same pin: a known voltage without a wire.
#include "probe.h"
#include <driver/dac_oneshot.h>
#include <esp_adc/adc_oneshot.h>
#include <esp_adc/adc_cali_scheme.h>
#include <soc/rtc_io_reg.h>
#include <soc/sens_reg.h>
/** Every reading of the driver switches the DAC off. So the driver reads once and prepares everything, and these readings start the converter directly. */
static int direct() {
  REG_CLR_BIT(SENS_SAR_MEAS_START2_REG, SENS_MEAS2_START_SAR); REG_SET_BIT(SENS_SAR_MEAS_START2_REG, SENS_MEAS2_START_FORCE | SENS_SAR2_EN_PAD_FORCE | SENS_MEAS2_START_SAR);
  for (int i = 0; i < 10000 && !(REG_READ(SENS_SAR_MEAS_START2_REG) & SENS_MEAS2_DONE_SAR); i++) {}
  return REG_READ(SENS_SAR_MEAS_START2_REG) & SENS_MEAS2_DATA_SAR;
}
void setup() {
  begin(); dac_oneshot_handle_t dac = nullptr; dac_oneshot_config_t dc = {.chan_id = DAC_CHAN_0}; adc_oneshot_unit_handle_t adc; adc_oneshot_unit_init_cfg_t ac = {}; ac.unit_id = ADC_UNIT_2; adc_oneshot_new_unit(&ac, &adc);
  const adc_atten_t atten[] = {ADC_ATTEN_DB_0, ADC_ATTEN_DB_2_5, ADC_ATTEN_DB_6, ADC_ATTEN_DB_12}; const char *names[] = {"0db", "2.5db", "6db", "12db"};
  for (int a = 0; a < 4; a++) {
    adc_oneshot_chan_cfg_t cc = {}; cc.atten = atten[a]; cc.bitwidth = ADC_BITWIDTH_12; adc_oneshot_config_channel(adc, ADC_CHANNEL_8, &cc);
    adc_cali_handle_t cali = nullptr; adc_cali_line_fitting_config_t lc = {}; lc.unit_id = ADC_UNIT_2; lc.atten = atten[a]; lc.bitwidth = ADC_BITWIDTH_12; esp_err_t e = adc_cali_create_scheme_line_fitting(&lc, &cali); if (!a) say("calibration", "%s", esp_err_to_name(e));
    if (dac) dac_oneshot_del_channel(dac);
    dac_oneshot_new_channel(&dc, &dac); int raw = 0; adc_oneshot_read(adc, ADC_CHANNEL_8, &raw); REG_SET_FIELD(SENS_SAR_MEAS_WAIT2_REG, SENS_FORCE_XPD_SAR, 3); REG_SET_BIT(RTC_IO_PAD_DAC1_REG, RTC_IO_PDAC1_XPD_DAC | RTC_IO_PDAC1_DAC_XPD_FORCE); delay(2);
    say("#registers", "dac %08lx, start %08lx, wait %08lx, atten %08lx, control %08lx", (unsigned long)REG_READ(RTC_IO_PAD_DAC1_REG), (unsigned long)REG_READ(SENS_SAR_MEAS_START2_REG), (unsigned long)REG_READ(SENS_SAR_MEAS_WAIT2_REG), (unsigned long)REG_READ(SENS_SAR_ATTEN2_REG), (unsigned long)REG_READ(SENS_SAR_READ_CTRL2_REG));
    for (int v = 0; v < 256; v += v < 40 || v > 207 ? 4 : 8) {
      dac_oneshot_output_voltage(dac, v); delay(2); long sum = 0; int low = 9999, high = 0, mv = 0; direct(); for (int i = 0; i < 128; i++) { raw = direct(); sum += raw; low = min(low, raw); high = max(high, raw); }
      if (cali) adc_cali_raw_to_voltage(cali, sum / 128, &mv); char n[30]; snprintf(n, sizeof n, "curve.%s.%d", names[a], v); say(n, "%.1f %d %d", sum / 128.0, high - low, mv);
    }
  }
  finish();
}
void loop() { delay(1000); }
