# The boards

You can choose a board for each project. A project that says nothing about its board gets the ESP32 DevKit V1, as before.

![The eleven boards of the simulator, from the big ESP32-S3-DevKitC-1 with 44 pins to the small XIAO boards with 14 pins](boards.png)

| Board | Chip | Speed | Flash | Light for the sketch | [Real hardware mode](REAL-HARDWARE.md) |
|---|---|---|---|---|---|
| **ESP32 DevKit V1**, 30 pins | ESP32, 2 cores | 240 MHz | 4 MB | GPIO 2, on at HIGH | Yes |
| **ESP32-C3 SuperMini**, 16 pins | ESP32-C3, 1 core | 160 MHz | 4 MB | GPIO 8, on at LOW | Yes |
| **ESP32-DevKitC V4**, 38 pins | ESP32, 2 cores | 240 MHz | 4 MB | None | Yes |
| **ESP32-S3-DevKitC-1**, 44 pins | ESP32-S3, 2 cores | 240 MHz | 16 MB | GPIO 48, every color | Yes |
| **ESP32-S3-DevKitC-1 v1.1**, 44 pins | ESP32-S3, 2 cores | 240 MHz | 16 MB | GPIO 38, every color | Yes |
| **ESP32-C3-DevKitM-1**, 30 pins | ESP32-C3, 1 core | 160 MHz | 4 MB | GPIO 8, every color | Yes |
| **ESP32-C6-DevKitC-1**, 32 pins | ESP32-C6, 1 core | 160 MHz | 8 MB | GPIO 8, every color | Yes |
| **XIAO ESP32C3**, 14 pins | ESP32-C3, 1 core | 160 MHz | 4 MB | None | Yes |
| **XIAO ESP32S3**, 14 pins | ESP32-S3, 2 cores | 240 MHz | 8 MB | GPIO 21, on at LOW | Yes |
| **XIAO ESP32S3 Sense**, 14 pins | ESP32-S3, 2 cores | 240 MHz | 8 MB | GPIO 21, on at LOW | Yes |
| **XIAO ESP32C6**, 14 pins | ESP32-C6, 1 core | 160 MHz | 4 MB | GPIO 15, on at LOW | Yes |

The names with **DevKitC** and **DevKitM** are the official boards of Espressif, the maker of the chips. The XIAO boards are made by Seeed Studio. Many makers sell the DevKit V1 and the SuperMini.

