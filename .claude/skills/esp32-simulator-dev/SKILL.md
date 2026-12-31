---
name: esp32-simulator-dev
description: Rules, architecture and checks for developing this open source ESP32 simulator, which compiles Arduino sketches for the computer and shows a virtual board (ESP32 DevKit V1 or one of 21 others, also Arduino Uno, Nano, Uno R4, Nano R4 and Raspberry Pi Pico) with parts in the browser. Use it before writing or changing anything in this repository, such as adding a board, adding or fixing a part (LED, button, sensor, relay, display), adding an Arduino or ESP32 function, Wi-Fi, TLS or Arduino Cloud work, the web page, example sketches, tests, docs, licenses, or preparing a release. Also use it when a sketch behaves differently in the simulator than on a real board.
license: MIT
---

# Developing the ESP32 simulator

The simulator lets a beginner run an ESP32 sketch without a board, and lets a teacher record it in a clean video. It is open source (MIT) and written to be read by strangers.

## The idea in five lines

1. The sketch and the **real, unmodified Arduino libraries** are compiled with the computer's C++ compiler.
2. `runtime/` stands in for the ESP32 Arduino core. It is our own code, written from public API documentation.
3. The compiled sketch runs as a normal process. Pins, PWM and Wi-Fi state go to the server over a TCP connection inside of the computer, protected by a password that is new for every run. `Serial` goes over stdin and stdout.
4. The server solves the circuit: which pin, wire and part has which voltage. It keeps running when the browser tab is in the background.
5. The browser only draws and sends mouse actions.

This usual way is **not** an emulator: the machine code is not ESP32 code. Say so wherever a reader could think otherwise. `DECISION.md` has the reasons and the alternatives.

**Real hardware mode** is the second way, and an extra: arduino-cli makes the real firmware, and an emulated chip runs it (`server/real/`). It takes the place of the compiled sketch and speaks the same lines, so the circuit, the parts and the page do not know the difference. Read `docs/REAL-HARDWARE.md` first.

## Map

| Path | What is in it |
|---|---|
| `simulator.mjs` | The one start command. `--install <names…>` gets libraries (`examples` and `tests` are lists), `--prepare` compiles all examples, `--test <folders…>` tests the projects of a user, `--mcp` is for AI agents, `--port`, `--no-open` |
| `server/` | Build, run, circuit solver, network bridge, HTTP. Node built-in modules only. `explain.mjs` translates usual errors of old code, `visitor.mjs` leads a browser to the web page of a board |
| `server/mcp.mjs`, `agent.mjs`, `projects.mjs`, `steps.mjs` | For AI agents: the protocol, the tools, the safe way to the files, and the steps of a test, which `test/run.mjs` uses as well. See `docs/MCP.md` |
| `runtime/` | C++ headers and sources that replace the ESP32 core. `runtime/compat/<library>.h` is read before the files of that library, for the few that need help |
| `server/real/` | Real hardware mode: installation, firmware, the emulated chip, and its own models of sensors, memory card and phone. `docs/REAL-HARDWARE.md` lists the files |
| `server/ide/` | Small programs for the board package with which the Arduino IDE finds the simulated board: port search, monitor, upload (`loader.mjs` for the ESP32, `program.mjs` for the boards of other families). The port itself is `server/real/port.mjs`, the package `server/real/platform.mjs`. See `docs/UPLOAD.md` |
| `parts/` | One file per part: electrical model and drawing together. `wires.mjs` looks for the ways of wires around the parts |
| `parts/boards/` | One file of data per board. `chips.mjs` has what the chips can do, `index.mjs` explains each field, `change.mjs` moves the wires to another board |
| `web/` | The page. Plain HTML, CSS and JavaScript, no build step |
| `server/faults.mjs`, `inputs.mjs` | Faults on purpose: what can break and how, and what a hand can set. The steps, the page and AI agents use them |
| `server/testing.mjs`, `action.yml` | The command `--test` with its reports, and the GitHub Action around it. See `docs/TESTING.md` |
| `examples/` | `topics.json` has the topics of the gallery: a new example needs a line there. One folder per example: `sketch.ino`, `circuit.json`, `test.json`. A complete project also has a `guide.md`: that file puts it into its own group in the page, with the tab Guide. `test/check-release.mjs` looks at its titles and at the examples that it names |
| `test/` | Runs every example for real and checks the result. `test/sketches/` has more sketches, only for tests |
| `Dockerfile`, `docker-compose.yml`, `server/container.sh` | The image for Docker Hub. See `docs/DOCKER.md` |
| `libraries/`, `secrets/`, `projects/`, `local/`, `engine/` | Git-ignored. Downloads, keys, the user's own work, private notes, the programs for real hardware mode |

