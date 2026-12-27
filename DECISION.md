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
| [esp32sim](https://github.com/mikroverk/esp32sim) | MIT | Runs the unchanged ESP32 program. Says that Wi-Fi reaches HTTPS sites. Ready for Apple Macs, 15.6 MB. Support for the classic ESP32 is marked "early", and there is no DHT22 | Not yet. Best candidate for a second engine |

None of these four was installed or run for this decision. The table repeats what their own pages say.

## Alternatives worth knowing

- **Velxio** already does much of what this project wants, and more. If the goal is only to record lessons soon, try it first: it can be used commercially, and only people who change it and pass it on or host it must publish their changes. This project makes sense if you want something small, under your own control, with a permissive license.
- **esp32sim** could later sit behind the same page and run the real ESP32 program. The server therefore keeps the engine separate from the circuit and the page.

## Drawings

[wokwi-elements](https://github.com/wokwi/wokwi-elements) is open source under the MIT license, so it could be used. We draw our own parts, so that this project does not look like a copy.
