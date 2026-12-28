// FastLED talks directly to the chip. But it also has a mode for computers without any chip. The simulator uses this mode, and
// takes the colors at the place where FastLED only pretends to send them.
#ifdef SIM_LIBRARY_FastLED
#define SIM_RAW_PINS   // its numbers are those of the GPIOs, on every board
#endif
#ifdef __cplusplus
#include <Arduino.h>
#if !__has_include(<platforms/stub/clockless_channel_engine_stub.h>) || !__has_include(<platforms/shared/bitbang/bus_traits.h>)
#error The simulator needs a newer version of FastLED. Install FastLED again in the tab Libraries.
#else
#include "chip_off.h"
#define FASTLED_STUB_IMPL
#define FASTLED_NO_ARDUINO_STUBS
#include <platforms/stub/stub_gpio.h>
typedef volatile fl::u32 RoReg, RwReg;
namespace fl { namespace stub {
inline void simShow(int pin, fl::span<const u8> data, const fl::ChipsetTimingConfig &) { simStrip(pin, data.data(), data.size()); }
} }
#define simulateWS2812Output simShow
#include <platforms/stub/clockless_channel_engine_stub.h>
#undef simulateWS2812Output
#include <platforms/shared/bitbang/bitbang_channel_driver.h>
#define BitBangChannelDriver stub::ClocklessChannelEngineStub   // this one sends the colors with the function above
#include <platforms/shared/bitbang/bus_traits.h>
#undef BitBangChannelDriver
#ifdef SIM_LIBRARY_FastLED
extern "C" void pinMode(uint8_t pin, uint8_t mode) __attribute__((weak));   // FastLED has an empty one for computers. The real one wins.
#else   // the sketch and the other libraries are on an ESP32 again
#include <FastLED.h>
#include "chip_on.h"
#endif
#endif
#endif
