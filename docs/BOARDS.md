# The boards

You can choose a board for each project. A project that says nothing about its board gets the ESP32 DevKit V1, as before.

![The five boards of the simulator: ESP32 DevKit V1, XIAO ESP32C3, XIAO ESP32S3, XIAO ESP32S3 Sense and XIAO ESP32C6](boards.png)

| Board | Chip | Speed | Flash | Light for the sketch | [Real hardware mode](REAL-HARDWARE.md) |
|---|---|---|---|---|---|
| **ESP32 DevKit V1**, 30 pins | ESP32, 2 cores | 240 MHz | 4 MB | GPIO 2, on at HIGH | Yes |
| **XIAO ESP32C3** | ESP32-C3, 1 core | 160 MHz | 4 MB | None | Yes |
| **XIAO ESP32S3** | ESP32-S3, 2 cores | 240 MHz | 8 MB | GPIO 21, on at LOW | Yes |
| **XIAO ESP32S3 Sense** | ESP32-S3, 2 cores | 240 MHz | 8 MB | GPIO 21, on at LOW | Yes |
| **XIAO ESP32C6** | ESP32-C6, 1 core | 160 MHz | 4 MB | GPIO 15, on at LOW | Yes |

The XIAO boards are made by Seeed Studio. The Sense has a second small board on top, with a slot for a memory card.

