#pragma once
#include "soc/gpio_struct.h"
#ifdef __cplusplus
#define GPIO_OUT_REG 0
#define GPIO_OUT_W1TS_REG 1
#define GPIO_OUT_W1TC_REG 2
#define GPIO_OUT1_REG 3
#define GPIO_OUT1_W1TS_REG 4
#define GPIO_OUT1_W1TC_REG 5
#define GPIO_ENABLE_REG 6
#define GPIO_ENABLE_W1TS_REG 7
#define GPIO_ENABLE_W1TC_REG 8
#define GPIO_IN_REG 12
#define GPIO_IN1_REG 13
#define REG_READ(r) (sim::readRegister(r))
#define REG_WRITE(r, v) (sim::writeRegister((r), (v)))
#endif