- [Which one do I have?](#which-one-do-i-have)
- [Choose a board](#choose-a-board)
- [A sketch for a newer chip](#a-sketch-for-a-newer-chip)
- [Libraries on the newer chips](#libraries-on-the-newer-chips)
- [The pins of the XIAO boards](#the-pins-of-the-xiao-boards)
- [The pins of the other boards](#the-pins-of-the-other-boards)
- [How exact is it?](#how-exact-is-it)

## Which one do I have?

Count the pins, and read the metal cover on your board.

| Your board | Choose |
|---|---|
| 30 pins, `ESP-WROOM-32` on the cover | ESP32 DevKit V1 |
| 38 pins, `ESP32-WROOM-32` or a similar name on the cover | ESP32-DevKitC V4. Many cheap boards with 38 pins are copies of it. Some of them have a light at GPIO 2 |
| 44 pins, two USB sockets, `ESP32-S3-WROOM-1` on the cover | ESP32-S3-DevKitC-1. Does your board say `RGB@IO38`? Then it is version 1.1 |
| 30 pins, `ESP32-C3-MINI-1` on the cover | ESP32-C3-DevKitM-1 |
| 32 pins, two USB sockets, `ESP32-C6-WROOM-1` on the cover | ESP32-C6-DevKitC-1 |
| 16 pins, not much bigger than a stamp, no metal cover | ESP32-C3 SuperMini |
| 14 pins, not much bigger than a stamp, `XIAO` on it | The XIAO with the same chip. With a second small board on top it is the Sense |

**Your board is not in the list?** Take one with the same chip. The numbers of the GPIOs and what they can do are the same. The light, the buttons and the usual pins for I2C and SPI can be others.

## Choose a board

**In the page:** press **Add part** and choose a board at the top of the list. Or click the board in the circuit and choose another one there.

The wires go with it. An analog sensor gets an analog pin again, a display with I2C gets the pins SDA and SCL, and so on. They take new ways around the parts, so they do not hide the names of the pins.

- The page does not change your sketch. It tells you what to write, for example: *In the sketch, write D3 instead of 18.* The other way round, from a XIAO to a board with numbers, it names the numbers.
- Has the new board too few pins? Then the page names the wires that it had to remove.
- Ctrl+Z brings the old board and its wires back.

The board is saved with your project. Seven examples show the new boards, for example a doorbell, a kitchen timer and traffic lights. They are at the end of the list of examples.

**In the Arduino IDE:** choose the same board under **Tools > Board > esp32** before you send the sketch to your real board.

| Here | In the Arduino IDE |
|---|---|
| ESP32 DevKit V1 | DOIT ESP32 DEVKIT V1 |
| ESP32-C3 SuperMini | Nologo ESP32C3 Super Mini |
| ESP32-DevKitC V4 | ESP32 Dev Module |
| ESP32-S3-DevKitC-1, both versions | ESP32S3 Dev Module |
| ESP32-C3-DevKitM-1 | ESP32C3 Dev Module |
| ESP32-C6-DevKitC-1 | ESP32C6 Dev Module |
| XIAO ESP32C3 | XIAO_ESP32C3 |
| XIAO ESP32S3 and XIAO ESP32S3 Sense | XIAO_ESP32S3 |
| XIAO ESP32C6 | XIAO_ESP32C6 |

- **SuperMini:** many instructions say *ESP32C3 Dev Module*. That works too, but then set **Tools > USB CDC On Boot** to **Enabled**. Without it, the Serial Monitor stays empty.
- **The two boards with two USB sockets:** with the usual settings, `Serial` is the socket **UART**. So put the cable there.
- **Flash Size:** the menu says 4 MB, but the ESP32-S3-DevKitC-1 has 16 MB and the ESP32-C6-DevKitC-1 has 8 MB. Choose the right size there before you choose a bigger **Partition Scheme**.

**In a file:** the board is in `circuit.json`, in the part with the type `board`. Write the name exactly as in the first table:

```json
{ "id": "board", "type": "board", "x": 330, "y": 60, "props": { "model": "XIAO ESP32C3" } }
```

**In a test:** a test can use another board than the project, see [TESTING.md](TESTING.md#on-another-board).

**With an AI agent:** just say it: *"Make it for the XIAO ESP32C3."*

## A sketch for a newer chip

Most sketches on the internet are for the first ESP32. These are the usual surprises on a board with an ESP32-C3, an ESP32-S3 or an ESP32-C6. The page or the compiler tells you about them, too.

- **Bluetooth LE works, Bluetooth Classic does not exist.** So there is no `BluetoothSerial`.
- **There is no `dacWrite()`.** Use `analogWrite()`.
- **Touch pins are only on the S3.** There the number goes **up** when you touch the pin. On the first ESP32 it goes down.
- **The C3 and the C6 have one core.** A task for core 1 stops the board. `xTaskCreate()` works on every board.
- **I2C:** use `Wire`. The C3 has no `Wire1`. On the C6, `Wire1` works only with GPIO 6 and 7, and a XIAO does not have these pins. The S3 has both.
- **Do not use `Serial2`.** The C3 does not have it. On the C6 it works only with GPIO 4 and 5, and a XIAO does not have these pins. For another device, use `Serial1` with two free pins: `Serial1.begin(9600, SERIAL_8N1, 4, 5)`. The first pin is RX, the second one TX.
- **Write `pinMode(pin, INPUT)` before `digitalRead(pin)`.** Without it, some pins of a real board are always LOW: GPIO 4 to 8, 15, 16 and 19 to 21 on the S3, GPIO 0, 1, 18 and 19 on the C3, GPIO 0 and 1 on the C6. On a XIAO, these are D3, D4, D5, D8 and D9 of the S3, and D0 and D1 of the C6. In the usual way, the simulator shows you the level of the pin anyway.
- **Dividing by 0:** the ESP32 and the ESP32-S3 crash. The C3 and the C6 go on with a wrong number, and nobody tells you.

### On the XIAO boards and the SuperMini

- **`Serial` is the USB socket.** So the pins TX and RX are free for another device. The speed in `Serial.begin()` does not matter.
- **The light is on at LOW.** `digitalWrite(LED_BUILTIN, LOW)` switches it on. The XIAO ESP32C3 has no light for the sketch, and `LED_BUILTIN` does not exist there.
- **On a XIAO, D4 is not GPIO 4.** The names D0 to D10 are printed on the board. Behind each name is a GPIO number, and it is another one on each board. So write the name: `digitalRead(D4)`. With `digitalRead(4)` you get another pin. On the SuperMini it is easier: the pin 4 is GPIO 4.
- **The pin TX says something at every start.** The chip sends its start text there, with 115200 baud. A device at this pin hears it, too. On a XIAO it is D6, on the SuperMini it is 21.
- **On the C3 and the C6, text can get stuck.** After interrupts were off for a few milliseconds, the official ESP32 package thinks for a moment that the USB cable is gone. A text that you print right then waits for the next one. The DHT library switches interrupts off while it reads its sensor. So a line can come late, and your message "Sensor does not answer" perhaps never. Write `delay(2);` before `Serial.print()`. In the usual way, the simulator always shows the text. In [real hardware mode](REAL-HARDWARE.md) it gets stuck, because the firmware is the real one, and a hint tells you. Nobody has compared this with a real board yet.

### On the boards of Espressif

- **The light can show every color.** It has a small chip inside and understands only colors: `rgbLedWrite(RGB_BUILTIN, 0, 60, 0)` is green. The three numbers are red, green and blue, from 0 to 255. `digitalWrite(LED_BUILTIN, HIGH)` works too, and gives white. `analogWrite()` does not work with it.
- **A library for such lights needs the number of the GPIO.** `RGB_BUILTIN` is another number, only for `rgbLedWrite()` and `digitalWrite()`. So write `Adafruit_NeoPixel light(1, 48);` on the ESP32-S3-DevKitC-1.
- **Version 1.1 of the ESP32-S3-DevKitC-1** has the light at GPIO 38. The Arduino IDE does not know that. Write `rgbLedWrite(38, 0, 60, 0)`.
- **Some printed pins are not free.** GPIO 35 to 37 of the ESP32-S3-DevKitC-1 belong to its extra memory (PSRAM). On the ESP32-DevKitC V4, the pins CLK, D0, D1, D2, D3 and CMD belong to the flash memory.

### Deep sleep

Each chip has other ways to wake up by a pin.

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

## Libraries on the newer chips

We ran the libraries of our examples and tests as real firmware on these chips, with the ESP32 package 3.3.7. They all work, also FastLED, ESP Async WebServer, WebSockets and WiFiManager, but for these two:

| Library | ESP32-C3 | ESP32-S3 | ESP32-C6 |
|---|---|---|---|
| **OneWire** 2.3.8, for the sensor DS18B20 | Works | Works, but only at GPIO 0 to 21. So not at D6 and D7 of a XIAO | The compiler refuses it, here and in the Arduino IDE |
| **TFT_eSPI** 2.5.43, for color displays | Needs four more lines | Needs two more lines | The Arduino IDE refuses it |

TFT_eSPI works here in the usual way without these lines. On a real board, it would crash or the display would stay dark. So the page warns you. The lines belong into the file [`tft_setup.h`](USE.md#libraries). Here they are for a XIAO:

```cpp
// ESP32-S3
#define USE_FSPI_PORT
#define TFT_MISO D9
```

```cpp
// ESP32-C3
#include <soc/soc.h>
#undef REG_SPI_BASE
#define REG_SPI_BASE(i) DR_REG_SPI2_BASE
#define TFT_MISO D9
```

On another board, write the number of its pin MISO instead of D9: 13 on the ESP32-S3-DevKitC-1, 5 on the ESP32-C3-DevKitM-1 and on the SuperMini.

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

- **Another device at D7 and D6:** `Serial1.begin(9600, SERIAL_8N1, D7, D6)`.
- **Wake up from deep sleep:** D0 to D3 on the C3. D0 to D5 and D8 to D10 on the S3. D0 to D2 on the C6.
- **The button R** restarts the board. The button **B** is the BOOT button. In a sketch, `BOOT_PIN` is its pin on every board. On the C3 it is the same pin as D9: if D9 is LOW while a real board starts, the board waits for a new program and your sketch does not run.
- **D3 of the C3:** many pictures call it an analog pin. Espressif says that this input does not work reliably. In the simulator, `analogRead(D3)` gives 0 and a hint.
- **The Sense** needs `SD.begin(21)` for its memory card. The card uses D8, D9 and D10. Its CS pin is also the light `LED_BUILTIN`, so do not use the light together with the card.

## The pins of the other boards

On these boards, the numbers of the GPIOs are printed, and you write the same numbers in the sketch. The ESP32 DevKit V1 prints a D before them: there, D4 is GPIO 4.

| GPIO | ESP32 DevKit V1, ESP32-DevKitC V4 | ESP32-S3-DevKitC-1, both versions | ESP32-C3-DevKitM-1, SuperMini | ESP32-C6-DevKitC-1 |
|---|---|---|---|---|
| I2C: SDA, SCL | 21, 22 | 8, 9 | 8, 9 | 23, 22 |
| SPI: SCK, MISO, MOSI, SS | 18, 19, 23, 5 | 12, 13, 11, 10 | 4, 5, 6, 7 | 21, 20, 19, 18 |
| TX, RX | 1, 3 | 43, 44 | 21, 20 | 16, 17 |
| `Serial1` without a choice: RX, TX | 26, 27 | 15, 16 | 18, 19 | 4, 5 |
| Analog | 32 to 39 | 1 to 10 | 0 to 4 | 0 to 6 |
| Analog, but not while Wi-Fi is on | 0, 2, 4, 12 to 15, 25 to 27 | 11 to 20 | None | None |
| Touch | 0, 2, 4, 12 to 15, 27, 32, 33 | 1 to 14 | None | None |
| Wakes up from deep sleep | 0, 2, 4, 12 to 15, 25 to 27, 32 to 39 | 0 to 21 | 0 to 5 | 0 to 7 |
| Button BOOT | 0 | 0 | 9 | 9 |
| The chip reads them when it starts | 0, 2, 5, 12, 15 | 0, 3, 45, 46 | 2, 8, 9 | 4, 5, 8, 9, 15 |
| Belong to the memory | 6 to 11 | 35 to 37 | None | None |

- **TX and RX** belong to the Serial Monitor. Leave them free. Only on the SuperMini they are free for you, because its Serial Monitor uses USB.
- **34 to 39 of the first ESP32** are only inputs, and they have no `INPUT_PULLUP`.
- **The C3 uses two pins twice.** GPIO 8 is SDA and also the light. GPIO 9 is SCL and also the button BOOT. A display at these pins works, but the light flickers. If you can, take two other pins: `Wire.begin(6, 7)`.
- **`Serial1` on the SuperMini:** GPIO 18 and 19 are not on this board. Name two pins that it has: `Serial1.begin(9600, SERIAL_8N1, 20, 21)`.
- **The pins that the chip reads when it starts:** a part that pulls one of them to the wrong level can keep a real board from starting. Take other pins if you can. In the simulator, a sketch always starts.

## How exact is it?

The names, the places and the numbers of the pins were compared with the pin maps of the makers, and with the official ESP32 package 3.3.7 for Arduino. What a chip can do is from the documents of Espressif. This was in December 2026. **Nobody has compared the new boards with a real board yet.**

These things are not as on a real board. [LIMITS.md](LIMITS.md) has the ones for all boards. Some of them are better in [real hardware mode](REAL-HARDWARE.md), because the real firmware runs there. The table says it.

| Topic | Here | Real board |
|---|---|---|
| Analog inputs | Clean: 3.3 V gives 4095. In real hardware mode, they are [bent like the real ones](REAL-HARDWARE.md#analog-inputs) | The C3 is at 4095 from about 2.9 V on, the S3 from about 3.1 V on. The C6 gives only about 3285 at 3.3 V. Every chip is a little different. `analogReadMilliVolts()` is right on all of them |
| Touch on the S3 | About 30,000 without a finger, about 130,000 with a finger. We invented these numbers | It depends on your wires. Print the numbers first, then choose your limit |
| `Serial` over USB (XIAO, SuperMini) | The Serial Monitor sees everything | Text [can get stuck](#on-the-xiao-boards-and-the-supermini) on the C3 and the C6. After a restart, the computer needs a moment to find the board again. The first lines can be lost. In deep sleep, the USB port is gone |
| The second USB socket (ESP32-S3-DevKitC-1, ESP32-C6-DevKitC-1) | Only drawn. `Serial` is the socket **UART** | The chip itself is behind this socket. With **USB CDC On Boot**, `Serial` goes there |
| Pins that the chip reads when it starts, also BOOT | The simulator does not look at them. A sketch always starts | With the wrong level, the board does not start the sketch |
| One core (C3, C6) | Tasks still run at the same time. In real hardware mode, they take turns | They take turns |
| Pins that `pinMode()` has not touched yet, resistors in deep sleep, dividing by 0 | See [above](#a-sketch-for-a-newer-chip). In real hardware mode, as on the board | |
| Free memory, number of the chip version | Typical numbers, but invented. In real hardware mode, the free memory is the real one | |
| The extra memory of the S3 (PSRAM) | Off, as in the usual settings of the Arduino IDE. You cannot switch it on | **Tools > PSRAM** |
| Camera and microphone of the Sense | Not there. D11 and D12 belong to the microphone, so they are not there either | |
| Contacts for a battery, choice of the antenna on the XIAO ESP32C6 | Not there. `WIFI_ENABLE` and `WIFI_ANT_CONFIG` change nothing | |
| Zigbee, Thread and Matter on the C6, USB keyboard on the S3 | Not there | |
| Current for the light of the XIAO ESP32S3 | Calculated with a resistor of 1.5 kΩ, as on the C6. We did not find the real value | |
