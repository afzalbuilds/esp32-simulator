# The boards

You can choose a board for each project. A project that says nothing about its board gets the ESP32 DevKit V1, as before.

![All twenty-two boards: thirteen with an ESP32, for example the Cheap Yellow Display with its big screen and the small XIAO boards, and nine with other chips: the Arduino Uno and Nano boards and the Raspberry Pi Pico boards](boards.png)

| Board | Chip | Speed | Flash | Light for the sketch | [Real hardware mode](REAL-HARDWARE.md) |
|---|---|---|---|---|---|
| **ESP32 DevKit V1**, 30 pins | ESP32, 2 cores | 240 MHz | 4 MB | GPIO 2, on at HIGH | Yes |
| **ESP32-C3 SuperMini**, 16 pins | ESP32-C3, 1 core | 160 MHz | 4 MB | GPIO 8, on at LOW | Yes |
| **Cheap Yellow Display (ESP32-2432S028R)**, 14 pins | ESP32, 2 cores | 240 MHz | 4 MB | GPIO 4 red, 16 green, 17 blue, on at LOW | Yes |
| **Arduino Nano ESP32**, 30 pins | ESP32-S3, 2 cores | 240 MHz | 16 MB | D13, on at HIGH. Three more for red, green and blue, on at LOW | Yes |
| **ESP32-DevKitC V4**, 38 pins | ESP32, 2 cores | 240 MHz | 4 MB | None | Yes |
| **ESP32-S3-DevKitC-1**, 44 pins | ESP32-S3, 2 cores | 240 MHz | 16 MB | GPIO 48, every color | Yes |
| **ESP32-S3-DevKitC-1 v1.1**, 44 pins | ESP32-S3, 2 cores | 240 MHz | 16 MB | GPIO 38, every color | Yes |
| **ESP32-C3-DevKitM-1**, 30 pins | ESP32-C3, 1 core | 160 MHz | 4 MB | GPIO 8, every color | Yes |
| **ESP32-C6-DevKitC-1**, 32 pins | ESP32-C6, 1 core | 160 MHz | 8 MB | GPIO 8, every color | Yes |
| **XIAO ESP32C3**, 14 pins | ESP32-C3, 1 core | 160 MHz | 4 MB | None | Yes |
| **XIAO ESP32S3**, 14 pins | ESP32-S3, 2 cores | 240 MHz | 8 MB | GPIO 21, on at LOW | Yes |
| **XIAO ESP32S3 Sense**, 14 pins | ESP32-S3, 2 cores | 240 MHz | 8 MB | GPIO 21, on at LOW | Yes |
| **XIAO ESP32C6**, 14 pins | ESP32-C6, 1 core | 160 MHz | 4 MB | GPIO 15, on at LOW | Yes |
| **Arduino Uno R3**, 32 pins | ATmega328P, 1 core | 16 MHz | 32 KB | Pin 13, on at HIGH | Always |
| **Arduino Nano**, 30 pins | ATmega328P, 1 core | 16 MHz | 32 KB | D13, on at HIGH | Always |
| **Arduino Uno R4 WiFi**, 35 pins | RA4M1, 1 core | 48 MHz | 256 KB | Pin 13, on at HIGH | Always |
| **Arduino Uno R4 Minima**, 32 pins | RA4M1, 1 core | 48 MHz | 256 KB | Pin 13, on at HIGH | Always |
| **Arduino Nano R4**, 33 pins | RA4M1, 1 core | 48 MHz | 256 KB | Pin 22, on at HIGH. Three more for red, green and blue, on at LOW | Always |
| **Raspberry Pi Pico**, 40 pins | RP2040, 2 cores | 200 MHz | 2 MB | GP25, on at HIGH | Always |
| **Raspberry Pi Pico W**, 40 pins | RP2040, 2 cores | 200 MHz | 2 MB | At the Wi-Fi chip, on at HIGH | Always |
| **Raspberry Pi Pico 2**, 40 pins | RP2350, 2 cores | 150 MHz | 4 MB | GP25, on at HIGH | Always |
| **Raspberry Pi Pico 2 W**, 40 pins | RP2350, 2 cores | 150 MHz | 4 MB | At the Wi-Fi chip, on at HIGH | Always |