## Rules that are easy to break

**Keep the licenses clean.** One wrong copy can stop the release, and it is hard to find later.
- Do not open, copy or translate source code from Wokwi's site, Velxio (AGPL), QEMU or PICSimLab (GPL) into this repository. Learn behaviour from datasheets and official docs.
- Do not paste from the ESP32 Arduino core (LGPL) into `runtime/`. Function names and signatures are fine, bodies are ours.
- Arduino libraries are never committed here. The Docker image holds copies of the ones in `examples/libraries.txt`, so a library without a license cannot be used by an example.
- Draw parts and icons yourself as SVG. Do not imitate another simulator's look, layout, file format or name.
- Something new from outside? Read its license at the source first and add it to `THIRD-PARTY.md`. Details: [references/licenses.md](references/licenses.md).

**Keep secrets out.** Users put a real Arduino Cloud key in `secrets/arduino_secrets.h`.
- Never open, print or commit that file. Use placeholders in every example and test.
- The server masks its values in the page, the Serial Monitor, compiler output and every answer to an AI agent. New output paths need the same masking.
- No personal names, e-mail addresses, home paths, device IDs or course material in committed files.

**No surprises for the user.** The server listens on `127.0.0.1` only and refuses requests from other origins, because it compiles and runs code. Do not add telemetry, accounts or silent downloads.

**No dependencies without a strong reason.** Node built-ins and a C++17 compiler are enough so far. This is why one command can start it.

**Be honest about limits.** If something is only approximated, write it in `docs/LIMITS.md` in the same change. A function that is not supported must fail to compile or print a clear message. It must never pretend to work.

## How to work

Copy this list for any change that adds behaviour:

```
- [ ] Read the official documentation for the real behaviour (links in references/)
- [ ] Write or extend an example with a test.json that fails now
- [ ] Implement it
- [ ] npm test -- <example>   until it passes
- [ ] npm test                nothing else broke
- [ ] Start it, use it with the mouse, look at a screenshot
- [ ] Update docs/PARTS.md or docs/LIMITS.md
```

A green test shows that the logic works. It does not show that a wire ends on the right pin or that text can be read. Look at the page before you call a visual change done.

### Add a part

1. Copy the closest file in `parts/`. Each file exports one object with `type`, `label`, `pins`, `props`, `solve` and `draw`. The comment at the top of `parts/led.mjs` explains each field.
2. Give pins the names printed on the real module. Learners compare the picture with the thing in their hand.
3. Put the electrical behaviour in `solve`. It must also be right for the mistakes that beginners make: no GND wire, reversed LED, floating input.
4. Sensors with a timing protocol (DHT22, 1-Wire) need a device model in `runtime/src/devices/`, because the browser cannot answer in microseconds. While such a sensor sends, use `frameClock()`: a clock that only goes on with the calls of the task, so that a busy computer does not corrupt the data. A part that sends pulses by itself uses `api.pulses()`, and the runtime plays them with exact times. Pulses of several pins that belong together go into one call.
5. The files in `parts/` also run in the browser. No `Buffer` and no Node module at the top level.
6. Everything the user can operate needs a mouse action, a keyboard action and an `aria-label`. A click into the middle of a button must hit it: a button made of several shapes needs a transparent one behind them.
7. Add it to the list in `parts/index.mjs`: that is the order in the menu **Add part**. A sensor belongs to one of the three groups `SENSORS` in `parts/shared.mjs`.
8. Add an example, a row in `docs/PARTS.md`, and a sentence for AI agents in `notes` of `server/projects.mjs` when a wire or a value can be understood in two ways.
9. Numbers that are typical and not measured belong in `docs/LIMITS.md`.

### Add a board

