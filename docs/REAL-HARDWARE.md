# Real hardware mode

The simulator can run a sketch in two ways:

- **The usual way:** your sketch becomes a program for your computer. It starts in a second. This is the best way to learn and to try things.
- **Real hardware mode:** your sketch becomes the **same firmware that the Arduino IDE sends to a real board**. It runs on an emulated ESP32 chip, inside of your computer. The start needs some seconds, and a big download is necessary once.

The circuit, the parts, the Serial Monitor, the router, the phone and the files are the same in both.

![The example Blink in real hardware mode: the Serial Monitor shows the start text of the chip](real-hardware.png)

## When is it useful?

- Before you put your project on a real board. The memory is as small as on the board, and the compiler is the one of the board.
- When a library does not work in the usual way, because it needs the real ESP32 code.
- To learn what a crash, a watchdog or a full memory looks like on a real board.
- To upload a sketch from the Arduino IDE, as to a real board: [the port of the board](UPLOAD.md). Or from Arduino Cloud, [over the air](UPLOAD.md#with-arduino-cloud).
- As the last check of a [test](TESTING.md#with-the-real-firmware), or of a project that an [AI agent](MCP.md#what-the-agent-can-do) wrote.

## Switch it on

1. Press the switch **Real hardware** at the top of the page.
2. The first time, a window says what is missing. Press **Download**. It needs 475 to 555 MB from the internet. On the disk, 1.9 GB must be free while it installs, and 1.3 GB stay. You can go on working while it loads.
3. Press **Start**. The compiler works longer than in the usual way. These are the times on a Mac with an M1 Pro chip:

| | A small sketch | A big one, with Wi-Fi, Bluetooth or Arduino Cloud |
|---|---|---|
| The first start of a project | 9 seconds | 11 to 40 seconds |
| After a change | 4 seconds | 6 to 11 seconds |
| Without a change | At once | At once |

Then the chip starts, which needs half a second, as on a real board.

Do you have the Arduino IDE 2 with the package **esp32 by Espressif Systems**, version 3? Then the simulator uses it, and only 6 MB are missing. It changes nothing in the folder of the Arduino IDE.

You can also do the download in the terminal:

```bash
node simulator.mjs --install real
```

With Docker it works too, but without [the port of the board](UPLOAD.md). The download goes into your storage `tuts-esp32-simulator`, so it stays there when you update.

### What it downloads

| What | For | Size | License |
|---|---|---|---|
| [ESP32 package](https://github.com/espressif/arduino-esp32) 3.3.7 | The official package for the Arduino IDE, with the compiler. Only the parts for this chip | 450 to 530 MB | LGPL-2.1, its tools GPL and others |
| [arduino-cli](https://github.com/arduino/arduino-cli) 1.6.1 | It makes the firmware. The Arduino IDE has the same program inside | 20 MB | GPL-3.0 |
| [ROM of the ESP32](https://github.com/espressif/esp-rom-elfs) | The program that is built into every chip | 5 MB | Apache-2.0 |
| Emulated ESP32 | A program that works like the chip. It is [`esp32sim`](https://github.com/mikroverk/esp32sim) with some additions of ours | 1 MB | MIT |

Every file is checked: a file that is not exactly the one that its makers published is deleted. Everything is in the folder `engine` of the simulator. Delete this folder to get rid of it. On Windows, it can also be `tuts-esp32-simulator` in the folder `AppData\Local`, when the simulator is in a folder with a long name.

## What is different from the usual way

| Topic | The usual way | Real hardware mode |
|---|---|---|
| The program | A program for your computer | The firmware for the board |
| The compiler and its messages | The one of your computer | The one of the ESP32, as in the Arduino IDE |
| Libraries that write directly into the chip | Need our stand-ins, or do not work | Work without changes, as long as the emulated chip has that part |
| Memory | As much as your computer has | Like the board. A block of 200,000 bytes is refused |
| Size of the sketch | No limit | 1.25 MB with the usual setting. See [Too big?](#too-big) |
| `long`, pointers | 64 bits on a Mac and on Linux | 32 bits |
| Tasks | All at the same time | Two cores, and the task with the higher priority goes first |
| A crash | A short hint | The real text (`Guru Meditation Error`, `Backtrace`), and below it our explanation with the line of your sketch |
| Watchdog, restart, deep sleep | Imitated | The real code of Espressif |
| The router goes away | The sketch hears it at once | The firmware notices it after about 8 seconds, as on a board |
| The voltage falls for a moment ([a fault](TESTING.md#break-things-on-purpose)) | The board restarts, with a short text of ours | The real text `Brownout detector was triggered`, then the restart |
| A new firmware over Wi-Fi (OTA) | Not possible | Works: the board writes it into its flash memory and starts it |
| Upload from the Arduino IDE | Not possible | Works, with [the port of the board](UPLOAD.md) |
| Upload from Arduino Cloud | Not possible | Works [over the air](UPLOAD.md#with-arduino-cloud) |
| Analog inputs | The curve of the real converter, calculated | The real functions of Espressif, with the same curve |
| Several `.ino` files | Each one is compiled for itself | Put together, as in the Arduino IDE: first `sketch.ino`, or the one with `setup()`, then the others |
| A file that you add or delete in the tab **Files** | The sketch sees it at once | The sketch sees it after the next start of the board. Press **EN** |
| The same project in two windows | Both boards share their files | Every board has a flash memory and files of its own |
| The first lines in the Serial Monitor | Your text | The start text of the chip, for example `rst:0x1 (POWERON_RESET)`, then your text |
| Arduino Cloud and other encrypted servers | Work | Work. The encryption is inside of the firmware |

## Too big?

When the compiler is ready, the Serial Monitor says how much of the flash memory and of the memory the sketch uses, as in the Arduino IDE.

The flash memory of the board has 4 MB. A **Partition Scheme** says which part of it is for the sketch and which part is for files. With the usual one, a sketch can have 1.25 MB. That is too small for some projects, for example for Wi-Fi with encryption and Bluetooth together.

Click the board in the circuit and choose another one. It is saved with your project:

| Partition Scheme | Sketch | Files |
|---|---|---|
| Default 4MB with spiffs | 1.25 MB | 1.4 MB, LittleFS or SPIFFS |
| Default 4MB with ffat | 1.25 MB | 1.4 MB, FFat |
| Minimal SPIFFS | 1.9 MB | 128 KB |
| No OTA | 2 MB | 1.9 MB |
| Huge APP | 3 MB | 896 KB |

The names are the same as in the Arduino IDE: **Tools > Partition Scheme**. There, choose the board **ESP32 Dev Module** to see this menu. A file `partitions.csv` in your sketch is not used here.

With **No OTA** and **Huge APP**, a board cannot get a new firmware over Wi-Fi.

## What was tested

All 52 examples pass their automatic tests as real firmware, on a Mac with an Apple chip. They also pass when the chip runs as on a computer that is four times slower. On Linux (ARM, in a container) 50 of them pass. The one with files and the newest one, the soil probe with RS485, were not tested there. [GitHub's computers](https://github.com/afzalbuilds/tuts-esp32-simulator/actions/workflows/real.yml) with Windows, with Ubuntu (Intel) and a Mac with an Intel chip run all of them, too, and repeat that after every change. So these things work:

Pins, PWM and fading, analog inputs, voltage outputs, touch · timers, interrupts, the pulse counter · three serial ports, I2C, SPI, 1-Wire, light strips · all 55 parts of this simulator · Wi-Fi with search, wrong password and lost router · encrypted connections, web server, WebSockets, an own network · ESP-NOW · Bluetooth Serial and Bluetooth LE, with the phone in the page · files, settings, memory card · tasks on both cores · deep sleep, light sleep, watchdogs, crash reports · a new firmware over a web page of the board (`Update`).

Arduino Cloud was tested by hand, with the real one: the login, and [new sketches over the air](UPLOAD.md#with-arduino-cloud).

A board in real hardware mode can talk with a board in the usual way, for example with ESP-NOW or Bluetooth.

### Compared with a real board

On 28 December 2026, the same firmware ran on a real ESP32 DevKit V1 (chip ESP32-D0WD-V3) and on the emulated chip. 25 small programs asked both more than 800 questions: pins, PWM, timers, interrupts, the pulse counter, tasks, analog inputs, three serial ports, I2C, SPI, settings, files, Wi-Fi, Bluetooth, sleep, restarts and 14 kinds of crashes. Where the answers were different, we changed the emulated chip, and in many places the usual way, too. After that, 50 examples of the simulator also ran on both, with nothing connected, and their texts in the Serial Monitor were compared. Only the example for Arduino Cloud was left out.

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
- Other versions of the ESP32 package than 3.3.7. The page tells you when your Arduino IDE has another one. Only small sketches from Arduino Cloud were tried, which were compiled there with version 2.0.17. They work

## What does not work

- **Other chips**, for example ESP32-S3 or ESP32-C3. The board is the ESP32 DevKit V1
- **Sound with I2S.** A sketch that sends sound stops there
- Camera, Ethernet, CAN bus: not tested
- `ArduinoOTA`, with which the Arduino IDE sends a sketch over Wi-Fi: the Arduino IDE does not find the simulated board in the Wi-Fi. Use [the port of the board](UPLOAD.md) for that
- Bluetooth and the line numbers of a crash, after the board got a firmware over Wi-Fi or through its port that the simulator did not build. The simulator does not know where the functions of that firmware are. The page tells you so. Press **Start** to bring your own sketch back
- On Windows, the tab **Files** cannot show a file with a name that Windows does not allow, for example `12:30.txt`. The sketch itself can use it
- SPIFFS allows only 31 letters for a name, together with its folders. The tab **Files** cannot bring a file with a longer name onto the board, and tells you so. LittleFS has room for longer names
- A file in the folder of the memory card that your computer does not let the simulator read: the sketch does not see it. When the sketch writes a file with the same name, it gets the ending `.card` on your computer
- The tab **Files** does not show the files of FFat in this mode. The sketch itself can use them, with the Partition Scheme for it
- The settings that you saved with `Preferences` in the usual way are not there in real hardware mode, and the other way round. The files in LittleFS and SPIFFS are the same in both
- Encrypted ESP-NOW messages
- Bluetooth: the phone in the page pairs without a code. A sketch that insists on a code refuses it. Bluetooth Serial works only with the phone, not from board to board
- On Linux with an ARM processor, the tab **Files** cannot show SPIFFS, because Espressif's helper program does not run there. The sketch itself can use its files

## It is still not a real board

- **Speed.** The chip has 240 MHz. Your computer has to imitate every step of it. A sketch that waits with `delay()` runs in real time. A `loop()` without any `delay()`, or a long calculation, is slower than on the board. On a Mac with an M1 Pro chip, it gets about a quarter of the speed. The clock of the chip stays right, but it does less in that time. There are two exceptions. While a sketch reads a sensor with exact times (DHT22, DS18B20, HC-SR04), or switches the interrupts off, the chip does not slow down: its clock can be late for a moment, but the values are right. And on a very slow computer the clock is late as long as the chip has much to do, for example while it connects to the Wi-Fi.
- **Exact timing.** Pulses for the parts are exact. But the emulated chip does not count every single step like the real one, so do not measure how fast your code is.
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
| `sensors.mjs`, `card.mjs`, `fat.mjs`, `flashfs.mjs`, `nvs.mjs` | Sensors with exact timing, the memory card, files and settings |
| `radio.mjs`, `sockets.mjs` | Wi-Fi, internet, web pages of the board, ESP-NOW |
| `bluetooth.mjs`, `btwords.mjs`, `gatt.mjs`, `pairing.mjs`, `serialbt.mjs` | The phone, as the radio of the chip sees it |
| `crash.mjs` | Explains a crash and finds the line |
| `port.mjs`, `platform.mjs` | The port of the board, and the small board package for the Arduino IDE. Its programs are in `server/ide`. See [UPLOAD.md](UPLOAD.md) |

## For developers

```bash
node test/run.mjs --real
```

This runs all examples and test sketches in real hardware mode, and the tests that need the chip: Start, Stop and EN at bad moments, uploads through the port, faults, AI agents. You can also name some examples or test sketches: `node test/run.mjs --real 01-blink crash`. A step in `test.json` can have other values for this mode: `"real": { "wait": "…" }`, or `"real": false` to leave it out. With `--slower=4`, the chip runs as on a computer that is four times slower.

| Variable | For |
|---|---|
| `SIMULATOR_ENGINE` | Another place for the folder `engine`, for example one that several copies of the simulator share |
| `SIMULATOR_DOWNLOADS` | The address of a server with the same files, for example in a school |
| `ARDUINO_CLI`, `ARDUINO_DIRECTORIES_DATA` | Another place for `arduino-cli` and for the folder of the Arduino IDE |
| `SIMULATOR_PORTS` | Other numbers for the ports of the boards, for example `8200-8209`. Usually they are 8090 to 8099 |
| `SIM_CHIP_LOG` | Writes messages of the emulated chip to the terminal |