The last nine are no ESP32. The Uno R3 and the Nano are the classic boards of Arduino, with 5 V and without Wi-Fi. The Uno R4 WiFi, the Uno R4 Minima and the Nano R4 are newer ones, with 5 V and a faster chip. The Uno R4 WiFi has Wi-Fi, and it works here. It also has Bluetooth, but **that does not work in the simulator yet.** The four Pico boards are by Raspberry Pi, with 3.3 V. The Pico W and the Pico 2 W have Wi-Fi, and it works here. Their Bluetooth **does not work in the simulator yet.** Read [The Arduino Uno and the Arduino Nano](#the-arduino-uno-and-the-arduino-nano), [The Arduino Uno R4 and the Arduino Nano R4](#the-arduino-uno-r4-and-the-arduino-nano-r4) or [The Raspberry Pi Pico boards](#the-raspberry-pi-pico-boards) first.

The names with **DevKitC** and **DevKitM** are the official boards of Espressif, the maker of the chips. The XIAO boards are made by Seeed Studio, the Nano by Arduino, and the Pico boards by Raspberry Pi. Many makers sell the DevKit V1, the SuperMini and the Cheap Yellow Display.

- [Which one do I have?](#which-one-do-i-have)
- [Choose a board](#choose-a-board)
- [A sketch for a newer chip](#a-sketch-for-a-newer-chip)
- [Libraries on the newer chips](#libraries-on-the-newer-chips)
- [The Arduino Uno and the Arduino Nano](#the-arduino-uno-and-the-arduino-nano)
- [The Arduino Uno R4 and the Arduino Nano R4](#the-arduino-uno-r4-and-the-arduino-nano-r4)
- [The Raspberry Pi Pico boards](#the-raspberry-pi-pico-boards)
- [The pins of the XIAO boards](#the-pins-of-the-xiao-boards)
- [The pins of the Arduino Nano ESP32](#the-pins-of-the-arduino-nano-esp32)
- [The Cheap Yellow Display](#the-cheap-yellow-display)
- [The pins of the other boards](#the-pins-of-the-other-boards)
- [How exact is it?](#how-exact-is-it)

## Which one do I have?

Count the pins, and read the metal cover or the big black chip on your board.

| Your board | Choose |
|---|---|
| 30 pins, `ESP-WROOM-32` on the cover | ESP32 DevKit V1 |
| 30 pins in two rows close together, with names like `D2` and `A0`, and a metal cover with `NORA-W106` or `ESP32` | Arduino Nano ESP32 |
| The same two rows with 30 pins, but a black square chip with `ATMEGA328P`, and no metal cover | Arduino Nano |
| A board almost as big as a bank card, with sockets for wires, a big square USB socket, and `UNO` on it. `R3` is mostly on the back | Arduino Uno R3. An Uno R4 is another board, with another chip: see the next two rows |
| The same size, with `UNO R4` and `WIFI` on it, a USB-C socket and a matrix of small lights | Arduino Uno R4 WiFi |
| The same size, with `UNO R4` on it, a USB-C socket and no matrix | Arduino Uno R4 Minima |
| Two rows of 15 pins, a USB-C socket, `NANO R4` on it | Arduino Nano R4 |
| 40 pins in two long rows, one button `BOOTSEL`, `Pico` on it, the chip `RP2040` and no metal cover | Raspberry Pi Pico |
| The same with a metal cover, and `Pico W` on it | Raspberry Pi Pico W |
| 40 pins, `Pico 2` on it, the chip `RP2350` and no metal cover | Raspberry Pi Pico 2 |
| The same with a metal cover, and `Pico 2 W` on it | Raspberry Pi Pico 2 W |
| A yellow board with a color display of 2.8 inches, and `ESP32-2432S028R` on its back | Cheap Yellow Display |
| 38 pins, `ESP32-WROOM-32` or a similar name on the cover | ESP32-DevKitC V4. Many cheap boards with 38 pins are copies of it. Some of them have a light at GPIO 2 |
| 44 pins, two USB sockets, `ESP32-S3-WROOM-1` on the cover | ESP32-S3-DevKitC-1. Does your board say `RGB@IO38`? Then it is version 1.1 |
| 30 pins, `ESP32-C3-MINI-1` on the cover | ESP32-C3-DevKitM-1 |
| 32 pins, two USB sockets, `ESP32-C6-WROOM-1` on the cover | ESP32-C6-DevKitC-1 |
| 16 pins, not much bigger than a stamp, no metal cover | ESP32-C3 SuperMini |
| 14 pins, not much bigger than a stamp, `XIAO` on it | The XIAO with the same chip. With a second small board on top it is the Sense |

**Your board is not in the list?** Take one with the same chip. The numbers of the GPIOs and what they can do are the same. The light, the buttons and the usual pins for I2C and SPI can be others.

## Choose a board

**In the page:** press the button with the name of the board above the circuit, then **Choose another board**. All boards are there with a picture. Or press **Add part** and type the name of your board.

The wires go with it. An analog sensor gets an analog pin again, a display with I2C gets the pins SDA and SCL, and so on. They take new ways around the parts, so they do not hide the names of the pins.

- The page does not change your sketch. It tells you what to write, for example: *In the sketch, write D3 instead of 18.* From a XIAO to a board with numbers, it names the numbers.
- Has the new board no Wi-Fi or no Bluetooth, and the sketch needs it? Then the page says that it cannot run there.
- Has the new board too few pins? Then the page names the wires that it had to remove.
- Ctrl+Z brings the old board and its wires back.

The board is saved with your project. Seventeen examples show the newer boards with an ESP32, for example a doorbell, a kitchen timer and a voice recorder. They are 52 to 59, 67, 70, 77 to 81, 84 and 100 in the list of examples. Eight more are for the Arduino Uno and Nano: 103 to 110. Ten are for the Pico boards: 111 to 118, 129 and 130. And ten are for the Uno R4 and Nano R4: 119 to 128.

**In the Arduino IDE:** choose the same board under **Tools > Board > esp32** before you send the sketch to your real board. The Uno R3 and the Nano are under **Tools > Board > Arduino AVR Boards**. The Uno R4 and the Nano R4 are under **Tools > Board > Arduino UNO R4 Boards**. The Pico boards need one more package, see [In the Arduino IDE](#the-pico-boards-in-the-arduino-ide).

| Here | In the Arduino IDE |
|---|---|
| ESP32 DevKit V1 | DOIT ESP32 DEVKIT V1 |
| ESP32-C3 SuperMini | Nologo ESP32C3 Super Mini |
| Cheap Yellow Display (ESP32-2432S028R) | ESP32-2432S028R CYD |
| Arduino Nano ESP32 | Arduino Nano ESP32 |
| ESP32-DevKitC V4 | ESP32 Dev Module |
| ESP32-S3-DevKitC-1, both versions | ESP32S3 Dev Module |
| ESP32-C3-DevKitM-1 | ESP32C3 Dev Module |
| ESP32-C6-DevKitC-1 | ESP32C6 Dev Module |
| XIAO ESP32C3 | XIAO_ESP32C3 |
| XIAO ESP32S3 and XIAO ESP32S3 Sense | XIAO_ESP32S3 |
| XIAO ESP32C6 | XIAO_ESP32C6 |
| Arduino Uno R3 | Arduino UNO |
| Arduino Nano | Arduino Nano |
| Arduino Uno R4 WiFi | Arduino UNO R4 WiFi |
| Arduino Uno R4 Minima | Arduino UNO R4 Minima |
| Arduino Nano R4 | Arduino Nano R4 |
| Raspberry Pi Pico | Raspberry Pi Pico |
| Raspberry Pi Pico W | Raspberry Pi Pico W |
| Raspberry Pi Pico 2 | Raspberry Pi Pico 2 |
| Raspberry Pi Pico 2 W | Raspberry Pi Pico 2W |

- **SuperMini:** many instructions say *ESP32C3 Dev Module*. That works too, but then set **Tools > USB CDC On Boot** to **Enabled**. Without it, the Serial Monitor stays empty.
- **Cheap Yellow Display:** many guides choose *ESP32 Dev Module*. That works, too. Only the words that begin with `CYD_`, for example `CYD_LED_RED`, do not exist there.
- **Arduino Nano ESP32:** two packages have this board. *esp32* is by Espressif, and *Arduino ESP32 Boards* is by Arduino. The simulator does what the one by Espressif does.
- **Arduino Nano:** the upload fails, and the cable and the port are right? Then your board has an older start program. Choose **Tools > Processor > ATmega328P (Old Bootloader)**. Many cheap copies need this.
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
- **Write `pinMode(pin, INPUT)` before `digitalRead(pin)`.** Without it, some pins of a real board are always LOW: GPIO 4 to 8, 15, 16 and 19 to 21 on the S3, GPIO 0, 1, 18 and 19 on the C3, GPIO 0 and 1 on the C6. On a XIAO, these are D3, D4, D5, D8 and D9 of the S3, and D0 and D1 of the C6. On the Arduino Nano ESP32, these are A3, D2, D3, D4, D5 and D10. The simulator does the same, and a hint tells you.
- **Write `pinMode(pin, OUTPUT)` again after `analogWrite()`, `ledcAttach()` or `tone()`,** when you want to use `digitalWrite()` at the same pin. Without it, `digitalWrite()` has no effect there. A hint tells you.
- **Write `pinMode(pin, INPUT_PULLUP)` again after `analogRead()`,** when the same pin also reads a button. `analogRead()` switches the resistor of the pin off.
- **Dividing by 0:** the ESP32 and the ESP32-S3 crash. The C3 and the C6 go on with a wrong number, and nobody tells you.

### On the XIAO boards and the SuperMini

- **`Serial` is the USB socket.** So the pins TX and RX are free for another device. The speed in `Serial.begin()` does not matter.
- **The light is on at LOW.** `digitalWrite(LED_BUILTIN, LOW)` switches it on. The XIAO ESP32C3 has no light for the sketch, and `LED_BUILTIN` does not exist there.
- **On a XIAO, D4 is not GPIO 4.** The names D0 to D10 are printed on the board. Behind each name is a GPIO number, and it is another one on each board. So write the name: `digitalRead(D4)`. With `digitalRead(4)` you get another pin. On the SuperMini it is easier: the pin 4 is GPIO 4.
- **The pin TX says something at every start.** The chip sends its start text there, with 115200 baud. A device at this pin hears it, too. On a XIAO it is D6, on the SuperMini it is 21.
- **On the C3 and the C6, text can get stuck.** After interrupts were off for a few milliseconds, the official ESP32 package thinks for a moment that the USB cable is gone. A text that you print right then waits for the next one. The DHT library switches interrupts off while it reads its sensor. So a line can come late, and your message "Sensor does not answer" perhaps never. Write `delay(2);` before `Serial.print()`. In the usual way, the simulator always shows the text. In [real hardware mode](REAL-HARDWARE.md) it gets stuck, because the firmware is the real one, and a hint tells you. Nobody has compared this with a real board yet.

### On the Arduino Nano ESP32

- **Write the names of the pins, for example `D4` and `A0`.** A number means the pin on the board, and not the GPIO: `digitalWrite(5, HIGH)` is D5, and that is GPIO 8. A0 to A7 are the numbers 17 to 24. With names, a sketch is always right.
- **Some libraries want the GPIO:** OneWire, ESP32Servo, Adafruit NeoPixel and TFT_eSPI, and also the functions `shiftOut()` and `shiftIn()`. For them, choose **Pin Numbering > By GPIO number (legacy)**, and still write names in the sketch. The Arduino IDE has this menu under **Tools**. In the page, click the board and then **Tools**. The page tells you when a library needs it.
- **FastLED always wants the GPIO.** Write `FastLED.addLeds<WS2812B, 8>(leds, 10)` for a strip at D5. The table [below](#the-pins-of-the-arduino-nano-esp32) has the numbers.
- **The light with three colors is on at LOW,** and it needs `pinMode()` first:

  ```cpp
  pinMode(LED_RED, OUTPUT);       // also LED_GREEN and LED_BLUE
  digitalWrite(LED_RED, LOW);     // on
  analogWrite(LED_RED, 200);      // a weak light: 0 is full, 255 is dark
  ```

  On some of the first boards, green and blue are the other way round.
- **`LED_BUILTIN` is the yellow light at D13,** on at HIGH. D13 is also the pin SCK for SPI.
- **There is no pin with the name 5V.** `VBUS` gives the 5 V of the USB cable. `VIN` is for a power supply of 6 to 21 V.
- **There is no BOOT button.** On a real board, a wire from B1 to GND does the same. B0 and B1 belong to the red and the green light, so connect nothing else there.
- **Files:** in the usual setting, only `FFat` has room for files. For `LittleFS` and `SPIFFS`, choose **Tools > Partition Scheme > With SPIFFS partition (advanced)**, here and in the Arduino IDE.
- **`Serial` is the USB socket.** The pins RX0 and TX1 are `Serial0`. The chip sends its start text to TX1, as on a XIAO.

### A USB keyboard or mouse

A board with the ESP32-S3 can be a keyboard, a mouse, a remote for sound and music, or a game controller for the computer at its USB socket. The other chips cannot do this. Open the example **USB keyboard and mouse**.

1. Click the board, then **Tools**, and choose **USB Mode > USB-OTG (TinyUSB)**. The Arduino IDE has the same menu. On the Arduino Nano ESP32 it is the usual one, and the Arduino IDE calls it **Normal mode (TinyUSB)**.
2. In `setup()`, first write `begin()` for each device, then `USB.begin()`, then `delay(1000)`. The computer needs this moment to know the new keyboard. What you send before is lost.
3. Look at the tab **USB**. It shows what the computer gets: the text, the keys, the mouse and the volume. **Caps Lock** and **Num Lock** are the lights that the computer switches on the keyboard.

- **The simulator does not touch your real computer.** Everything stays in the tab. A real board really writes and clicks on your computer. So give the sketch a button that starts it, and never let it write in `loop()` without a stop.
- **Let the key go.** After `press()` comes `release()` or `releaseAll()`. Otherwise the computer repeats the letter.
- **The letters are for an American keyboard,** here and on the board. When your computer has another layout, a real board writes other letters, for example `z` for `y`.
- **With the other USB Mode**, `USB.begin()` takes the socket away from `Serial`: the keyboard works, but the Serial Monitor stays empty. On the ESP32-S3-DevKitC-1, `Serial` is the socket **UART**, so there both work.
- **On a real XIAO ESP32S3**, the next upload can need the button BOOT: hold it while you plug in the cable.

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

On the Arduino Nano ESP32, some libraries need another setting, too, see [above](#on-the-arduino-nano-esp32).

## The Arduino Uno and the Arduino Nano

These two boards have the chip **ATmega328P**. It is much smaller than an ESP32, so some things are different here. The sketch, the parts, the wires and the Serial Monitor work as with the other boards.

**There is only one way to run a sketch.** The page shows **Real program** in place of **Quick** and **Real hardware**. The official Arduino package makes the same program that a real board gets, and it runs on an emulated chip. The first time, the page needs a download of about 65 to 80 MB. If you have the Arduino IDE 2 with **Arduino AVR Boards**, there is nothing to download. See [REAL-HARDWARE.md](REAL-HARDWARE.md#the-arduino-uno-and-the-arduino-nano).

### What is different from an ESP32

| Topic | Uno and Nano | ESP32 |
|---|---|---|
| Voltage of the pins | 5 V. An input is LOW up to 1.5 V, and HIGH from 3 V on | 3.3 V |
| Current of one pin | At most 40 mA. Better stay under 20 mA | At most 40 mA |
| `analogRead()` | 0 to 1023, for 0 to 5 V | 0 to 4095, for 0 to 3.3 V |
| `analogWrite()` | Only pins 3, 5, 6, 9, 10 and 11. The others can only be on or off | Every pin that can be an output |
| `attachInterrupt()` | Only pins 2 and 3 | Every pin |
| Serial ports | One: the Serial Monitor, at pins 0 and 1. For another device use the library SoftwareSerial | Two or three |
| Speed of `Serial` | Mostly 9600. When you open a project, the Serial Monitor takes the number from the sketch | Mostly 115200 |
| Memory for variables | **2 KB.** An OLED display alone takes 1 KB | More than 200 KB |
| Memory for the program | 32 KB, minus a small start program: 32,256 bytes on the Uno, 30,720 on the Nano | 1.25 MB and more |
| `int` | 16 bits: from -32,768 to 32,767. For bigger numbers write `long` | 32 bits |
| Things that stay without power | The library EEPROM, 1024 bytes | Preferences, files |
| Wi-Fi, Bluetooth, touch pins, tasks, `Serial.printf()` | They do not exist | Yes |

**A sketch for an ESP32 on these boards?** The page and the compiler tell you what to change, for example: *Serial.printf() does not exist on this board. Print one piece after the other.* These are the usual surprises:

- **`(40 * 1000)` is not 40,000.** The result does not fit into 16 bits. Write `40 * 1000L`.
- **A knob at 3V3 only reaches 675.** Connect it to 5V.
- **Limits from an ESP32, such as `if (light < 1200)`, are too big.** The biggest number is 1023 here.
- **The memory is full, and the sketch does strange things.** Then the page shows a hint. Write texts as `Serial.println(F("text"))`: they stay in the program memory.
- **Parts for 3.3 V:** some sensors and displays do not like 5 V at their pins. The simulator does not check this. Read the page of the seller before you connect one to a real Uno.

### The pins

| Work | Uno | Nano |
|---|---|---|
| I2C: SDA, SCL | A4, A5. The two pins SDA and SCL next to AREF are the same two again | A4, A5 |
| SPI: SCK, MISO, MOSI, SS | 13, 12, 11, 10 | D13, D12, D11, D10 |
| Serial: RX, TX | 0, 1 | D0, D1 |
| Analog pins | A0 to A5 | A0 to A7 |
| PWM | 3, 5, 6, 9, 10, 11 | D3, D5, D6, D9, D10, D11 |
| Interrupts | 2, 3 | D2, D3 |

- **On the Nano, write only the number:** `digitalWrite(4, HIGH)` for the pin with the name D4. The names A0 to A7 stay as they are.
- **A6 and A7 of the Nano can only do `analogRead()`.** They are no digital pins.
- **Pins 0 and 1** belong to the Serial Monitor. Leave them free.
- **The library Servo switches the PWM of pins 9 and 10 off,** and `tone()` the one of pins 3 and 11. A real board does the same.

## The Arduino Uno R4 and the Arduino Nano R4

The Uno R4 WiFi, the Uno R4 Minima and the Nano R4 have the chip **RA4M1**. The sketch, the parts, the wires and the Serial Monitor work as with the other boards.

**[Wi-Fi of the Uno R4 WiFi](#wi-fi-of-the-uno-r4-wifi) works,** with the library `WiFiS3.h`. **Its Bluetooth does not work in the simulator yet:** `BLE.begin()` says 0, and a hint tells you.

**There is only one way to run a sketch.** The page shows **Real program**. The first time, it needs a download. If you have the Arduino IDE 2 with version 1.6 or newer (1.x) of **Arduino UNO R4 Boards**, there is nothing to download. See [REAL-HARDWARE.md](REAL-HARDWARE.md#the-arduino-uno-r4-and-the-arduino-nano-r4).

### Wi-Fi of the Uno R4 WiFi

On this board, a second chip does the Wi-Fi: an ESP32-S3. The RA4M1 sends it short commands over a serial port. The library `WiFiS3.h` of Arduino does that, and in the simulator it runs as it is. We play the second chip.

These things work: `WiFi.begin()`, `WiFi.status()`, `localIP()`, `RSSI()`, `scanNetworks()`, `disconnect()`, `hostByName()`, `config()`, `getTime()`, `WiFiClient`, `WiFiSSLClient`, `WiFiServer`, `WiFiUDP`, and a network of its own with `WiFi.beginAP()`. The libraries `ArduinoHttpClient` and `ArduinoMqttClient` work, too. The router, the switch for the internet and the faults on purpose are the same as for an ESP32. The examples 127 and 128 show a web page and a clock.

What you should know:

- `WiFi.begin()` waits until the board is connected. After 10 seconds it gives up and returns 4. The hint says if the name or the password is wrong.
- `WiFiSSLClient` checks the certificate of the server. Without `setCACert()`, the list of Node.js takes the place of the list in the real chip. The two lists can be different.
- The two chips talk with 115200 baud, so not more than about 11 KB per second go through.
- `server.available()` gives a visitor only when the visitor has sent something.
- `scanNetworks()` finds only the router of the simulator.
- `WiFi.setHostname()` waits for 10 seconds: version 1.6.0 of the library looks for an answer that cannot come. The simulator does not use the name.
- The simulator answers for the usual time servers itself, so the time also comes where a network blocks them.

These things do not work, and a hint says so: Bluetooth (`ArduinoBLE`), `WiFi.ping()`, `setEccSlot()`, and what the second chip keeps in its memory (`Preferences`, `WiFiFileSystem`, `SoftwareATSE`). Arduino Cloud does not work with this board either.

**A new sketch over Wi-Fi** works with the library `OTAUpdate.h` of the official package: the board downloads a file from a web server, and starts it. See [A new sketch over Wi-Fi](USE.md#a-new-sketch-over-wi-fi). `OTAUpdate` without the name of a file updates the second chip itself. That does not work here, and a hint says so. The library `ArduinoOTA` does not work with this board.

**Nobody compared this with a real board.** The program of the real second chip is public, but it has no license, so we did not read it. We know the commands from the library. The numbers of `WiFi.status()` while the board is not connected, the times for joining a network, and that the board joins again by itself are those of an ESP32 board. Not tried: a name or a password with a comma, multicast, `setConnectionTimeout()`, and the faults "drops" and "slow".

### What is different from the Uno R3

| Topic | Uno R4 and Nano R4 | Uno R3 |
|---|---|---|
| Voltage of the pins | 5 V. An input is LOW up to 1 V, and HIGH only from 4 V on | 5 V. HIGH from 3 V on |
| Current of one pin | At most 8 mA | At most 40 mA |
| `analogRead()` | 0 to 1023. After `analogReadResolution(14)` it is 0 to 16383 | 0 to 1023 |
| A real analog output | A0: `analogWrite(A0, value)` gives 0 to 5 V | None, only PWM |
| Memory | 32 KB for variables, 256 KB for the program, 8 KB EEPROM | 2 KB, 32 KB, 1 KB |
| Serial ports | `Serial` is the USB socket. `Serial1` is at the pins 0 (RX) and 1 (TX) | One, at the pins 0 and 1 |
| More on the board | A matrix of 12 x 8 lights (Uno R4 WiFi), a calendar | |

- **An LED needs a resistor of 560 ohms or more.**
- **A sensor with a 3.3 V output,** for example the PIR motion sensor, is not HIGH for sure at a digital pin. The simulator does not count it as HIGH and gives a hint. At an analog pin, with `analogRead()`, it works.
- **The matrix:** write `#include <Arduino_LED_Matrix.h>`, then `ArduinoLEDMatrix matrix;` and `matrix.begin();`. `matrix.renderBitmap(frame, 8, 12);` shows a picture from `byte frame[8][12]`.
- **The calendar:** `#include <RTC.h>`. It is a part of the package.

### The pins of the R4 boards

| Work | Uno R4 WiFi | Uno R4 Minima | Nano R4 |
|---|---|---|---|
| I2C: SDA, SCL | A4, A5 | A4, A5 | A4, A5 |
| SPI: SCK, MISO, MOSI, SS | 13, 12, 11, 10 | 13, 12, 11, 10 | D13, D12, D11, D10 |
| `Serial1`: RX, TX | 0, 1 | 0, 1 | D0, D1 |
| Analog inputs | A0 to A5 | A0 to A5 | A0 to A7 |
| PWM | 0 to 13, A4, A5 | 0 to 13, A4, A5 | D0 to D13, A4, A5 |
| Interrupts | 0 to 3, 6, 8, 11, 12, A1 to A5 | 0 to 3, 8, 12, 13, A1 to A5 | D0 to D3, D8, D12, D13, A1 to A6 |
| Light on the board, `LED_BUILTIN` | L, pin 13 | L, pin 13 | Pin 22, the yellow light next to the USB socket |

- **On an Uno R4, write the number:** `13`. On the Nano R4, `D4` and `4` are the same pin.
- **The Nano R4 has an RGB light, too:** `LEDR`, `LEDG` and `LEDB`. Each one is on at LOW.
- **The program for a real board:** **…**, **Save the program (.bin)**.

### A sketch for an ESP32 on the R4 boards

The page and the compiler tell you what to change. These are the usual surprises:

- **`Serial.printf()` does not exist.** Print one piece after the other.
- **The first text can get lost.** Write `delay(1000);` after `Serial.begin(115200);`.
- **Pins have no place in `begin()`.** Write `Wire.begin()`, `SPI.begin()` and `Serial1.begin(9600)` without pin numbers.
- **`ledcAttach()` and `dacWrite()` do not exist.** Use `analogWrite()`. For a real voltage, use it at A0.
- **`Preferences` and files in the flash do not exist.** Use the library `EEPROM`.
- **The limits from an ESP32 are too big:** `analogRead()` gives 0 to 1023 for 0 to 5 V.
- **For a servo motor,** write `#include <Servo.h>`.
- **For the watchdog,** write `#include <WDT.h>`, then `WDT.begin(2000);` and `WDT.refresh();`.
- **To restart the board,** write `NVIC_SystemReset();`.
- **Tasks** need `#include <Arduino_FreeRTOS.h>`. The chip has one core, so use `xTaskCreate()`, and write `vTaskStartScheduler();` at the end of `setup()`.

## The Raspberry Pi Pico boards

The Pico and the Pico W have the chip **RP2040**. The Pico 2 and the Pico 2 W have the newer chip **RP2350**. The sketch, the parts, the wires and the Serial Monitor work as with the other boards.

**[Wi-Fi of the Pico W and the Pico 2 W](#wi-fi-of-the-pico-w-and-the-pico-2-w) works,** with the library `WiFi.h`. **Their Bluetooth does not work in the simulator yet:** the page tells you when you press **Start**.

**MicroPython does not work.** Many guides for the Pico use it. The simulator only runs Arduino sketches in C++.

**There is only one way to run a sketch.** The page shows **Real program** in place of **Quick** and **Real hardware**. The package [arduino-pico](https://github.com/earlephilhower/arduino-pico) by Earle F. Philhower makes the same program that a real board gets, and it runs on an emulated chip. The first time, the page needs a big download. If you have the Arduino IDE 2 with version 6 of this package, there is nothing to download. See [REAL-HARDWARE.md](REAL-HARDWARE.md#the-raspberry-pi-pico-boards).

### What is different from an ESP32

| Topic | Pico boards | ESP32 |
|---|---|---|
| Voltage of the pins | 3.3 V. An input is LOW up to 0.8 V, and HIGH from 2 V on | 3.3 V |
| Current of one pin | At most 12 mA | At most 40 mA |
| `analogRead()` | 0 to 1023. After `analogReadResolution(12)` it is 0 to 4095 | 0 to 4095 |
| Analog pins | Only GP26, GP27 and GP28: A0 to A2 | More pins |
| `analogWrite()` and `attachInterrupt()` | Every pin | `analogWrite()`: every output pin. `attachInterrupt()`: every pin |
| `Serial` | The USB socket | A serial port, or the USB socket: it depends on the board |
| Things that stay without power | The library EEPROM, and files with LittleFS | Preferences, files |
| Memory for variables | 264 KB on the RP2040, 520 KB on the RP2350 | 300 to 400 KB |
| Touch pins, real analog outputs | They do not exist | On some chips |

**A sketch for an ESP32 on these boards?** The page and the compiler tell you what to change. These are the usual surprises:

- **A number in the sketch is the number of the GP pin:** GP15 is `15`.
- **`Serial` is lost before the port is open.** Write `while (!Serial) delay(10);` after `Serial.begin()`, then the sketch waits for the Serial Monitor. A real board does the same.
- **EEPROM needs two lines more.** First `EEPROM.begin(512);`, and after `EEPROM.put()` write `EEPROM.commit();`.
- **LittleFS needs room.** With the usual setting, the flash memory has no room for files, as in the Arduino IDE. Click the board, then **Tools**, and choose a **Flash Size** with FS, for example 64KB.
- **Pins have no place in `begin()`.** `Wire.begin()`, `SPI.begin()` and `Serial2.begin(9600)` take no pin numbers. For other pins, call `setSDA()`, `setSCL()`, `setSCK()`, `setTX()` and so on first.
- **The limits from an ESP32 are too big** as long as you do not write `analogReadResolution(12);`.
- **The second core** has its own two functions: `setup1()` and `loop1()`.
- **Tasks** need `#include <FreeRTOS.h>` and `#include <task.h>`. The simulator then switches FreeRTOS on. In the Arduino IDE, choose **Tools > Operating System > FreeRTOS SMP**.

### The pins

The pins are at the same places on all four boards.

| Work | Pico boards |
|---|---|
| I2C: SDA, SCL (`Wire`) | GP4, GP5 |
| Second I2C (`Wire1`): SDA, SCL | GP26, GP27 |
| SPI: SCK, MISO, MOSI, SS | GP18, GP16, GP19, GP17 |
| Second SPI (`SPI1`): SCK, MISO, MOSI, SS | GP14, GP12, GP15, GP13 |
| `Serial1`: TX, RX | GP0, GP1 |
| `Serial2`: TX, RX | GP8, GP9 |
| Analog pins | GP26, GP27, GP28 |
| Light on the board, `LED_BUILTIN` | GP25. On the two W boards it hangs on the Wi-Fi chip |

- **On the two W boards, write `LED_BUILTIN`,** not a number. The light is not at a GPIO there.
- **There is no reset button.** A wire from RUN to GND restarts the chip. The button **BOOTSEL** does not restart the board. A sketch can read it with `BOOTSEL`.
- **Parts for 5 V:** a pin of a Pico takes only 3.3 V. For a part that gives 5 V, use two resistors, as in the example **Parking sensor (Pico)**.
- **The program for a real board:** **…**, **Save the program (.uf2)**.

### Wi-Fi of the Pico W and the Pico 2 W

On these boards, a second chip does the Wi-Fi: a CYW43439. We play this chip. The library `WiFi.h` and the network code of the package run as they are, so your sketch does the same work as on the real board.

These things work: `WiFi.begin()`, `status()`, `localIP()`, `RSSI()`, `SSID()`, `macAddress()`, `disconnect()`, `config()`, `setHostname()`, `hostByName()`, `scanNetworks()`, `WiFiMulti`, `WiFiClient`, `WiFiServer`, `WebServer`, `HTTPClient`, `WiFiUDP`, `NTP`, `WiFiClientSecure` with `setInsecure()` or `setCACert()`, a network of its own with `WiFi.softAP()` or `WiFi.beginAP()`, `DNSServer`, and names such as `pico.local` with `LEAmDNS.h`. The libraries `ArduinoHttpClient` and `ArduinoMqttClient` work, too. The router, the switch for the internet and the faults on purpose are the same as for an ESP32. The examples 129 and 130 show a web page and a clock.

What you should know:

- **`WiFi.begin()` waits** until the board is connected. After about 30 seconds it gives up and returns 4, also with a wrong password. The hint says if the name or the password is wrong. After `WiFi.mode()`, it does not wait.
- **The board does not connect again by itself.** After the router was away, call `WiFi.begin()` again. `WiFi.status()` is 0 then. The example 129 shows how.
- **In its own network, `WiFi.localIP()` gives no address.** Write `WiFi.softAPIP()`.
- **With `WiFi.config()`, `WiFi.begin()` returns 3 at once,** before the board is really in the network. Wait a moment before you use it.
- **The time from the internet:** `NTP.begin("pool.ntp.org");` and `NTP.waitSet();`. `getLocalTime()` and `configTzTime()` do not exist here.
- **Names in the home network:** `#include <LEAmDNS.h>`, and `MDNS.update();` in `loop()`.
- `scanNetworks()` finds only the router of the simulator.
- `WiFi.ping()` gets an answer from the router and from other simulated boards, but not from the internet. A hint says so.
- The simulator answers for the usual time servers itself, so the time also comes where a network blocks them.

**A new sketch over Wi-Fi** works with `ArduinoOTA`. The board keeps the new sketch in its area for files first. So click the board, then **Tools**, and choose a **Flash Size** with an FS that is bigger than your sketch: **FS: 1MB** is right for most. Without it, a warning tells you. See [A new sketch over Wi-Fi](USE.md#a-new-sketch-over-wi-fi). `HTTPUpdate` and `HTTPUpdateServer` use the same way, but nobody tried them here.

These things do not work: Bluetooth and Arduino Cloud. A warning or a hint says so. `ESPAsyncWebServer` needs one more library, `RPAsyncTCP`, and nobody tried it here.

**Nobody compared this with a real board.** The names and the order of the calls are from the package 6.5.0. Other versions of it were not tried. The time for joining the network, the time until the board sees that the router is gone, and that it does not come back by itself are not measured. A real board needs a few seconds more to join. IPv6 was only tried a little, and low power is not simulated.

### The Pico boards in the Arduino IDE

The Arduino IDE does not have these boards at the start.

1. Open **File > Preferences** (on a Mac: **Arduino IDE > Settings**).
2. In **Additional boards manager URLs**, write `https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json`
3. Open the **Boards Manager**, type `pico`, and install the package by **Earle F. Philhower**.
4. Choose your board under **Tools > Board**.

There is also the package **Arduino Mbed OS RP2040 Boards** by Arduino, with a Pico in it. The simulator does what the one by Philhower does.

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
- **The Sense** needs `SD.begin(21)` for its memory card. The card uses D8, D9 and D10. Its CS pin is also the light `LED_BUILTIN`, so do not use the light together with the card. Its microphone is at GPIO 42 and 41: `I2S.setPinsPdmRx(42, 41)`. Write these numbers in the sketch, because the Arduino IDE does not know the names D11 and D12.

## The pins of the Arduino Nano ESP32

Write the printed names in the sketch. Only RX0 and TX1 have other names there: `D0` and `D1`.

| Printed | GPIO | Also used for | Can also do |
|---|---|---|---|
| D13 | GPIO 48 | SCK, `LED_BUILTIN` | |
| D12 | GPIO 47 | MISO | |
| D11 | GPIO 38 | MOSI | |
| D10 | GPIO 21 | SS | |
| D9 | GPIO 18 | | analog without Wi-Fi |
| D8 | GPIO 17 | | analog without Wi-Fi |
| D7 | GPIO 10 | | analog, touch |
| D6 | GPIO 9 | | analog, touch |
| D5 | GPIO 8 | | analog, touch |
| D4 | GPIO 7 | | analog, touch |
| D3 | GPIO 6 | | analog, touch |
| D2 | GPIO 5 | | analog, touch |
| TX1 | GPIO 43 | TX of `Serial0` | |
| RX0 | GPIO 44 | RX of `Serial0` | |
| A0 | GPIO 1 | | analog, touch |
| A1 | GPIO 2 | | analog, touch |
| A2 | GPIO 3 | | analog, touch |
| A3 | GPIO 4 | | analog, touch |
| A4 | GPIO 11 | SDA | analog without Wi-Fi, touch |
| A5 | GPIO 12 | SCL | analog without Wi-Fi, touch |
| A6 | GPIO 13 | | analog without Wi-Fi, touch |
| A7 | GPIO 14 | | analog without Wi-Fi, touch |
| B0 | GPIO 46 | `LED_RED` | |
| B1 | GPIO 0 | `LED_GREEN` | |
| 3V3, GND, VBUS, VIN, RST | | 3.3 V, minus, 5 V from USB, a power supply, restart | |

- **`LED_BLUE`** is GPIO 45. It is not at a pin.
- **Another device:** `Serial1.begin(9600, SERIAL_8N1, D2, D3)`. The first pin is RX, the second one TX.
- **Wake up from deep sleep:** A0 to A7, D2 to D10 and B1. The functions for it want the GPIO: `esp_sleep_enable_ext0_wakeup((gpio_num_t)digitalPinToGPIONumber(D2), 0)`.

## The Cheap Yellow Display

This board has an ESP32 at the back and a touch display at the front. Its real name is **ESP32-2432S028R**. In the simulator you look at the display. The buttons, the sockets, the light and the memory card are on the back of a real board. Here they look out at the edges.

| Part on the board | Its GPIOs | In the sketch |
|---|---|---|
| Display ILI9341, 240 x 320 points | SCK 14, MISO 12, MOSI 13, CS 15, DC 2 | `SPIClass screenBus(HSPI);` The pin for the reset is `-1` |
| Light of the display | 21 | `digitalWrite(21, HIGH)` switches it on, `analogWrite(21, 80)` makes it weaker |
| Touch panel XPT2046 | CLK 25, OUT 39, DIN 32, CS 33, IRQ 36 | `SPIClass touchBus(VSPI);` and `touchBus.begin(25, 39, 32, 33);` |
| Memory card | SCK 18, MISO 19, MOSI 23, CS 5 | `SD.begin(5)` |
| Light with three colors | red 4, green 16, blue 17 | On at LOW |
| Light sensor | 34 | `analogSetAttenuation(ADC_0db)` first. A lower number is more light |
| Sound for the socket SPEAK | 26 | `tone(26, 440)` |
| The button BOOT | 0 | `digitalRead(0)` is LOW while you hold it |

| Socket | Its pins | For |
|---|---|---|
| CN1 | GND, IO22, IO27, 3.3V | Your own parts. For I2C, write `Wire.begin(27, 22)` |
| P3 | GND, IO35, IO22, IO21 | IO35 can only read. Leave IO21 free: it is the light of the display |
| P1 | VIN, TX, RX, GND | TX and RX belong to the Serial Monitor |
| SPEAK | the two wires of a small speaker | Sound. In the simulator, take a passive buzzer |

- **Only three pins are free:** GPIO 22, 27 and 35. When you change to this board, the page gives them to your parts, and it names the wires that found no pin.
- **The touch panel and the memory card share one bus.** An ESP32 has two SPI buses for a sketch, and the display needs one of them. So the touch panel and the card take turns: only the one that began last works. To change over, end one and begin the other: `touchBus.end();` and then `SD.begin(5);`. Back again: `SD.end(); SPI.end();` and then `touchBus.begin(25, 39, 32, 33);`. A hint tells you when the wrong one is on.
- **The button Turn** on the board turns the drawing. Choose the position that fits `setRotation()` in your sketch, so that you can read the picture.
- **A newer version of this board has two USB sockets.** Many of them show the wrong colors: white is black. Then write `tft.invertDisplay(true);` on the real board. The simulator has the version with one socket.

With the library **TFT_eSPI**, these lines tell it what is where. Here they belong into the file [`tft_setup.h`](USE.md#libraries). For the Arduino IDE, they belong into the file `User_Setup.h` of the library.

```cpp
#define ILI9341_2_DRIVER
#define TFT_WIDTH 240
#define TFT_HEIGHT 320
#define TFT_SCLK 14
#define TFT_MISO 12
#define TFT_MOSI 13
#define TFT_CS 15
#define TFT_DC 2
#define TFT_RST -1
#define TFT_BL 21
#define TFT_BACKLIGHT_ON HIGH
#define USE_HSPI_PORT
#define SPI_FREQUENCY 55000000
#define LOAD_GLCD
```

The touch functions of TFT_eSPI do not work with this board, because its touch panel has other pins than its display. The example **Cheap Yellow Display: panel** has a small file `touch.h` that you can copy. Or use the library XPT2046_Touchscreen. It has an automatic test in the simulator, with the touch display on an ESP32 DevKit V1. We have not tested it with this board.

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

The names, the places and the numbers of the pins were compared with the pin maps of the makers, and with the official ESP32 package 3.3.7 for Arduino. What a chip can do is from the documents of Espressif. This was in December 2026. The pins of the Uno R4 and Nano R4 are from the documents of Arduino and from the package arduino:renesas_uno 1.6.0. The pins of the Pico boards are from the datasheets of Raspberry Pi and from the package rp2040:rp2040 6.5.0. **Nobody has compared the new boards with a real board yet,** also not the Uno, the Nano, the R4 boards and the Pico boards. [What is not there on a Pico](REAL-HARDWARE.md#the-raspberry-pi-pico-boards).

These things are not as on a real board. [LIMITS.md](LIMITS.md) has the ones for all boards. Some of them are better in [real hardware mode](REAL-HARDWARE.md), because the real firmware runs there. The table says it.

| Topic | Here | Real board |
|---|---|---|
| Analog inputs | [The curve of each chip](REAL-HARDWARE.md#analog-inputs), but without noise: 3.3 V gives 4095 on the C3 and the S3, and about 3285 on the C6 | The C3 is at 4095 from about 2.9 V on, the S3 from about 3.1 V on. The C6 gives only about 3285 at 3.3 V. Every chip is a little different, and the value jumps a little. `analogReadMilliVolts()` is right on all of them |
| Touch on the S3 | About 30,000 without a finger, about 117,000 with a finger. We invented these numbers | It depends on your wires. Print the numbers first, then choose your limit |
| `Serial` over USB (XIAO, SuperMini, Arduino Nano ESP32) | The Serial Monitor sees everything | Text [can get stuck](#on-the-xiao-boards-and-the-supermini) on the C3 and the C6. After a restart, the computer needs a moment to find the board again. The first lines can be lost. In deep sleep, the USB port is gone |
| The second USB socket (ESP32-S3-DevKitC-1, ESP32-C6-DevKitC-1) | Only drawn. `Serial` is the socket **UART** | The chip itself is behind this socket. With **USB CDC On Boot**, `Serial` goes there |
| Pins that the chip reads when it starts, also BOOT | The simulator does not look at them. A sketch always starts | With the wrong level, the board does not start the sketch |
| One core (C3, C6) | Tasks still run at the same time. In real hardware mode, they take turns | They take turns |
| Resistors in deep sleep, dividing by 0 | See [above](#a-sketch-for-a-newer-chip). In real hardware mode, as on the board | |
| The start of the Arduino Nano ESP32 | The sketch begins at once. In real hardware mode, as on the board | The three colors light up one after the other. `setup()` begins after about a second |
| The USB socket of the Arduino Nano ESP32 | Real hardware mode uses the setting **USB Mode > Debug mode (Hardware CDC)**, so you see every text. A sketch for a USB keyboard or mouse gets **Normal mode (TinyUSB)**, and also the board when you choose it under **Tools** | The usual setting is **Normal mode (TinyUSB)**. The first texts of a sketch can be lost there, before the computer has found the board |
| The computer at the USB socket | It needs about half a second to find a new keyboard. It has the American layout, and it does not start programs or paint. The tab **USB** shows what it gets | It depends on the computer. We did not measure it |
| Free memory (`ESP.getFreeHeap()`) | It begins with the number of a small sketch in real hardware mode, and counts what your sketch takes. In real hardware mode, it is the one of the real firmware | |
| [Upload from the Arduino IDE](UPLOAD.md) | With the ESP32 DevKit V1, the Arduino Uno and Nano boards, and the Raspberry Pi Pico boards. With another board, the button **Port** is not there | |
| The extra memory of the S3 (PSRAM) | Off, as in the usual settings of the Arduino IDE. You cannot switch it on. On the Arduino Nano ESP32 it is always on, as on the real board | **Tools > PSRAM** |
| The light sensor of the Cheap Yellow Display | 300 kΩ in the dark and 5 to 10 kΩ in light, as in its catalog. The catalog does not say how much light, so our numbers with lux are a guess | People who know this board well write that the sensor is not reliable |
| The speaker of the Cheap Yellow Display | The sound is as strong as it can be, and the first wire makes it alone | The amplifier drives both wires. People write that it sounds bad |
| Two of the sockets of the Cheap Yellow Display | IO22 is in CN1 and in P3, as people measured it | The diagram of the maker says that this pin of CN1 leads to nothing |
| Camera of the Sense | Not there | |
| Microphone of the Sense | It hears one tone, a clap and a little noise. The sliders above the board say how loud and how high. D11 and D12 belong to it, so you cannot connect anything to them | It hears the room |
| Contacts for a battery, choice of the antenna on the XIAO ESP32C6 | Not there. `WIFI_ENABLE` and `WIFI_ANT_CONFIG` change nothing | |
| Zigbee, Thread and Matter on the C6 | Not there | |
| Current for the light of the XIAO ESP32S3 | Calculated with a resistor of 1.5 kΩ, as on the C6. We did not find the real value | |