1. Copy the closest file in `parts/boards/` and add it to the list in `index.mjs`. The comment there explains each field. A new chip also needs a row in `chips.mjs` and its part in `runtime/include/sdkconfig.h`. `test/boards.test.mjs` compares the two.
2. Take the pins from the pin map of the maker, and compare them with the ESP32 package. Take what the chip can do from Espressif's documents. Never from memory. Write the addresses into the file.
3. Give the pins the names printed on the board, at their real places. Draw it yourself, without logos. A board with a display or other parts on it has them in `carries`, its plugs in `sockets`, and its resistors in `pulls`: see `cheap-yellow-display.mjs`. The names of such parts in a test begin with the name of the board: `board-display.finger`.
4. The runtime is compiled once for all boards. It asks `board` (`runtime/src/board.h`) for the numbers. No `#if` for a chip around a virtual function or a member of a class: the sketch and the runtime would not fit together.
5. Add an example, the board to `test/sketches/boards/test.json`, and its rows in `docs/BOARDS.md`. Compile the example with `npm run check-real`.
6. Say in `docs/BOARDS.md` what is not exact, and that nobody compared it with a real board, until somebody did.

### Add an Arduino or ESP32 function

1. Check the signature for core 3.x: [references/esp32-arduino-api.md](references/esp32-arduino-api.md). Many tutorials still show 2.x.
2. Implement it in `runtime/`. Keep the real rules, also the unpleasant ones: input-only pins cannot drive, ADC2 fails while Wi-Fi is on.
3. If a library does not compile, fix `runtime/`, not the library. Libraries stay unmodified. If it writes into the registers of the chip, look for its driver for other boards: `runtime/compat/TFT_eSPI.h` and `FastLED.h` show how. The build defines `SIM_LIBRARY_<name>` for the library's own files.
4. If arduino-cli and the ESP32 core are installed, `npm run check-real` compiles the examples for the real board. An example that builds only in the simulator teaches something wrong.

### Work on Wi-Fi or Arduino Cloud

Read [references/arduino-cloud.md](references/arduino-cloud.md) first. Test with placeholder keys: a refused login by the server is a **pass**, because it proves DNS, TLS and MQTT.

### Work on real hardware mode

1. A part that only needs levels, voltages, I2C, SPI or a serial port works there without a change. If it matters when something comes, use the time of the board (`api.time`, and the `time` of `uart.receive`), not the clock of the computer: the emulated chip can be much slower. `parts/rs485.mjs` shows how. A sensor with exact times needs a second model in `server/real/sensors.mjs`, in the clock of the chip.
2. The line protocol in `runtime/src/sim.h` is for both ways. A new line there also needs an answer in `server/real/core.mjs`.
3. Test both ways: `node test/run.mjs NAME` and `node test/run.mjs --real NAME`. When a value is really different on the chip, write it into the step: `"real": { "above": 2.4 }`. Do not make the test softer for both.
4. There is one chip program for each kind of chip, and their checksums are in `server/real/downloads.json`. Change them only together with a new release that has the programs, their license and all our changes to `esp32sim`.
5. Every download is named in the page with its size, its source and its license before it starts. Nothing is loaded without a click.
6. The port of the board takes a program and runs it. So it stays on `127.0.0.1`, it is off until somebody switches it on, and it answers only when the first byte is 255 (a web page cannot send that). The files in `server/ide` are copied into the Arduino folder of the user: they may only use Node built-ins and each other. After an upload the simulator does not know the program, so `look()` in `core.mjs` must not trust the `.elf` file any more.

### Work on a board that is no ESP32

The Uno R3 and the Nano, the Uno R4 and the Nano R4, and the Pico boards have a chip with `core` in `parts/boards/chips.mjs`. They always run the real program: `onlyReal(board)`.

1. `server/real/chip.mjs` starts one worker for each family: `avr.mjs`, `ra4m1.mjs`, `pico.mjs`. They speak the lines of `runtime/src/sim.h`. `server/real/wires.mjs` has what the first two share.
2. The chips of the Pico and of the R4 boards are C programs, compiled to WebAssembly and committed. After a change in `server/real/pico` or `server/real/ra4m1`, run its `build.mjs` (it needs `clang` and `wasm-ld`) and its tests in the folder `test` there. They need built sketches: `test/build.mjs`. Without them they are skipped, and `npm test` says so.
3. The packages are in `server/real/downloads.json` and `install.mjs`. Two packages of one owner need folders of their own, see `apart`: arduino-cli replaces everything of an owner.
4. The Wi-Fi of the Uno R4 WiFi is `server/real/ra4m1/modem.mjs`: it plays the second chip of that board and answers the commands of the library `WiFiS3`. The program of the real second chip has no license: do not read or copy it. The tests are `test/wifi.test.mjs` in the folder of the chip.
5. The Wi-Fi of the Pico W and the Pico 2 W has two halves. `server/real/pico/wifi.mjs` is in the thread of the chip: the chip stops at the functions `cyw43_ll_…` of the driver (list in `watched.mjs`, codes from 32 on), and this file does their work and answers. `server/real/pico/router.mjs` is in the main thread of `chip.mjs`: DHCP, names, ping, time, UDP and TCP for whole Ethernet frames, and the phone in the network of the board. The network code itself (lwIP) runs in the sketch. The driver has a license that does not fit to ours: read it for names and values, never copy or translate it. After a new version of the package, run `test/wifi.test.mjs` in the folder of the chip: `servers()` in `pico.mjs` reads two lists of lwIP in the memory of the sketch, and their places can change.
6. What a sketch for the ESP32 must change is in `server/explain-others.mjs`. Check every sentence with the compiler and the package, not from memory.