- [Choose a board](#choose-a-board)
- [A sketch for a XIAO](#a-sketch-for-a-xiao)
- [Libraries on a XIAO](#libraries-on-a-xiao)
- [The pins of the XIAO boards](#the-pins-of-the-xiao-boards)
- [How exact is it?](#how-exact-is-it)

## Choose a board

**In the page:** press **Add part** and choose a board at the top of the list. Or click the board in the circuit and choose another one there.

The wires go with it. An analog sensor gets an analog pin again, a display with I2C gets the pins SDA and SCL, and so on. They take new ways around the parts, so they do not hide the names of the pins.

- The page does not change your sketch. It tells you what to write, for example: *In the sketch, write D3 instead of 18.* The other way round, from a XIAO to the ESP32 DevKit V1, it names the numbers.
- Has the new board too few pins? Then the page names the wires that it had to remove.
- Ctrl+Z brings the old board and its wires back.

The board is saved with your project. Four examples show the new boards: a doorbell, a touch lamp, a logger and a weather display.

**In the Arduino IDE:** choose the same board under **Tools > Board > esp32** before you send the sketch to your real board.

| Here | In the Arduino IDE |
|---|---|
| ESP32 DevKit V1 | DOIT ESP32 DEVKIT V1 |
| XIAO ESP32C3 | XIAO_ESP32C3 |
| XIAO ESP32S3 and XIAO ESP32S3 Sense | XIAO_ESP32S3 |
| XIAO ESP32C6 | XIAO_ESP32C6 |

**In a file:** the board is in `circuit.json`, in the part with the type `board`. Write the name exactly as in the first table:

```json
{ "id": "board", "type": "board", "x": 330, "y": 60, "props": { "model": "XIAO ESP32C3" } }
```

**In a test:** a test can use another board than the project, see [TESTING.md](TESTING.md#on-another-board).

**With an AI agent:** just say it: *"Make it for the XIAO ESP32C3."*

## A sketch for a XIAO

Most sketches on the internet are for the first ESP32. These are the usual surprises on a XIAO. The page or the compiler tells you about them, too.

- **D4 is not GPIO 4.** The names D0 to D10 are printed on the board. Behind each name is a GPIO number, and it is another one on each board. So write the name: `digitalRead(D4)`. With `digitalRead(4)` you get another pin.
- **The light is on at LOW.** `digitalWrite(LED_BUILTIN, LOW)` switches it on. The XIAO ESP32C3 has no light for the sketch, and `LED_BUILTIN` does not exist there.
- **`Serial` is the USB socket.** So D6 and D7 are free for another device: `Serial1.begin(9600, SERIAL_8N1, D7, D6)`. The first pin is RX, the second one TX. The speed in `Serial.begin()` does not matter.
- **Bluetooth LE works, Bluetooth Classic does not exist.** So there is no `BluetoothSerial`.
- **There is no `dacWrite()`.** Use `analogWrite()`.
- **Touch pins are only on the S3.** There the number goes **up** when you touch the pin. On the first ESP32 it goes down.
- **The C3 and the C6 have one core.** A task for core 1 stops the board. `xTaskCreate()` works on every board.
- **There is one I2C bus for you**, `Wire`. The C3 has no `Wire1`. On the C6, `Wire1` works only with GPIO 6 and 7, and a XIAO does not have these pins. The S3 has both.
- **Do not use `Serial2`.** The C3 does not have it. On the C6 it works only with GPIO 4 and 5, and a XIAO does not have these pins.
- **D6 says something at every start.** The chip sends its start text there, with 115200 baud. A device at D6 hears it, too.
- **Write `pinMode(pin, INPUT)` before `digitalRead(pin)`.** Without it, some pins of a real XIAO are always LOW: D3, D4, D5, D8 and D9 on the S3, D0 and D1 on the C6. In the usual way, the simulator shows you the level of the pin anyway.
- **On the C3 and the C6, text can get stuck.** After interrupts were off for a few milliseconds, the official ESP32 package thinks for a moment that the USB cable is gone. A text that you print right then waits for the next one. The DHT library switches interrupts off while it reads its sensor. So a line can come late, and your message "Sensor does not answer" perhaps never. Write `delay(2);` before `Serial.print()`. In the usual way, the simulator always shows the text. In [real hardware mode](REAL-HARDWARE.md) it gets stuck, because the firmware is the real one, and a hint tells you. Nobody has compared this with a real board yet.
- **Dividing by 0:** the ESP32 and the ESP32-S3 crash. The C3 and the C6 go on with a wrong number, and nobody tells you.

**Deep sleep:** each chip has other ways to wake up by a pin.

| Function | ESP32 | C3 | S3 | C6 |
|---|---|---|---|---|
| `esp_sleep_enable_ext0_wakeup` | Yes | No | Yes | No |
| `esp_sleep_enable_ext1_wakeup` | Yes | No | Yes | Yes |
| `esp_deep_sleep_enable_gpio_wakeup` | No | Yes | No | Yes |
| By touch | Yes | No | Yes | No |
| By time | Yes | Yes | Yes | Yes |

A real board switches the resistors of `INPUT_PULLUP` and `INPUT_PULLDOWN` off while it sleeps. Then a button without a resistor of its own can wake it up at once, again and again. For `ext0` and `ext1`, write these lines before the sleep, here for a button at D1 that connects the pin with GND:

```cpp
#include <driver/rtc_io.h>

esp_sleep_pd_config(ESP_PD_DOMAIN_RTC_PERIPH, ESP_PD_OPTION_ON);
rtc_gpio_pullup_en((gpio_num_t)D1);
rtc_gpio_pulldown_dis((gpio_num_t)D1);
```

Or connect a real resistor of 10 kΩ between the pin and 3V3. In the usual way, the simulator keeps these resistors on. In [real hardware mode](REAL-HARDWARE.md) you see what the board does.

## Libraries on a XIAO

We ran the libraries of our examples and tests as real firmware on these chips, with the ESP32 package 3.3.7. They all work, also FastLED, ESP Async WebServer, WebSockets and WiFiManager, but for these two:

| Library | XIAO ESP32C3 | XIAO ESP32S3 | XIAO ESP32C6 |
|---|---|---|---|
| **OneWire** 2.3.8, for the sensor DS18B20 | Works | Works, but not at D6 and D7 | The compiler refuses it, here and in the Arduino IDE |
| **TFT_eSPI** 2.5.43, for color displays | Needs four more lines | Needs two more lines | The Arduino IDE refuses it |

TFT_eSPI works here in the usual way without these lines. On a real board, it would crash or the display would stay dark. So the page warns you. The lines belong into the file [`tft_setup.h`](USE.md#libraries):

```cpp
// XIAO ESP32S3
#define USE_FSPI_PORT
#define TFT_MISO D9
```

```cpp
// XIAO ESP32C3
#include <soc/soc.h>
#undef REG_SPI_BASE
#define REG_SPI_BASE(i) DR_REG_SPI2_BASE
#define TFT_MISO D9
```

The other library for this display, Adafruit ILI9341, works on all of them without a change.

## The pins of the XIAO boards

All XIAO boards have the same names at the same places. The numbers behind them are different.

| Printed | Also used for | XIAO ESP32C3 | XIAO ESP32S3, also Sense | XIAO ESP32C6 |
|---|---|---|---|---|
| D0 | | GPIO 2, analog | GPIO 1, analog, touch | GPIO 0, analog |
| D1 | | GPIO 3, analog | GPIO 2, analog, touch | GPIO 1, analog |
| D2 | | GPIO 4, analog | GPIO 3, analog, touch | GPIO 2, analog |
| D3 | | GPIO 5 | GPIO 4, analog, touch | GPIO 21 |
| D4 | SDA | GPIO 6 | GPIO 5, analog, touch | GPIO 22 |
| D5 | SCL | GPIO 7 | GPIO 6, analog, touch | GPIO 23 |
| D6 | TX | GPIO 21 | GPIO 43 | GPIO 16 |
| D7 | RX | GPIO 20 | GPIO 44 | GPIO 17 |
| D8 | SCK | GPIO 8 | GPIO 7, analog, touch | GPIO 19 |
| D9 | MISO | GPIO 9 | GPIO 8, analog, touch | GPIO 20 |
| D10 | MOSI | GPIO 10 | GPIO 9, analog, touch | GPIO 18 |
| 3V3, GND, 5V | | 3.3 V, minus, 5 V from USB | The same | The same |

- **Wake up from deep sleep:** D0 to D3 on the C3. D0 to D5 and D8 to D10 on the S3. D0 to D2 on the C6.
- **The button R** restarts the board. The button **B** is the BOOT button. In a sketch, `BOOT_PIN` is its pin on every board. On the C3 it is the same pin as D9: if D9 is LOW while the board starts, the board waits for a new program and your sketch does not run.
- **D3 of the C3:** many pictures call it an analog pin. Espressif says that this input does not work reliably. In the simulator, `analogRead(D3)` gives 0 and a hint.
- **The Sense** needs `SD.begin(21)` for its memory card. The card uses D8, D9 and D10. Its CS pin is also the light `LED_BUILTIN`, so do not use the light together with the card.

## How exact is it?

The names, the places and the numbers of the pins were compared with the pin maps of the maker, and with the official ESP32 package 3.3.7 for Arduino. What a chip can do is from the documents of Espressif. This was in December 2026. **Nobody has compared the XIAO boards with a real board yet.**

These things are not as on a real board. [LIMITS.md](LIMITS.md) has the ones for all boards. Some of them are better in [real hardware mode](REAL-HARDWARE.md), because the real firmware runs there. The table says it.

| Topic | Here | Real board |
|---|---|---|
| Analog inputs | Clean: 3.3 V gives 4095. In real hardware mode, they are [bent like the real ones](REAL-HARDWARE.md#analog-inputs) | The C3 is at 4095 from about 2.9 V on, the S3 from about 3.1 V on. The C6 gives only about 3285 at 3.3 V. Every chip is a little different. `analogReadMilliVolts()` is right on all of them |
| Touch on the S3 | About 30,000 without a finger, about 130,000 with a finger. We invented these numbers | It depends on your wires. Print the numbers first, then choose your limit |
| `Serial` over USB | The Serial Monitor sees everything | Text [can get stuck](#a-sketch-for-a-xiao) on the C3 and the C6. After a restart, the computer needs a moment to find the board again. The first lines can be lost. In deep sleep, the USB port is gone |
| One core (C3, C6) | Tasks still run at the same time. In real hardware mode, they take turns | They take turns |
| Pins that `pinMode()` has not touched yet, resistors in deep sleep, dividing by 0 | See [above](#a-sketch-for-a-xiao). In real hardware mode, as on the board | |
| Free memory, number of the chip version | Typical numbers, but invented. In real hardware mode, the free memory is the real one | |
| The extra memory of the S3 (PSRAM) | Off, as in the usual settings of the Arduino IDE. You cannot switch it on | **Tools > PSRAM** |
| Camera and microphone of the Sense | Not there. D11 and D12 belong to the microphone, so they are not there either | |
| Contacts for a battery, choice of the antenna on the C6 | Not there. `WIFI_ENABLE` and `WIFI_ANT_CONFIG` change nothing | |
| Zigbee, Thread and Matter on the C6, USB keyboard on the S3 | Not there | |
| Current for the light of the S3 | Calculated with a resistor of 1.5 kΩ, as on the C6. We did not find the real value | |
