# ESP32 Arduino core 3.x: facts the runtime must respect

Sources: [Espressif's Arduino-ESP32 documentation](https://github.com/espressif/arduino-esp32/tree/master/docs/en/libraries) and the headers of core 3.3.7.

## Contents
- Board: DOIT ESP32 DEVKIT V1
- Digital pins
- PWM
- ADC
- Types
- Saved settings, reset and watchdog

The other boards and chips are in `parts/boards/`. Only facts of the usual board are here.

## Board: DOIT ESP32 DEVKIT V1

FQBN `esp32:esp32:esp32doit-devkit-v1`, defines `ARDUINO_ESP32_DEV` and `ARDUINO_ARCH_ESP32`. `LED_BUILTIN` is GPIO 2. I2C is SDA 21 and SCL 22. SPI is SCK 18, MISO 19, MOSI 23, SS 5. Serial is TX 1 and RX 3.

## Digital pins

- GPIO 34, 35, 36 and 39 are inputs only and have no internal pull-up or pull-down.
- GPIO 6 to 11 belong to the flash chip and are not on the header of this board.
- A floating input has no defined value. Show it as floating instead of always returning LOW, because this is a mistake beginners need to see.

## PWM (`ledc.rst`)

Core 3.x works with pins, not channels:

```cpp
bool ledcAttach(uint8_t pin, uint32_t freq, uint8_t resolution);
bool ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t resolution, uint8_t channel);
bool ledcWrite(uint8_t pin, uint32_t duty);
void analogWrite(uint8_t pin, int value);
```

`ledcSetup` and `ledcAttachPin` were removed in 3.0. Do not add them: a sketch that needs them does not build for the real board either.

## ADC (`adc.rst`)

- `uint16_t analogRead(uint8_t pin)` gives 0 to 4095 with 12 bits. `analogReadMilliVolts` gives calibrated millivolts.
- ADC1 is GPIO 32 to 39. ADC2 is GPIO 0, 2, 4, 12 to 15 and 25 to 27, and cannot be read while Wi-Fi is on.
- The real converter is noisy and not linear near 0 V and 3.3 V. The simulator has the curve of each chip (`curve` in `parts/boards/chips.mjs`, for the first ESP32 in `runtime/src/core.cpp`), but no noise. That belongs in `docs/LIMITS.md`.

## Types

On the ESP32, `int` and `long` have 32 bits and pointers have 32 bits. On a 64-bit computer `long` and pointers have 64 bits. `millis()` must return `uint32_t` values that wrap at 32 bits, and printing or storing a `long` must not show 64-bit results where the board would overflow. Test the edges when you add something with `long`.

## Saved settings, reset and watchdog

- `Preferences`: namespace and key have at most 15 characters. Values survive a restart and a new upload, and are lost with "erase flash".
- `esp_reset_reason()` returns `ESP_RST_POWERON`, `ESP_RST_SW`, `ESP_RST_PANIC`, `ESP_RST_TASK_WDT`, `ESP_RST_BROWNOUT` and others, in the order of `esp_system.h`.
- Watchdog in 3.x (ESP-IDF 5): `esp_task_wdt_init(const esp_task_wdt_config_t *)` with `timeout_ms`, `idle_core_mask` and `trigger_panic`. The Arduino core already starts it, so sketches use `esp_task_wdt_reconfigure`, then `esp_task_wdt_add(NULL)` and `esp_task_wdt_reset()`.