### Work on the page

Read [references/page-design.md](references/page-design.md) first. The page is recorded at 1920x1080 and watched on phones.

## Tests

`npm test` builds and runs each example without a browser. `test.json` lists steps:

| Step | Does |
|---|---|
| `wait`, `never`, `hint` | Text in the Serial Monitor must come, must not come, a hint must appear |
| `set`, `press`, `pulse`, `type`, `phone` | Uses a part, presses a button and lets it go again, starts something that ends by itself (movement before a sensor), writes into the Serial Monitor, uses the phone |
| `pin`, `part`, `lit`, `pixel`, `colors` | Checks a pin, a value of a part, a display, a point on it, the colors of a strip |
| `cut`, `router`, `baud` | Removes the wires of a pin, changes the router or the speed of the Serial Monitor |
| `break`, `repair` | A part, the Wi-Fi or the power goes wrong on purpose, and is good again |
| `restart`, `erase`, `run`, `pause` | Restarts the board, deletes its flash, starts the sketch again, waits |
| `visit`, `socket`, `file` | Opens the web page of the board (`browser`: like a real browser), opens a WebSocket, looks into a file in the flash or on the card |
| `mqtt`, `publish` | A message that came to the broker of the test (`server/broker.mjs`), or that somebody else sends |
| `arrives`, `dashboard` | A value that came to the stand-in for Arduino Cloud, or that somebody changes there |
| `fails`, `warns`, `scheme`, `numbering` | The sketch must not compile, and the reason. A warning of the compiler. Another Partition Scheme. Another Pin Numbering, for the Arduino Nano ESP32 |

At the top of `test.json`: `"sketch": "smart-garden"` uses the sketch and the circuit of another test, so a long test can be several short ones. `"onlyReal"` and `"onlyUsual"` say why a test runs in one mode only.

| Command | For |
|---|---|
| `node test/run.mjs <names>` | Only these examples and sketches. Without names, everything |
| `node test/run.mjs --real` | The same in real hardware mode, and the tests with the chip (`test/chip.mjs`, `test/chip-port.mjs`, `test/chip-tools.mjs`, `test/faults.test.mjs`). It needs that mode to be installed, and about ten minutes |
| `node test/board/compare.mjs --board --port <port>` | Asks a real board. It replaces the program on it. See `test/board/README.md` |
| `… --memory`, `… --threads` | Looks for wrong use of memory, and for tasks that disturb each other. Run `--threads` in the Linux container: a Mac does not see two locks that wait for each other. Two small tests always fail then, because they make a mistake on purpose: a missing `loop()` and a crash |
| `docker build -t tuts-simulator .`, then `docker run --rm tuts-simulator node test/run.mjs` | The same tests with GCC on Linux. Clang on a Mac accepts things that GCC does not |
| `SIMULATOR_ADDRESS=http://localhost:8032 node --test test/page.test.mjs` | Tests the page of a simulator that is already running, for example in a container |

Rules:
- Wait for a condition with a time limit, never for a fixed time.
- GitHub runs all tests on Windows, Linux and macOS after a push to `next` or `main`, in the usual way (`test.yml`) and in real hardware mode (`real.yml`). Push to `next` first: students download `main`.
- Tests that need the internet are marked `"network": true` and are skipped with `--offline`.
- The page itself is tested in `test/page.test.mjs` with an installed Chrome, without a window. Chrome only marks text or pulls things when `mouseMoved` says `button: 'left'`, so a test with other events finds nothing. Break the page once in a copy to see that a new test really fails.
- Report what was really run. "Compiles" and "works" are two different results.

