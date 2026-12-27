#pragma once
#include "soc/gpio_reg.h"
#include "soc/soc_caps.h"
#include "esp_bit_defs.h"
#include "esp_random.h"
// Many sketches switch off the brownout detector with this line. There is no brownout here, so nothing happens.
#define RTC_CNTL_BROWN_OUT_REG 0x3ff480d4
#define WRITE_PERI_REG(address, value) do { (void)(address); (void)(value); } while (0)
#define READ_PERI_REG(address) ((address) == 0x3ff75144 ? esp_random() : 0u)   // the register with random numbers
