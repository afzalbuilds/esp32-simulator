# Decision: how this simulator works

Date: 26 December 2026. Facts were read at the source on that day. "Not tested" means exactly that.

## What it must do

Run beginner sketches for the ESP32 DevKit V1 with LED, RGB LED, button, slider, DHT22, relay, motion sensor and buzzer. Connect them to Arduino Cloud with Arduino's own library. Start with one command on a Mac, look clean in a video, and be free to use in paid teaching material.

## The choice

**B: compile the sketch for the computer and replace only the layer below it.**

The sketch and the real Arduino libraries are compiled with the computer's C++ compiler. Our own `runtime/` answers the calls that normally go to the ESP32: pins, Serial, Wi-Fi, saved settings. Node.js makes the encrypted connections and shows the page.

Why:

1. **Nothing to download for the basic version.** It needs Node.js and a C++ compiler. The other ways need an emulator, chip files or a large Docker image.
2. **Builds in seconds.** Less waiting while recording and while learning.
3. **The network is simple.** The sketch uses the internet connection of the computer. The encryption is done by Node.js with certificate checks on.
4. **Clean license.** All code in this repository is our own, under the MIT license.

The price, stated openly: **it does not run the real ESP32 program.** Memory limits, exact timing, the real radio, the camera and faults in the machine code cannot be seen here. A sketch that works here should still be tried on a real board. `docs/LIMITS.md` has the list.

## Windows

The sketch talks to the simulator over TCP connections inside of the computer, with a new password for every run. It does so on every system, although a Mac could do it in a shorter way: what is tested on one system is then the same code on the others. All real differences are in one file, `runtime/src/port.cpp`.

