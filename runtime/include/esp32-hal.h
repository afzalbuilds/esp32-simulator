// The functions of the ESP32 core 3.x that C and C++ files can use. Names and arguments as in the public documentation.
#pragma once
#include <math.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "sdkconfig.h"
#include "esp_arduino_version.h"
#include "esp_attr.h"
#include "esp_bit_defs.h"
#include "esp_sleep.h"
#include "esp_system.h"
#include "esp_timer.h"
#include "esp32-hal-log.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "freertos/queue.h"
#include "freertos/timers.h"
#include "freertos/semphr.h"
#include "freertos/task.h"

#define HIGH 0x1
#define LOW 0x0
#define INPUT 0x01
#define OUTPUT 0x03
#define PULLUP 0x04
#define INPUT_PULLUP 0x05
#define PULLDOWN 0x08
#define INPUT_PULLDOWN 0x09
#define OPEN_DRAIN 0x10
#define OUTPUT_OPEN_DRAIN 0x13
#define ANALOG 0xC0
#define DISABLED 0x00
#define RISING 0x01
#define FALLING 0x02
#define CHANGE 0x03
#define ONLOW 0x04
#define ONHIGH 0x05
#define ONLOW_WE 0x0C
#define ONHIGH_WE 0x0D

#define NUM_DIGITAL_PINS SOC_GPIO_PIN_COUNT
#if CONFIG_IDF_TARGET_ESP32C3
#define NUM_ANALOG_INPUTS 6
#elif CONFIG_IDF_TARGET_ESP32C6
#define NUM_ANALOG_INPUTS 7
#elif CONFIG_IDF_TARGET_ESP32S3
#define NUM_ANALOG_INPUTS 20
#else
#define NUM_ANALOG_INPUTS 16
#endif
#define F_CPU (CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ * 1000000L)
#define digitalPinIsValid(pin) ((pin) >= 0 && (pin) < SOC_GPIO_PIN_COUNT && ((SOC_GPIO_VALID_GPIO_MASK) >> (pin) & 1))
#define digitalPinCanOutput(pin) ((pin) >= 0 && (pin) < SOC_GPIO_PIN_COUNT && ((SOC_GPIO_VALID_OUTPUT_GPIO_MASK) >> (pin) & 1))
#define digitalPinToInterrupt(pin) (pin)
#define digitalPinHasPWM(pin) digitalPinCanOutput(pin)
#define digitalPinToTouchChannel(pin) simTouchChannel(digitalPinToGPIONumber(pin))
#define NOT_A_PIN -1
#define NOT_A_PORT -1
#define NOT_AN_INTERRUPT -1
// The board has two groups of pins: 0 to 31, and 32 and higher.
#define digitalPinToPort(pin) ((digitalPinToGPIONumber(pin) > 31) ? 1 : 0)
#define digitalPinToBitMask(pin) (1UL << (digitalPinToGPIONumber(pin) & 31))
// Writing through these pointers works too, but only the last value before the next call of a function counts.
#define portOutputRegister(port) (&simPortOut[(port) ? 1 : 0])
#define portInputRegister(port) (simPortInput((port) ? 1 : 0))
#define analogInputToDigitalPin(p) (p)
#define analogPinToChannel(p) (p)

