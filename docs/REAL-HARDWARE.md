# Real hardware mode

The simulator can run a sketch in two ways:

- **The usual way:** your sketch becomes a program for your computer. It starts in a second. This is the best way to learn and to try things.
- **Real hardware mode:** your sketch becomes the **same firmware that the Arduino IDE sends to a real board**. It runs on an emulated ESP32 chip, inside of your computer. The start needs some seconds, and a big download is necessary once.

The circuit, the parts, the Serial Monitor, the router, the phone and the files are the same in both. All [boards with an ESP32](BOARDS.md) work in both ways, with the chips ESP32, ESP32-C3, ESP32-S3 and ESP32-C6. The Arduino Uno R3, the Arduino Nano, the Uno R4, the Nano R4 and the Raspberry Pi Pico boards always run the real program: see [the Uno and the Nano](#the-arduino-uno-and-the-arduino-nano), [the Uno R4 and the Nano R4](#the-arduino-uno-r4-and-the-arduino-nano-r4) and [the Pico boards](#the-raspberry-pi-pico-boards).

![The example Blink in real hardware mode: the Serial Monitor shows the start text of the chip](real-hardware.png)

## When is it useful?

- Before you put your project on a real board. The memory is as small as on the board, and the compiler is the one of the board.
- When a library does not work in the usual way, because it needs the real ESP32 code.
- To learn what a crash, a watchdog or a full memory looks like on a real board.
- To upload a sketch from the Arduino IDE, as to a real board: [the port of the board](UPLOAD.md), with the ESP32 DevKit V1 and with the Arduino and Raspberry Pi Pico boards. Or from Arduino Cloud, [over the air](UPLOAD.md#with-arduino-cloud).
- As the last check of a [test](TESTING.md#with-the-real-firmware), or of a project that an [AI agent](MCP.md#what-the-agent-can-do) wrote.

## Switch it on

1. Press **Real hardware** at the top of the page. **Quick** is the usual way.
2. The first time, a window says what is missing for your board, and how big it is. Press **Download**. You can go on working while it loads. The sizes are in the table below.
3. Press **Start**. The compiler works longer than in the usual way. These are the times on a Mac with an M1 Pro chip:

| | A small sketch | A big one, with Wi-Fi, Bluetooth or Arduino Cloud |
|---|---|---|
| The first start of a project | 9 seconds | 11 to 40 seconds |
| After a change | 4 seconds | 6 to 11 seconds |
| Without a change | At once | At once |

Then the chip starts, which needs half a second, as on a real board.

Do you have the Arduino IDE 2 with the package **esp32 by Espressif Systems**, version 3? Then the simulator uses it, and only 6 MB are missing, for every board. It changes nothing in the folder of the Arduino IDE.

You can also do the download in the terminal. For another board, write its name:

```bash
node simulator.mjs --install real
```

```bash
node simulator.mjs --install real "XIAO ESP32C3"
```

With Docker it works too, but without [the port of the board](UPLOAD.md). The download goes into your storage `tuts-simulator`, so it stays there when you update.

### How big is the download?

It depends on the chip of your board, and a little on your system. These are the sizes without the Arduino IDE:

| Chip | Boards | Download | Must be free on the disk | Stays on the disk |
|---|---|---|---|---|
| ESP32 | ESP32 DevKit V1, ESP32-DevKitC V4, Cheap Yellow Display | 475 to 555 MB | 2 GB | 1.4 GB |
| ESP32-S3 | ESP32-S3-DevKitC-1, Arduino Nano ESP32, XIAO ESP32S3, also the Sense | 495 to 575 MB | 2.1 GB | 1.4 GB |
| ESP32-C3 | ESP32-C3-DevKitM-1, SuperMini, XIAO ESP32C3 | 750 to 870 MB | 3.5 GB | 2.5 GB |
| ESP32-C6 | ESP32-C6-DevKitC-1, XIAO ESP32C6 | 760 to 880 MB | 3.5 GB | 2.5 GB |

Another board with the same chip needs nothing more. Another chip needs less than the first one, because a part of it is there already. There are two compilers: one for the ESP32 and the ESP32-S3, another one for the ESP32-C3 and the ESP32-C6. With the same compiler, the next chip needs only 45 to 65 MB. With the other compiler, it needs 365 to 465 MB for the ESP32 or the ESP32-S3, and 640 to 765 MB for the ESP32-C3 or the ESP32-C6.

### What it downloads

| What | For | Size | License |
|---|---|---|---|
| [ESP32 package](https://github.com/espressif/arduino-esp32) 3.3.7 | The official package for the Arduino IDE, with the compiler. Only the parts for the chip of your board | 450 to 850 MB | LGPL-2.1, its tools GPL and others |
| [arduino-cli](https://github.com/arduino/arduino-cli) 1.6.1 | It makes the firmware. The Arduino IDE has the same program inside | 20 MB | GPL-3.0 |
| [ROM of the chips](https://github.com/espressif/esp-rom-elfs) | The program that is built into every chip | 5 MB | Apache-2.0 |
| Emulated chip | A program that works like the chip. It is [`esp32sim`](https://github.com/mikroverk/esp32sim) with some additions of ours. There is one for each chip | 1 MB | MIT |

Every file is checked: a file that is not exactly the one that its makers published is deleted. Everything is in the folder `engine` of the simulator. Delete this folder to get rid of it. On Windows, it can also be `tuts-esp32-simulator` in the folder `AppData\Local`, when the simulator is in a folder with a long name.

## What is different from the usual way

| Topic | The usual way | Real hardware mode |
|---|---|---|
| The program | A program for your computer | The firmware for the board |
| The compiler and its messages | The one of your computer | The one of the ESP32, as in the Arduino IDE |
| Libraries that write directly into the chip | Need our stand-ins, or do not work | Work without changes, as long as the emulated chip has that part |
| Memory | As much as your computer has | Like the board. A block of 200,000 bytes is refused |
| Size of the sketch | No limit | 1.25 MB with the usual setting, 3 MB on the Arduino Nano ESP32, or 3.2 MB on the XIAO ESP32S3. See [Too big?](#too-big) |
| `long`, pointers | 64 bits on a Mac and on Linux | 32 bits |
| Tasks | All at the same time | Two cores, or one on the C3 and the C6. The task with the higher priority goes first |
| A crash | A short hint | The real text (`Guru Meditation Error`), and below it our explanation, mostly with the line of your sketch |
| Dividing by 0 | The sketch stops, and a hint tells you | A crash on the ESP32 and the ESP32-S3. On the C3 and the C6 the answer is -1, and the sketch goes on |
| Watchdog, restart, deep sleep | Imitated | The real code of Espressif |
| The router goes away | The sketch hears it at once | The firmware notices it after about 8 seconds, as on a board |
| The voltage falls for a moment ([a fault](TESTING.md#break-things-on-purpose)) | The board restarts, with a short text of ours | The real text `Brownout detector was triggered`, then the restart |
| A new sketch over Wi-Fi (OTA) | Works. The file `.bin` is not a real firmware, it only stands for your sketch | The board writes the real firmware into its flash memory and starts it |
| Upload from the Arduino IDE | Not possible | Works with the ESP32 DevKit V1, see [the port of the board](UPLOAD.md) |
| Upload from Arduino Cloud | Not possible | Works [over the air](UPLOAD.md#with-arduino-cloud) |
| An I2C chip that refuses a reading, for example an SHT31 without a new measurement | `requestFrom()` gives 0, as on the board | `requestFrom()` gives bytes with the value 255. The usual libraries see that it is wrong |
| Analog inputs | The curve of the real converter, calculated | The real functions of Espressif, with the same curve. It is different for each chip, see [Analog inputs](#analog-inputs) |
| `digitalWrite()` after `analogWrite()` or `tone()` at the same pin | On the ESP32, it works. On the newer chips, it has no effect until the next `pinMode()` | It has no effect until the next `pinMode()`, on every chip |
| `digitalRead()` without `pinMode()` | On the ESP32, it shows the level of every pin | Some pins are always LOW then, on every chip. On the ESP32 these are GPIO 25, 26 and 32 to 39 |
| The resistors of `INPUT_PULLUP` in deep sleep | They stay on | They go off, as on the board. [What to write](BOARDS.md#deep-sleep) |
| Several `.ino` files | Each one is compiled for itself | Put together, as in the Arduino IDE: first `sketch.ino`, or the one with `setup()`, then the others |
| A file that you add or delete in the tab **Files** | The sketch sees it at once | The sketch sees it after the next start of the board. Press **EN** |
| The same project in two windows | Both boards share their files | Every board has a flash memory and files of its own |
| The first lines in the Serial Monitor | Your text | The start text of the chip, for example `rst:0x1 (POWERON_RESET)`, then your text |
| Arduino Cloud and other encrypted servers | Work | Work. The encryption is inside of the firmware |

## Analog inputs

A real chip does not measure a voltage exactly, and each kind of chip has other limits. This mode shows them:

| Chip | `analogRead()` at 3.3 V | From this voltage on, the number does not grow any more |
|---|---|---|
| ESP32 | 4095 | About 3.1 V. Under 0.14 V you always get 0 |
| ESP32-S3 | 4095 | About 3.1 V |
| ESP32-C3 | 4095 | About 2.9 V |
| ESP32-C6 | About 3285 | It never comes to 4095, because a pin allows only 3.3 V |

So a sketch that thinks "4095 is 3.3 V" is a little wrong on every board, and very wrong on the C6. **Use `analogReadMilliVolts()`**: it knows these differences and gives thousandths of a volt.

Every real chip is a little different, and its maker writes the correction into it. The numbers here are the usual ones from real chips that other people have published: eleven chips ESP32-S3, four ESP32-C3 and only one ESP32-C6. A real chip also has some noise. The simulated one has none.

## Too big?

When the compiler is ready, the Serial Monitor says how much of the flash memory and of the memory the sketch uses, as in the Arduino IDE.

The flash memory of most boards has 4 MB. A **Partition Scheme** says which part of it is for the sketch and which part is for files. With the usual one, a sketch can have 1.25 MB. That is too small for some projects, for example for Wi-Fi with encryption and Bluetooth together.

Click the board in the circuit, open **Tools** and choose another one. It is saved with your project:

| Partition Scheme | Sketch | Files |
|---|---|---|
| Default 4MB with spiffs | 1.25 MB | 1.4 MB, LittleFS or SPIFFS |
| Default 4MB with ffat | 1.25 MB | 1.4 MB, FFat |
| Minimal SPIFFS | 1.9 MB | 128 KB |
| No OTA | 2 MB | 1.9 MB |
| Huge APP | 3 MB | 896 KB |

The XIAO ESP32C6 and the ESP32-C3 SuperMini do not have **Minimal SPIFFS**. Some boards have more flash memory, and other schemes for it:

| Board | Partition Scheme | Sketch | Files |
|---|---|---|---|
| XIAO ESP32S3, also the Sense, 8 MB. It has only these two | Default with spiffs | 3.2 MB | 1.5 MB, LittleFS or SPIFFS |
| | Maximum APP | 7.9 MB | Nothing |
| Arduino Nano ESP32, 16 MB. It has only these two | With FAT partition (default) | 3 MB | 9.4 MB, FFat |
| | With SPIFFS partition (advanced) | 3 MB | 9.4 MB, LittleFS or SPIFFS |
| ESP32-S3-DevKitC-1, 16 MB | 16M Flash | 3 MB | 9.9 MB, FFat |
| ESP32-C6-DevKitC-1, 8 MB | 8M with spiffs | 3.2 MB | 1.5 MB, LittleFS or SPIFFS |

The names are the same as in the Arduino IDE: **Tools > Partition Scheme**. For the ESP32 DevKit V1, choose the board **ESP32 Dev Module** there to see this menu. For the two schemes that begin with **16M** and **8M**, choose the same number under **Flash Size** first. Here, this happens by itself. A file `partitions.csv` in your sketch is not used here.

With **No OTA**, **Huge APP** and **Maximum APP**, a board cannot get a new firmware over Wi-Fi.

## The Arduino Uno and the Arduino Nano

These boards have no switch between two ways. The official Arduino package makes the program, and an emulated ATmega328P runs it, one instruction after the other. So `int` has 16 bits, the memory has 2 KB, and the interrupts take their time, as on the board. A program for your computer would be wrong in all of this.

Press **Start**. If something is missing, a window says what it is and how big it is. Nothing is loaded before you press **Download**. In the terminal:

```bash
node simulator.mjs --install real "Arduino Uno R3"
```

The Nano needs nothing more after that, and the other way round.

| What | For | Size | License |
|---|---|---|---|
| [Arduino AVR Boards](https://github.com/arduino/ArduinoCore-avr) 1.8.7 | The official package of Arduino for these boards | 7 MB | LGPL-2.1 |
| [avr-gcc](https://github.com/arduino/toolchain-avr) 7.3.0 | Its compiler | 37 to 53 MB | GPL-3.0 |
| [arduino-cli](https://github.com/arduino/arduino-cli) 1.6.1 | It makes the program. The Arduino IDE has the same one inside | 20 to 23 MB | GPL-3.0 |

Together these are 64 to 81 MB, and about 300 MB on the disk. **With the Arduino IDE 2 and its package Arduino AVR Boards, nothing is missing,** and you can start at once. The emulated chip is a part of the simulator: it is the library [avr8js](https://github.com/wokwi/avr8js) (MIT) with our parts around it.

- **A Mac with an Apple chip needs Rosetta.** Arduino has this compiler for Macs only as a program for Intel chips. Rosetta is a free part of macOS that runs such programs. If it is missing, the page tells you the command. Apple says that [macOS 27 is the last version with the full Rosetta](https://developer.apple.com/news/?id=w5ngl9k2). After that, Arduino or we need another compiler for these boards.
- **The start is fast:** a small sketch needs 1 to 3 seconds on a Mac with an M1 Pro chip.
- **The compiled program:** the button **…** gives you the file `.hex`, for a real board.
- **Is your computer too slow or too busy?** Then the board runs slower, but every time inside of the sketch stays right. A hint tells you.

### What works

Pins and `INPUT_PULLUP`, the PWM of all three timers, analog inputs, the inner 1.1 V for `analogReference(INTERNAL)`, `Serial`, I2C and SPI as the master, both interrupt pins and the pin change interrupts, timers, `tone()`, `pulseIn()`, the EEPROM, the watchdog, sleep until an interrupt, light strips, and sensors with exact times (DHT, HC-SR04, DS18B20).

The EEPROM keeps its values when you stop the board or change the sketch. To delete it, click the board, then **Tools** and **Erase EEPROM**.

### What is not there

- I2C and SPI as a slave, so two Arduinos cannot talk to each other this way
- The analog comparator, a program that writes into its own flash memory, and timer 2 with a clock crystal of its own
- Another speed than 16 MHz: `clock_prescale_set()` changes nothing. A hint tells you
- The start program (bootloader). [The upload from the Arduino IDE](UPLOAD.md) works without it, but `avrdude` does not
- Another voltage at the pin AREF: `analogReference(EXTERNAL)` counts as 5 V. A hint tells you
- SoftwareSerial was not tested with a part. The GPS and the soil probe are the parts that would need it
- `MCUSR` is always 0, so a sketch cannot ask why the board started
- The voltage at VIN is always 5 V here. A real board needs 7 to 12 V there

## The Raspberry Pi Pico boards

The Pico, Pico W, Pico 2 and Pico 2 W have no switch between two ways, like the Uno. The package [arduino-pico](https://github.com/earlephilhower/arduino-pico) by Earle F. Philhower makes the program, and an emulated RP2040 or RP2350 runs it. The page shows **Real program**.

**Wi-Fi of the two W boards works,** see [BOARDS.md](BOARDS.md#wi-fi-of-the-pico-w-and-the-pico-2-w). Their Bluetooth does not work yet. **MicroPython does not work** either.

Press **Start**. If something is missing, a window says what it is and how big it is. Nothing is loaded before you press **Download**. In the terminal:

```bash
node simulator.mjs --install real "Raspberry Pi Pico"
```

The other three Pico boards need nothing more after that.

| What | For | Size | License |
|---|---|---|---|
| [arduino-pico](https://github.com/earlephilhower/arduino-pico) 6.5.0 | The package for these boards | 134 MB | LGPL-2.1 |
| Its compiler, [pico-quick-toolchain](https://github.com/earlephilhower/pico-quick-toolchain) | GCC for the chips | 104 to 130 MB | GPL-3.0 |
| Python, in the same package | The package uses it while it builds | Up to 90 MB. Almost nothing on Linux | PSF-2.0 |
| picotool, pioasm and mklittlefs | Small tools of the package | 1 to 4 MB | BSD-3-Clause, BSD-3-Clause, MIT |
| [arduino-cli](https://github.com/arduino/arduino-cli) 1.6.1 | It makes the program. The Arduino IDE has the same one inside | 19 to 23 MB | GPL-3.0 |

| Your computer, without the Arduino IDE | Download |
|---|---|
| Mac with an Apple chip | 350 MB |
| Mac with an Intel chip | 302 MB |
| Windows | 295 MB |
| Linux | 272 to 275 MB |

On a Mac it takes about 1.2 GB on the disk, and about 1.5 GB must be free while it loads. We did not measure this on the other systems. **With the Arduino IDE 2 and version 6 of this package, nothing is missing,** and you can start at once.

The emulated chips are files of the simulator: they are made from [rp2350js](https://github.com/c1570/rp2350js) (MIT). See [THIRD-PARTY.md](../THIRD-PARTY.md).

- **On Linux, the build uses the `python3` of your system.** Most systems have it, and the Docker image has it, too.
- **The compiled program:** the button **…** gives you the file `.uf2`, for a real board.
- **Is your computer too slow or too busy?** Then the board runs slower, but every time inside of the sketch stays right. A hint tells you.
- **Does your sketch stop inside of `noInterrupts()` or `taskENTER_CRITICAL()`?** With this package, `delay()` and `delayMicroseconds()` sleep until an interrupt comes. With the interrupts off, none comes, so the sketch hangs. By the rules of the chip, a real board does the same. Use `busy_wait_us()` there.

### Speed

On a Mac with an Apple M-series chip, a usual sketch that waits with `delay()` could run many times faster than needed, so it runs in real time. A sketch that never waits is harder. It reached 2.3 to 2.7 times the speed of the real chip on the Pico, and 1.1 to 1.2 times on the Pico 2. So on a slower computer, a sketch for the Pico 2 can run slower than on the board.

### What works

Pins with pull-up and pull-down, interrupts, PWM, `Servo`, `tone()`, analog inputs, the temperature sensor of the chip, `Serial`, `Serial1`, `Serial2`, sending with `SoftwareSerial`, `Wire` and `Wire1`, SPI, light strips (NeoPixel and FastLED), displays (SSD1306, ILI9341, LCD with I2C), a memory card, DHT22, HC-SR04, DS18B20, the second core, FreeRTOS, `EEPROM`, `LittleFS`, the watchdog, restarts, the button BOOTSEL, programs for the PIO, the Wi-Fi of the two W boards, and a hint with the name of the function after a crash. The caller that the hint names can be wrong.

### What is not there

- **Bluetooth** of the Pico W and the Pico 2 W
- **A USB keyboard, mouse or drive.** The sketch runs and `Serial` works, but nobody gets the keys
- The RISC-V cores of the Pico 2
- The tab **Files** does not show the files in the flash of a Pico, and the folder `data` of a project is not put there. A memory card works
- An upload with `picotool` or by copying a `.uf2` file. [The upload from the Arduino IDE](UPLOAD.md) works
- Not tried: I2S, I2C or SPI as a slave, receiving with `SoftwareSerial`, sleep modes, overclocking and extra memory (PSRAM)

## The Arduino Uno R4 and the Arduino Nano R4

The Uno R4 WiFi, the Uno R4 Minima and the Nano R4 have no switch between two ways. The official package of Arduino makes the program, and an emulated RA4M1 (Arm Cortex-M4) runs it. The page shows **Real program**.

**Wi-Fi of the Uno R4 WiFi works, its Bluetooth does not work yet.** We play the second chip of this board, see [BOARDS.md](BOARDS.md#wi-fi-of-the-uno-r4-wifi).

Press **Start**. If something is missing, a window says what it is and how big it is. Nothing is loaded before you press **Download**. In the terminal:

```bash
node simulator.mjs --install real "Arduino Uno R4 WiFi"
```

The other two boards need nothing more after that.

| What | For | Size | License |
|---|---|---|---|
| [Arduino UNO R4 Boards](https://github.com/arduino/ArduinoCore-renesas) 1.6.0 | The official package of Arduino for these boards | 14 MB | LGPL-2.1 and MIT |
| arm-none-eabi-gcc 7-2017q4 | Its compiler | 100 to 132 MB | GPL-3.0 |
| [arduino-cli](https://github.com/arduino/arduino-cli) 1.6.1 | It makes the program. The Arduino IDE has the same one inside | 19 to 23 MB | GPL-3.0 |

The package and the compiler together are 119 MB on a Mac, 146 MB on Windows and 114 MB on Linux. Without the Arduino IDE, arduino-cli comes on top. On a Mac it takes about 720 MB on the disk. The simulator keeps this package in a folder of its own, so the package of the Uno R3 stays. **With the Arduino IDE 2 and version 1.6 or newer (1.x) of this package, nothing is missing.**

The emulated chip was written for this project (`server/real/ra4m1`, 148 KB). It is a part of the simulator, so there is nothing to download for it.

- **A Mac with an Apple chip needs Rosetta,** as for [the Uno R3](#the-arduino-uno-and-the-arduino-nano).
- **The compiled program:** the button **…** gives you the file `.bin`, for a real board.

### How fast it is

On a busy Mac with an Apple M-series chip, a usual sketch could run about 4.5 times as fast as on the real chip, so it runs in real time. Heavy calculations reached 2.9 times.

### What the R4 boards can do

Pins, PWM, `tone()`, `Servo`, analog inputs and the analog output at A0, interrupts, `Serial`, `Serial1`, `SoftwareSerial`, `Wire` (OLED display), SPI (memory card, TFT display), NeoPixel strips, DHT22, HC-SR04, DS18B20, `EEPROM` (it keeps its values over restarts), the watchdog, the calendar, FreeRTOS, the matrix of lights, restarts, and a text after a crash. On the Uno R4 WiFi also Wi-Fi: web pages in both directions, encrypted connections, UDP and a network of its own.

### What the R4 boards cannot do

- **Bluetooth** of the Uno R4 WiFi, and [some functions of its Wi-Fi chip](BOARDS.md#wi-fi-of-the-uno-r4-wifi)
- CAN, a USB keyboard or mouse, the OPAMP, I2S and sleep modes
- Another voltage at the pin AREF
- An upload with `bossac` or `dfu-util`. [The upload from the Arduino IDE](UPLOAD.md) works
- Not tried: the libraries FastLED and AnalogWave
- Not tried: a part at `Wire1` or at the Qwiic socket, which work with 3.3 V
- `SoftwareSerial` works in the chip. But the parts with a serial port, the GPS and the soil probe, only listen to `Serial1` at the pins 0 and 1
- Two things that nobody could check without a real board: a watchdog with a time of 3 to 21 ms or 88 to 174 ms never restarts the simulated board. And the calendar and `Servo` follow the source code of the Arduino package

## What was tested

**ESP32 DevKit V1:** All its 85 examples pass their automatic tests as real firmware, on a Mac with an Apple chip. They also pass when the chip runs as on a computer that is four times slower. On Linux (ARM, in a container) 50 of them pass. The one with files and the 34 newest (60 to 66, 68, 69, 71 to 76, 82, 83, 85 to 99, 101 and 102) were not tested there. [GitHub's computers](https://github.com/afzalbuilds/tuts-simulator/actions/workflows/real.yml) with Windows, with Ubuntu (Intel) and with both kinds of Mac run all 102 examples and all our test sketches, also those for the other boards, and repeat that after every change. All of them passed there on 2 January 2027. So these things work:

Pins, PWM and fading, analog inputs, voltage outputs, touch · timers, interrupts, the pulse counter · three serial ports, I2C, SPI, 1-Wire, light strips · sound with I2S, out and in · all 86 parts of this simulator · Wi-Fi with search, wrong password and lost router · encrypted connections, web server, WebSockets, an own network, a page that opens by itself on the phone (captive portal), names such as `esp32.local` · ESP-NOW · Bluetooth Serial and Bluetooth LE, with the phone in the page · files, settings, memory card · tasks on both cores · deep sleep, light sleep, watchdogs, crash reports · a new firmware over Wi-Fi, from a web page of the board, from a server, or from the window **Send the sketch over Wi-Fi…**.

Arduino Cloud was tested by hand, with the real one: the login, and [new sketches over the air](UPLOAD.md#with-arduino-cloud).

A board in real hardware mode can talk with a board in the usual way, for example with ESP-NOW, Bluetooth or a name such as `esp32.local`.

**XIAO ESP32C3, XIAO ESP32S3, XIAO ESP32S3 Sense and XIAO ESP32C6:** Their own ten examples pass on the same Mac, and also our test sketches for pins, buses, sound, Wi-Fi, Bluetooth LE, ESP-NOW between two of these boards, Arduino Cloud up to the login, deep sleep, light sleep and crashes. Then we took the first 51 examples of the ESP32 DevKit V1, chose a XIAO, and wrote the pins into the sketch that the page names. Without another change, 45 of them pass on the XIAO ESP32S3, 41 on the XIAO ESP32C3 and 39 on the XIAO ESP32C6. Two of these wait for the message that a DHT22 does not answer. On the C3 and the C6, they pass only now and then, because [text can get stuck there](BOARDS.md#on-the-xiao-boards-and-the-supermini). With one more `delay(2);` they passed every time. We looked at each of the others. They use something that the chip does not have, for example Bluetooth Serial, voltage outputs or a second core, or a library that does not know the chip, or their test waits for an exact number of the ESP32.

**Arduino Nano ESP32:** On the same Mac, its own example passes, and also our test sketches for its pins, both kinds of pin numbers, its lights, its files, its extra memory, deep sleep and light sleep. Of the first 51 examples, 43 pass when you choose the **Pin Numbering** *By GPIO number (legacy)* and write the pins that the page names. Arduino Cloud was tested up to the login. The others use something that this board does not have, or another **Partition Scheme**, or their test waits for an exact number of the ESP32.

**Cheap Yellow Display:** On the same Mac, its own two examples pass, and our test sketches for everything on this board: the display with the libraries Adafruit ILI9341 and TFT_eSPI, the touch panel, the memory card, the three lights, the light sensor, the sound for the speaker, and two things that share one SPI bus.

**Arduino Uno R3 and Arduino Nano:** On the same Mac, their own eight examples pass. So do 11 tests of the chip alone, for its pins, timers, analog inputs, buses, EEPROM, watchdog and the exact times. Then we took the 102 older examples, chose the Uno, wrote the pins into the sketch that the page names, and replaced `printf()`:

| Result | Examples |
|---|---|
| Pass | 29 |
| Run or compile, but their test expects something else. Mostly an ESP32 number: limits from 0 to 4095, a knob at 3.3 V, the light at another pin, or a pin such as GPIO 26. One light needs a pin with PWM. One distance is 1 cm shorter, because the timer of a real Uno also disturbs `pulseIn()`. One calculation is too big for 16 bits | 19 |
| Too big for this chip. Two of them fill the 2 KB of memory, and one does not fit into the flash memory with our replacement for `printf()` | 3 |
| Not tried: they need Wi-Fi, Bluetooth, a second serial port or something else of the ESP32 | 51 |

Nobody has compared them with a real board.

**Raspberry Pi Pico boards:** On a Mac with an Apple chip, their own ten examples pass. So do 22 tests of the emulated chips with real sketches, eleven on the RP2040 and eleven on the RP2350, and 24 tests of the Wi-Fi, twelve for the Pico W and twelve for the Pico 2 W. Nobody has compared these boards with real ones.

**Arduino Uno R4 and Nano R4:** On a Mac with an Apple chip, their own ten examples pass. So do 34 tests of the emulated chip with real sketches, and 12 tests of the Wi-Fi of the Uno R4 WiFi. Nobody has compared these boards with real ones.

**On other computers:** the 28 examples of these nine boards also pass on [GitHub's computers](https://github.com/afzalbuilds/tuts-simulator/actions) with Windows, Ubuntu and both kinds of Mac, and there in the Docker image for Intel and AMD and in the one for ARM. The tests of the emulated chips of the Pico and R4 boards pass there on Ubuntu, too. That was on 2 January 2027, and it repeats after every change.

**The other boards** have the same chips. On the same Mac, their own four examples pass, and our test sketches for all of their pins, the lights with every color, deep sleep and the bigger flash memory.

### Compared with a real board

This was done only with the ESP32 DevKit V1. Nobody has compared the other boards with real ones yet. On 28 December 2026, the same firmware ran on a real ESP32 DevKit V1 (chip ESP32-D0WD-V3) and on the emulated chip. 25 small programs asked both more than 800 questions: pins, PWM, timers, interrupts, the pulse counter, tasks, analog inputs, three serial ports, I2C, SPI, settings, files, Wi-Fi, Bluetooth, sleep, restarts and 14 kinds of crashes. Where the answers were different, we changed the emulated chip, and in many places the usual way, too. After that, 50 examples of the simulator also ran on both, with nothing connected, and their texts in the Serial Monitor were compared. Only the example for Arduino Cloud was left out.

These differences are left, and we know them:

- The speed of the code, see [below](#it-is-still-not-a-real-board).
- A pin with nothing connected keeps its last voltage for some milliseconds on a real board. Here it is LOW at once.
- The first `touchRead()` of a pin takes 20 to 130 ms on the board. Here it is fast. What a finger does was not measured.
- The analog value jumps a little on the board. Here it is steady.
- When a task uses too much stack, the board notices it at another place than the emulated chip. Both restart.
- A search for Wi-Fi networks and the start of Bluetooth take less time here.
- The Wi-Fi was compared with one real router: a wrong password, a wrong name, joining, leaving, joining again, web pages, encrypted connections. The numbers of `WiFi.status()`, the events and their reasons are the same. The times are not exactly the same, because they depend on the router, its channel and the internet.
- After `WiFi.disconnect(true)`, `WiFi.status()` is 254, on the board and here. But in real hardware mode it stays 6 when your function for Wi-Fi events needs more than about 7 ms, for example because it prints a lot. That comes from the real firmware. We did not measure it on the board.
- What happens when the router itself is switched off was not measured with a real router. In real hardware mode it is the real firmware that notices it.
- The time from the internet could not be compared: the network of our test blocks time servers.
- With nothing connected to its RX pin, the board gets one empty byte when `Serial2` starts. Here nothing comes.

Two surprises are the same on both, so they are no mistakes of the simulator. With version 3.3.7 of the ESP32 core, `ledcFade()` never comes back. And on our board, a pin with nothing connected reads LOW, not a random value.

You can repeat it with your board, see [test/board](../test/board/README.md). **This replaces the program on the board.**

**Not tested yet:**

- Parts on a real board, side by side. Nothing was connected to the board in our comparison
- A Windows or Linux computer at home, with a virus scanner, and a Mac with an Intel chip at home. Only GitHub's computers have run it there
- The newer chips on Linux with an ARM processor, and on a slow computer. On Windows, Linux and a Mac with an Intel chip, only GitHub's computers have run them
- Other versions of the ESP32 package than 3.3.7. The page tells you when your Arduino IDE has another one. Only small sketches from Arduino Cloud were tried, which were compiled there with version 2.0.17. They work

## What does not work

- **Other boards and chips** than the ones in [BOARDS.md](BOARDS.md)
- The list for the Arduino Uno and the Nano is [above](#what-is-not-there), the one for the Pico boards is [here](#what-is-not-there-1), and the one for the Uno R4 and Nano R4 is [here](#what-the-r4-boards-cannot-do)
- Some kinds of sound: sound at the two analog outputs of the ESP32, another chip that gives the clock (`I2S_ROLE_SLAVE`), and PDM data that the sketch makes or reads itself. The page tells you so
- Camera, Ethernet: not tested
- CAN works with the original driver, but only about 120 frames in a second go out, because each frame waits for the simulator. The second controller of the ESP32-C6, and CAN while the chip is in light sleep, were not tested
- On the newer chips: the radio of the C6 for Zigbee and Thread, the extra memory of the S3 (PSRAM), except on the Arduino Nano ESP32
- USB, except the Serial Monitor and [a keyboard, a mouse, media keys and a game controller](BOARDS.md#a-usb-keyboard-or-mouse) with the ESP32-S3
- The camera of the XIAO ESP32S3 Sense
- Two libraries on some of the newer chips, [as on the real board](BOARDS.md#libraries-on-the-newer-chips)
- `ArduinoOTA` with the Arduino IDE: the Arduino IDE does not find the simulated board in the Wi-Fi. Use **…**, **Send the sketch over Wi-Fi**, or [the port of the board](UPLOAD.md)
- Bluetooth and the line numbers of a crash, after the board got a firmware over Wi-Fi or through its port that the simulator did not build. The simulator does not know where the functions of that firmware are. The page tells you so. Press **Start** to bring your own sketch back
- On Windows, the tab **Files** cannot show a file with a name that Windows does not allow, for example `12:30.txt`. The sketch itself can use it
- SPIFFS allows only 31 letters for a name, together with its folders. The tab **Files** cannot bring a file with a longer name onto the board, and tells you so. LittleFS has room for longer names
- A file in the folder of the memory card that your computer does not let the simulator read: the sketch does not see it. When the sketch writes a file with the same name, it gets the ending `.card` on your computer
- The tab **Files** does not show the files of FFat in this mode. The sketch itself can use them, with the Partition Scheme for it
- The settings that you saved with `Preferences` in the usual way are not there in real hardware mode, and the other way round. The files in LittleFS and SPIFFS are the same in both
- Encrypted ESP-NOW messages
- UDP messages to a group or to everybody do not go into your real home network, only to the boards in the other windows. In this mode, the simulator does not know which group a board has joined with `beginMulticast()`. So a board gets every message for its port
- The hint that a board got another name, for example `lamp-2.local`. The page shows the name that the board has now
- Bluetooth: the phone in the page pairs without a code. A sketch that insists on a code refuses it. Bluetooth Serial works only with the phone, not from board to board
- On Linux with an ARM processor, the tab **Files** cannot show SPIFFS, because Espressif's helper program does not run there. The sketch itself can use its files

## It is still not a real board

- **Speed.** The chip has 240 MHz, or 160 MHz in the C3 and the C6. Your computer has to imitate every step of it. A sketch that waits with `delay()` runs in real time. A `loop()` without any `delay()`, or a long calculation, is slower than on the board. On a Mac with an M1 Pro chip, the ESP32 and the ESP32-S3 get about a quarter of their speed, the C3 and the C6 about half. The clock of the chip stays right, but it does less in that time. There are three exceptions. While a sketch reads a sensor with exact times (DHT22, DS18B20, HC-SR04), or switches the interrupts off, the chip does not slow down: its clock can be late for a moment, but the values are right. On a very slow computer the clock is late as long as the chip has much to do, for example while it connects to the Wi-Fi. And the chip waits for the answer of every part, so a sketch that asks a part again and again without a pause makes the clock late, too. We measured this with a LoRa radio on a busy Mac: with `LoRa.parsePacket()` in a `loop()` without a pause, the clock ran at 47 to 79 % of the real speed, and at about 90 % with `delay(5);` in the `loop()`.
- **A LoRa message takes longer than the sketch says.** The library asks the radio again and again until the message is out, and the chip waits for every answer. On a busy Mac we measured 0.1 to 2 seconds with SF7, where the sketch says 36 ms, and 0.6 to 1.3 seconds with SF9, where it says 124 ms. A sketch does not look at its buttons in this time, so hold a button a little longer, and wait a little before you press it again. On a real board, this time is short, but it is there, too.
- **Exact timing.** Pulses for the parts are exact. But the emulated chip does not count every single step like the real one, so do not measure how fast your code is.
- **A rare crash can come more often.** On the ESP32-S3, the official package has little room in the stack of its task `ipc1`. When `attachInterrupt()` sets up an interrupt, and another interrupt comes at the same moment, the board crashes and starts again. A real board runs the same program. On a slow computer the emulated chip needs more of its time for this step, so it meets this moment more often: one of our own tests met it in two of six runs on GitHub's computers. The page explains this crash.
- **The radio** has one router, no distance and no disturbance.
- **Electricity** is the same calculation as in the usual way: nothing breaks and nothing gets hot.

So please still try your project on a real board. But there are fewer surprises there, because it is the same firmware.

## How it works

```
sketch
  │  arduino-cli with the official ESP32 package (server/real/firmware.mjs)
  ▼
firmware: bootloader, table of the flash memory, your sketch
  │
  ▼
emulated ESP32, a WebAssembly program inside of Node.js (server/real/core.mjs)
  │  pins, Serial, I2C, SPI, voltages, radio (the same messages as in the usual way)
  ▼
the same circuit, the same parts, the same page
```

The chip starts like a real one: first the program in its ROM, then the bootloader, then your sketch. A second thread (`server/real/chip.mjs`) keeps the connection to the simulator, to the internet and to your files.

| File in `server/real` | What it does |
|---|---|
| `install.mjs`, `downloads.json` | What is there, what is missing, the download |
| `firmware.mjs`, `functions.mjs`, `parttable.mjs`, `elf.mjs` | Makes the firmware, or takes the old one when nothing changed. The last three replace small helper programs |
| `chip.mjs`, `core.mjs` | Run the chip and connect its pins |
| `pico.mjs`, folder `pico` | The same for the chips of the Raspberry Pi Pico boards |
| `ra4m1.mjs`, folder `ra4m1` | The same for the chip of the Arduino Uno R4 and Nano R4. `ra4m1/modem.mjs` plays the second chip of the Uno R4 WiFi, and `ra4m1/update.mjs` makes and reads its `.ota` files |
| `sensors.mjs`, `card.mjs`, `fat.mjs`, `flashfs.mjs`, `nvs.mjs` | Sensors with exact timing, the memory card, files and settings |
| `radio.mjs`, `sockets.mjs` | Wi-Fi, internet, web pages of the board, ESP-NOW |
| `bluetooth.mjs`, `btwords.mjs`, `gatt.mjs`, `pairing.mjs`, `serialbt.mjs` | The phone, as the radio of the chip sees it |
| `crash.mjs` | Explains a crash and finds the line |
| `port.mjs`, `platform.mjs` | The port of the board, and the small board package for the Arduino IDE. Its programs are in `server/ide`. See [UPLOAD.md](UPLOAD.md) |

## For developers

```bash
node test/run.mjs --real
```

This runs all examples and test sketches in real hardware mode, and the tests that need the chip: Start, Stop and EN at bad moments, uploads through the port, faults, AI agents. You can also name some examples or test sketches: `node test/run.mjs --real 01-blink crash`. A step in `test.json` can have other values for this mode: `"real": { "wait": "…" }`, or `"real": false` to leave it out. With `--slower=4`, the chip runs as on a computer that is four times slower. With `--part=1/3`, only every third test runs, so three computers can share the work.

| Variable | For |
|---|---|
| `SIMULATOR_ENGINE` | Another place for the folder `engine`, for example one that several copies of the simulator share |
| `SIMULATOR_DOWNLOADS` | The address of a server with the same files, for example in a school |
| `ARDUINO_CLI`, `ARDUINO_DIRECTORIES_DATA` | Another place for `arduino-cli` and for the folder of the Arduino IDE |
| `SIMULATOR_COMPILERS` | How many compilers work at the same time, a whole number from 1 to 100. It also counts for the usual way. Without it, the simulator [chooses the number itself](INSTALL.md#on-a-small-computer) |
| `SIMULATOR_PORTS` | Other numbers for the ports of the boards, for example `8200-8209`. Usually they are 8090 to 8099 |
| `SIM_CHIP_LOG` | Writes messages of the emulated chip to the terminal |