## Traps we already fell into

- **`digitalWrite` before `pinMode` does nothing** in core 3.x. The simulator shows a hint. Do not "repair" the hint, repair the sketch. The same after `analogWrite()` or `tone()` at that pin, but only on the newer chips: the first ESP32 is more friendly here than a real one, so that old projects stay as they are.
- **A number is not always a GPIO.** On the Arduino Nano ESP32, a sketch and its libraries write the number of the pin on the board. The runtime knows only GPIOs inside: translate with `gpioOf()` where a number comes from the sketch, and with `numberOf()` where one goes back.
- **Libraries pass arrays whose length is known only at run time** to `print` and `println`. Templates cannot take them, so `Print.h` lists every type.
- **On a computer, `strstr` and its relatives return `const char *`**, on the board `char *`. `runtime/include/board_strings.h` is put in front of every C++ file for this.
- **System calls only in `runtime/src/port.cpp`.** Windows has no `poll.h`, `unistd.h` or Unix sockets. Any other file that uses them breaks Windows, and nobody sees it on a Mac.
- **`spawn` has two ways to fail.** Some errors come later as an event. Others are thrown at once, for example when Windows blocks an unsigned program. Without `try` the server stops.
- **Windows locks a running program.** The server waits until the old sketch has ended before it builds the new one.
- **The compiler gets paths with `/` on every system.** Its answers use the backslash for something else.
- **Compilers and linkers say the same thing in different words.** `test/systems.test.mjs` has samples from four of them. Add yours there.
- **The messages of the sketch and its internet connections use two channels.** Do not expect the order "Wi-Fi is connected" first, connection second.
- **Settings of a part must not float over the circuit.** They always hide something. They are in the panel beside it (`#inspector`).
- **A tap on a trackpad is shorter than one `loop()`.** The page holds every press for at least 120 ms.
- **A `loop()` without `delay()`** would use a whole processor core. The runtime rests 0.1 ms between short loops.
- **Browsers allow six connections to one address.** Each window keeps one open, so tests with many windows hang.
- **Text on stdout can overtake a message over TCP.** `sim::sync()` waits until the server has read all messages.
- **Pointers have 64 bits here and 32 on the board.** Sketches write `(int)parameter`, and libraries keep addresses in `uint32_t`.
- **Two tasks really run at the same time here.** On the board they take turns more often. Shared data in `runtime/` needs a lock or an atomic. No lock may be held while a function of the sketch runs.
- **An object of a library can use pins before `setup()`.** There is no connection to the server yet.
- **Real hardware mode: the chip must not wait for JavaScript, and JavaScript must not call the chip while it runs.** The thread in `core.mjs` never goes back to its event loop. A promise or `console.log` there never comes to its end.
- **Real hardware mode: the clock of the chip is not the clock of the computer.** On a slow computer they are apart for a moment. Times of the circuit count in cycles of the chip, never in `Date.now()`.
- **Real hardware mode: arduino-cli speaks the language of the computer.** We set it to English before we read its answers. And Windows allows only 259 characters in a path, but the package of the ESP32 has long names.
- **A container has another home folder and another user.** Everything that is written goes to `SIMULATOR_DATA` or `SIMULATOR_CACHE`.

## Before a release

```
- [ ] npm test passes on a fresh copy of the repository, without git-ignored folders
- [ ] npm run check-release: no keys, home paths, e-mail addresses or unlisted files
- [ ] THIRD-PARTY.md is complete and LICENSE is present
- [ ] README: start command, requirements, limits, screenshots from this version
- [ ] Name and texts follow the trademark rules in references/licenses.md
- [ ] CHANGELOG.md has the version and its date
- [ ] README and docs/INSTALL.md say "not tested" for every system where nobody ran the tests
- [ ] Every command in docs/INSTALL.md and docs/DOCKER.md was typed once, on the system it is for, or is marked as not tested
- [ ] The Docker image of this version passes the tests, for Intel (`linux/amd64`) and for ARM (`linux/arm64`). `.github/workflows/docker.yml` does that before it publishes
```

Publishing is the owner's decision. Do not create a repository, push, tag or upload without a clear yes.

## Language

Users are often beginners and not native speakers. Use short sentences and common words in the page, errors and docs. An error says what happened and what to do next.