The compiler for Windows is [LLVM-MinGW](https://github.com/mstorsjo/llvm-mingw). `winget` can install it with one command, and it is a Clang like on the Mac, so the error messages are nearly the same. The user installs it. It is not part of this repository.

**Update, 27 December 2026:** all tests pass on GitHub's Windows computers, also after an installation with the steps of `docs/INSTALL.md`. Not tested: a PC with Smart App Control or another virus scanner. If it fails there, WSL (Linux inside of Windows) is the other way.

## Docker

**27 December 2026:** the simulator is also a Docker image. It holds Node.js, the C++ compiler, the libraries and all examples, already compiled. So a student needs only one program and one command, and a sketch runs in a closed box.

- **Debian and GCC,** not a smaller system. The C library of Alpine Linux is different from the one that most libraries are tested with.
- **Two kinds,** for Intel or AMD and for ARM, so that it runs at full speed on a PC and on a Mac with an Apple chip.
- **The page is open only for the own computer.** The command in the guide has `127.0.0.1` in it. A public server on the internet is not a goal: everybody could run any program there.
- **Projects, libraries and keys are in `/data`,** outside of the container. They stay after an update.

## Real hardware mode

**27 December 2026:** there is a second engine now. It is way A of the table below, next to way B and not instead of it. [docs/REAL-HARDWARE.md](docs/REAL-HARDWARE.md) describes it.

We ran two emulators with real Arduino firmware on a Mac:

| | [esp32sim](https://github.com/mikroverk/esp32sim) 0.5.0 | [Espressif QEMU](https://github.com/espressif/qemu) 9.2.2 |
|---|---|---|
| License | MIT | GPL-2.0 |
| Pins | Can be connected to our circuit | No way found to read them from outside |
| Wi-Fi | Yes, in the emulated chip | No, only a virtual network cable |

So we chose esp32sim. What we decided about it:

- **One file for all systems.** The makers offer it for Macs and Linux, not for Windows. We compile it to WebAssembly, and Node.js runs it everywhere. This is slower than their own program, but it is fast enough for sketches with `delay()`, and nobody needs a compiler for it.
- **The parts, the circuit and the page stay the same.** The emulated chip speaks the same lines as a sketch in the usual way. Only sensors with exact times, the memory card and the phone have a second model, in the clock of the chip.
- **The firmware is made by the official tools,** not by us. Then a problem in the sketch is a problem on the real board too.
- **It is an extra.** 500 MB and a slower start are too much for the first lesson. The usual way stays the first one.

### Boards with another chip: Arduino Uno and Nano

**30 December 2026:** these boards have only one way to run, the emulated chip. The usual way compiles a sketch for the computer, and there `int` has 32 bits and the memory is endless. For an ESP32 that is almost right. For an ATmega328P it is wrong: a beginner would learn things that fail on the real board.

- **The chip is the library [avr8js](https://github.com/wokwi/avr8js), MIT.** It is small, it is JavaScript, and Node.js runs it fast enough. We tried nothing else: simavr is GPL, and our license is MIT. The library is in our repository, without changes. What we add is in files of our own: `server/real/atmega.mjs` for the chip and `server/real/avr.mjs` for the compiled program.
- **The same lines as before.** The chip speaks to the simulator as a sketch in the usual way does. So the parts, the circuit, the page and the tests stay the same.
- **One place for all emulated chips of this kind.** `server/real/wires.mjs` does what has nothing to do with AVR: light strips, sensors with exact times, slow and fast changes of a pin, the clock. The Raspberry Pi Pico has a file of its own for this work, `server/real/pico.mjs`. Joining the two is possible later.
- **The compiler is the one of Arduino,** through arduino-cli. It is a program for Intel processors on a Mac, so it needs Rosetta there. Apple keeps the full Rosetta [only up to macOS 27](https://developer.apple.com/news/?id=w5ngl9k2). This is a risk that we know.

### Boards with another chip: Raspberry Pi Pico

**30 December 2026:** the Pico, Pico W, Pico 2 and Pico 2 W also have only one way to run, the emulated chip. The usual way copies the functions of the ESP32, and a Pico would need a copy of its own.

- **The chips are [rp2350js](https://github.com/c1570/rp2350js), MIT.** It emulates both, the RP2040 and the RP2350. We take its C file, change a copy of it (`server/real/pico/prepare.mjs` lists every change) and compile it to WebAssembly together with our own code.
- **The built chip is in the repository.** It is about 600 KB, so users download nothing for it.
- **Two boot ROMs.** For the RP2040 we wrote our own, because a part of the original may only run on a real RP2040, or under the GPL. For the RP2350 it is the official one of Raspberry Pi, release A4, with the license BSD-3-Clause. The copy in rp2350js was read from a real chip and has another number of the source version (4 bytes), so we write the official number and check the SHA-256. Now everybody can compare our file with the official one.
- **The compiler is the package arduino-pico by Earle F. Philhower,** through arduino-cli. The simulator does not use the package of Arduino (Mbed OS) for these boards.
- **Wi-Fi of the two W boards (31 December 2026).** On the real boards, a second chip does it, a CYW43439. We do not emulate its inside. The emulated Pico stops at the lowest functions of the driver, and `server/real/pico/wifi.mjs` does their work. The rest of the driver and the network code (lwIP) are a part of the sketch and run as they are, so whole Ethernet frames come out. `server/real/pico/router.mjs` is the other end: our own small router in JavaScript. It uses the same connections as the other boards, so the switch for the internet, the faults, the keys, the browser and the phone work without a second way.
- **Licenses of this part.** The driver may only be used with chips of Raspberry Pi or not commercially. We read it for names, values and the order of the calls, and copied nothing. The program of the CYW43439 is a part of the package that the user downloads. The simulator does not run it and does not contain it.
- **Bluetooth is not done.** It goes over the same driver, with the functions `cyw43_bluetooth_hci_…`.

### Boards with another chip: Arduino Uno R4 and Nano R4

**30 December 2026:** the Uno R4 WiFi, the Uno R4 Minima and the Nano R4 also have only one way to run, the emulated chip, for the same reasons.

- **The chip is our own.** The one free emulator with the RA4M1 that we found, [Renode](https://github.com/renode/renode) (MIT), had no analog input for it, and it is a big program of its own. We only read about it and did not try it. The processor core of the RA4M1 speaks the same language as the one of the Pico 2, so we could compare every instruction with rp2350js. Everything around the core was written for this project: `server/real/ra4m1`, in C, as one file of 148 KB in the repository.
- **It shares `server/real/wires.mjs`** with the Uno R3: light strips, sensors with exact times, the clock.
- **The package has a folder of its own,** `engine/arduino-r4`. It has the same owner as the package for the Uno R3, and arduino-cli replaces everything of an owner. In one folder, one of them would delete the other.
- **HIGH only from 4 V on.** The datasheet promises HIGH from 0.8 x 5 V. A real board may read 3.3 V as HIGH, too, but nobody promises it. So here it does not count, and a hint says why.
- **Wi-Fi of the Uno R4 WiFi (31 December 2026).** On the real board, a second chip does it, an ESP32-S3. We do not emulate that chip. `server/real/ra4m1/modem.mjs` answers its commands and uses the network that the emulated ESP32 has. The program of the real chip is public without a license, so we did not read it: the commands come from the library `WiFiS3`.
- **Bluetooth is not done.** The same serial port carries it, with the commands `AT+HCI…` of the library `ArduinoBLE`.

### The port of the board

**28 December 2026:** the simulated board can look like a board on a USB cable, so that the Arduino IDE uploads to it. We tried these ways on a Mac:

| Way | What happened | Used? |
|---|---|---|
| A pseudo terminal, a serial port without a device | The port search of the Arduino IDE does not find it. The upload program can write to it, but the monitor program cannot open it | No |
| The board says its name in the network, as with `ArduinoOTA` | The port search finds it, but does not know the board. We stopped there: this way only works while the board already runs a sketch with `ArduinoOTA` in it | No |
| A board package with its own search for ports, its own upload and its own monitor | Works, without a driver | Yes |
| A driver that makes a virtual USB device | Not tried. On a Mac, it needs [a permission from Apple](https://developer.apple.com/documentation/driverkit/requesting-entitlements-for-driverkit-development). On Windows and Linux there are such drivers ([usbip-win2](https://github.com/vadimgrn/usbip-win2), [USB/IP](https://docs.kernel.org/usb/usbip_protocol.html)) | No |

- **No driver.** It works deep inside of the system, and a mistake there can stop the whole computer. That is too much trust for a program that beginners use. The price is that the Arduino Cloud Agent does not see the board, because it only looks for USB devices.
- **A standard on the wire.** The port speaks RFC 2217, which Python's esptool knows already. Other programs can use it without our board package.
- **The programs of the board package run with Node.js,** which the simulator needs anyway. So there is nothing to compile and nothing to sign for each system.

## The ways compared

| | A: emulate the chip | B: compile for the computer | C: all in the browser |
|---|---|---|---|
| Runs the real ESP32 program | Yes | No | Depends on the emulator |
| Needed parts | Pins yes, most parts must be built | All must be built, simple | All must be built |
| Arduino Cloud | Needs working Wi-Fi emulation | Arduino's library over the computer's network | A web page cannot open a plain TLS connection to port 8884, so a helper server is needed anyway |
| Effort for a first version | High | Low | High |
| macOS (Apple chip) | See below | Compiler is part of Apple's command line tools | Any browser |
| Students at home | Download emulator, compiler and chip files | Node.js and a compiler | Easiest, if somebody pays for a compile server |

### Projects for way A and C

| Project | License | What we found | Used? |
|---|---|---|---|
| [Espressif QEMU](https://github.com/espressif/qemu) | GPL-2.0 | Ready for Apple Macs, 4.3 MB. Its [manual](https://github.com/espressif/esp-toolchain-docs/blob/main/qemu/esp32/README.md) describes a virtual Ethernet card, not Wi-Fi | No |
| [QEMU of PICSimLab](https://github.com/lcgamboa/qemu) | GPL-2.0 | Has Wi-Fi files for the ESP32. No Mac download found | No |
| [Velxio](https://github.com/davidmonterocrespo24/velxio) | AGPL-3.0 or paid | A finished browser simulator with ESP32, Wi-Fi and 150 parts. Runs at home with Docker. Commercial use is allowed under the AGPL | No code used. **A real alternative**, see below |
| [esp32sim](https://github.com/mikroverk/esp32sim) | MIT | Runs the unchanged ESP32 program. Says that Wi-Fi reaches HTTPS sites. Ready for Apple Macs, 15.6 MB. Support for the classic ESP32 is marked "early", and there is no DHT22 | Yes, for real hardware mode |

None of these four was installed or run for the first decision. The table repeats what their own pages say. Two of them were tried later, see [Real hardware mode](#real-hardware-mode).

## Alternatives worth knowing

- **Velxio** already does much of what this project wants, and more. If the goal is only to record lessons soon, try it first: it can be used commercially, and only people who change it and pass it on or host it must publish their changes. This project makes sense if you want something small, under your own control, with a permissive license.

## Drawings

[wokwi-elements](https://github.com/wokwi/wokwi-elements) is open source under the MIT license, so it could be used. We draw our own parts, so that this project does not look like a copy.
