// The registers of the pins, for libraries that do not use digitalWrite(). Reading and writing them does the same here.
#pragma once
#include <stdint.h>
#include "sdkconfig.h"
#ifdef __cplusplus
namespace sim {
uint32_t readRegister(int which);
void writeRegister(int which, uint32_t value);
template <int which> struct Register {
  operator uint32_t() const volatile { return readRegister(which); }
  void operator=(uint32_t value) volatile { writeRegister(which, value); }
  void operator|=(uint32_t value) volatile { writeRegister(which, readRegister(which) | value); }
  void operator&=(uint32_t value) volatile { writeRegister(which, readRegister(which) & value); }
  void operator^=(uint32_t value) volatile { writeRegister(which, readRegister(which) ^ value); }
};
template <int which> struct HighRegister { Register<which> val, data; };
}  // namespace sim
struct SimGpioRegisters {
  sim::Register<0> out, out_w1ts_dummy;
  sim::Register<1> out_w1ts;
  sim::Register<2> out_w1tc;
  sim::HighRegister<3> out1;
  sim::HighRegister<4> out1_w1ts;
  sim::HighRegister<5> out1_w1tc;
  sim::Register<6> enable;
  sim::Register<7> enable_w1ts;
  sim::Register<8> enable_w1tc;
  sim::HighRegister<9> enable1;
  sim::HighRegister<10> enable1_w1ts;
  sim::HighRegister<11> enable1_w1tc;
  sim::Register<12> in;
  sim::HighRegister<13> in1;
};
struct SimGpioRegistersVal {   // on the ESP32-C3 and the ESP32-C6 every register has a member "val"
  sim::HighRegister<0> out;
  sim::HighRegister<1> out_w1ts;
  sim::HighRegister<2> out_w1tc;
  sim::HighRegister<6> enable;
  sim::HighRegister<7> enable_w1ts;
  sim::HighRegister<8> enable_w1tc;
  sim::HighRegister<12> in;
};
extern volatile SimGpioRegistersVal simGpioVal;
#if CONFIG_IDF_TARGET_ARCH_RISCV
#define GPIO simGpioVal
#else
extern volatile SimGpioRegisters GPIO;
#endif
#endif