#ifdef __cplusplus
extern "C" {
#endif
extern volatile uint32_t simPortOut[2];
volatile uint32_t *simPortInput(int group);
typedef void (*voidFuncPtr)(void);
typedef void (*voidFuncPtrArg)(void *);

// On most boards a sketch writes the numbers of the GPIOs. On the others these two find the GPIO for a pin, and the pin for a GPIO.
#if defined(SIM_NUMBERS) || defined(SIM_CORE)
int8_t digitalPinToGPIONumber(int8_t number);
int8_t gpioNumberToDigitalPin(int8_t gpio);
#else
#define digitalPinToGPIONumber(pin) (pin)
#define gpioNumberToDigitalPin(gpio) (gpio)
#endif
void pinMode(uint8_t pin, uint8_t mode);
void digitalWrite(uint8_t pin, uint8_t value);
int digitalRead(uint8_t pin);
void detachInterrupt(uint8_t pin);
void enableInterrupt(uint8_t pin);
void disableInterrupt(uint8_t pin);
void attachInterruptArg(uint8_t pin, voidFuncPtrArg handler, void *arg, int mode);

uint32_t millis(void);
uint32_t micros(void);
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
void yield(void);
uint32_t esp_cpu_get_cycle_count(void);
uint32_t getCpuFrequencyMhz(void);
bool setCpuFrequencyMhz(uint32_t mhz);
uint32_t getApbFrequency(void);
uint32_t getXtalFrequencyMhz(void);
float temperatureRead(void);
bool psramFound(void);
bool psramInit(void);
void *ps_malloc(size_t size);   // NULL without PSRAM
void *ps_calloc(size_t count, size_t size);
void *ps_realloc(void *old, size_t size);
bool btStart(void);
bool btStop(void);
bool btStarted(void);
void enableLoopWDT(void);
void disableLoopWDT(void);
void feedLoopWDT(void);
bool enableCore0WDT(void);
bool disableCore0WDT(void);
bool enableCore1WDT(void);
bool disableCore1WDT(void);

// ----- analog -----
typedef enum { ADC_0db, ADC_2_5db, ADC_6db, ADC_11db, ADC_ATTENDB_MAX } adc_attenuation_t;
#define ADC_ATTEN_DB_0 ADC_0db
#define ADC_ATTEN_DB_11 ADC_11db
#define ADC_ATTEN_DB_12 ADC_11db
uint16_t analogRead(uint8_t pin);
uint32_t analogReadMilliVolts(uint8_t pin);
void analogReadResolution(uint8_t bits);
void analogSetAttenuation(adc_attenuation_t attenuation);
void analogSetPinAttenuation(uint8_t pin, adc_attenuation_t attenuation);
bool adcAttachPin(uint8_t pin);
void analogSetWidth(uint8_t bits);
int hallRead(void) __attribute__((error("hallRead() does not exist any more since version 3 of the ESP32 core.")));
void analogWrite(uint8_t pin, int value);
void analogWriteResolution(uint8_t pin, uint8_t bits);
void analogWriteFrequency(uint8_t pin, uint32_t frequency);
#if SOC_DAC_SUPPORTED   // only the first ESP32 has real analog outputs
bool dacWrite(uint8_t pin, uint8_t value);
bool dacDisable(uint8_t pin);
#endif

// ----- PWM -----
typedef enum { NOTE_C, NOTE_Cs, NOTE_D, NOTE_Eb, NOTE_E, NOTE_F, NOTE_Fs, NOTE_G, NOTE_Gs, NOTE_A, NOTE_Bb, NOTE_B, NOTE_MAX } note_t;
bool ledcAttach(uint8_t pin, uint32_t frequency, uint8_t bits);
bool ledcAttachChannel(uint8_t pin, uint32_t frequency, uint8_t bits, uint8_t channel);
bool ledcWrite(uint8_t pin, uint32_t duty);
bool ledcWriteChannel(uint8_t channel, uint32_t duty);
uint32_t ledcRead(uint8_t pin);
uint32_t ledcReadFreq(uint8_t pin);
uint32_t ledcWriteTone(uint8_t pin, uint32_t frequency);
uint32_t ledcWriteNote(uint8_t pin, note_t note, uint8_t octave);
uint32_t ledcChangeFrequency(uint8_t pin, uint32_t frequency, uint8_t bits);
bool ledcOutputInvert(uint8_t pin, bool invert);
bool ledcDetach(uint8_t pin);
bool ledcFade(uint8_t pin, uint32_t from, uint32_t to, int ms);
bool ledcFadeWithInterrupt(uint8_t pin, uint32_t from, uint32_t to, int ms, voidFuncPtr done);
bool ledcFadeWithInterruptArg(uint8_t pin, uint32_t from, uint32_t to, int ms, voidFuncPtrArg done, void *arg);

// ----- another way to a voltage between 0 and 3.3 V: very fast pulses -----
bool sigmaDeltaAttach(uint8_t pin, uint32_t frequency);
bool sigmaDeltaWrite(uint8_t pin, uint8_t duty);
bool sigmaDeltaDetach(uint8_t pin);

// ----- touch -----
typedef uint32_t touch_value_t;
int8_t simTouchChannel(int pin);
#if SOC_TOUCH_SENSOR_NUM   // not on the ESP32-C3 and the ESP32-C6
touch_value_t touchRead(uint8_t pin);
void touchSetCycles(uint16_t measure, uint16_t sleep);
bool touchInterruptGetLastStatus(uint8_t pin);
void touchSetDefaultThreshold(float percentage);
void touchInterruptSetThresholdDirection(bool mustBeLower);
void touchAttachInterrupt(uint8_t pin, voidFuncPtr handler, touch_value_t threshold);
void touchAttachInterruptArg(uint8_t pin, voidFuncPtrArg handler, void *arg, touch_value_t threshold);
void touchDetachInterrupt(uint8_t pin);
void touchSleepWakeUpEnable(uint8_t pin, touch_value_t threshold);
#endif

// ----- hardware timers -----
typedef struct timer_struct_t hw_timer_t;
hw_timer_t *timerBegin(uint32_t frequency);
void timerEnd(hw_timer_t *timer);
void timerStart(hw_timer_t *timer);
void timerStop(hw_timer_t *timer);
void timerRestart(hw_timer_t *timer);
void timerWrite(hw_timer_t *timer, uint64_t value);
uint64_t timerRead(hw_timer_t *timer);
uint64_t timerReadMicros(hw_timer_t *timer);
uint64_t timerReadMillis(hw_timer_t *timer);
double timerReadSeconds(hw_timer_t *timer);
uint32_t timerGetFrequency(hw_timer_t *timer);
void timerAttachInterrupt(hw_timer_t *timer, voidFuncPtr handler);
void timerAttachInterruptArg(hw_timer_t *timer, voidFuncPtrArg handler, void *arg);
void timerDetachInterrupt(hw_timer_t *timer);
void timerAlarm(hw_timer_t *timer, uint64_t value, bool again, uint64_t times);

// ----- RMT: exact pulses, for example for NeoPixels -----
typedef enum { RMT_RX_MODE = 0, RMT_TX_MODE = 1 } rmt_ch_dir_t;
typedef enum { RMT_MEM_NUM_BLOCKS_1 = 1, RMT_MEM_NUM_BLOCKS_2, RMT_MEM_NUM_BLOCKS_3, RMT_MEM_NUM_BLOCKS_4, RMT_MEM_NUM_BLOCKS_5, RMT_MEM_NUM_BLOCKS_6, RMT_MEM_NUM_BLOCKS_7, RMT_MEM_NUM_BLOCKS_8 } rmt_reserve_memsize_t;
typedef union {
  struct { uint32_t duration0 : 15; uint32_t level0 : 1; uint32_t duration1 : 15; uint32_t level1 : 1; };
  uint32_t val;
} rmt_data_t;
#define RMT_WAIT_FOR_EVER ((uint32_t)portMAX_DELAY)
#define RMT_SYMBOLS_OF(x) (sizeof(x) / sizeof(rmt_data_t))
bool rmtInit(int pin, rmt_ch_dir_t direction, rmt_reserve_memsize_t memory, uint32_t hertz);
bool rmtDeinit(int pin);
bool rmtSetEOT(int pin, uint8_t level);
bool rmtSetRxMinThreshold(int pin, uint8_t ticks);
bool rmtSetRxMaxThreshold(int pin, uint16_t ticks);
bool rmtSetCarrier(int pin, bool on, bool level, uint32_t hertz, float duty);
bool rmtWrite(int pin, rmt_data_t *data, size_t count, uint32_t ms);
bool rmtWriteAsync(int pin, rmt_data_t *data, size_t count);
bool rmtTransmitCompleted(int pin);
#define RGB_BRIGHTNESS 64   // digitalWrite(RGB_BUILTIN, HIGH) gives this much of each color
typedef enum { LED_COLOR_ORDER_RGB, LED_COLOR_ORDER_BGR, LED_COLOR_ORDER_BRG, LED_COLOR_ORDER_RBG, LED_COLOR_ORDER_GBR, LED_COLOR_ORDER_GRB } rgb_led_color_order_t;
void rgbLedWrite(uint8_t pin, uint8_t red, uint8_t green, uint8_t blue);
void rgbLedWriteOrdered(uint8_t pin, rgb_led_color_order_t order, uint8_t red, uint8_t green, uint8_t blue);   // for lights that want their colors in another order
#define neopixelWrite(p, r, g, b) rgbLedWrite(p, r, g, b)
void simStrip(int pin, const uint8_t *data, size_t size);   // all colors of an LED strip at once, for runtime/compat
#ifdef __cplusplus
}
#endif
