---
name: esp32-simulator-dev
description: Rules, architecture and checks for developing this open source ESP32 simulator, which compiles Arduino sketches for the computer and shows a virtual ESP32 DevKit V1 with parts in the browser. Use it before writing or changing anything in this repository, such as adding or fixing a part (LED, button, sensor, relay, display), adding an Arduino or ESP32 function, Wi-Fi, TLS or Arduino Cloud work, the web page, example sketches, tests, docs, licenses, or preparing a release. Also use it when a sketch behaves differently in the simulator than on a real board.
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

It is **not** an emulator: the machine code is not ESP32 code. Say so wherever a reader could think otherwise. `DECISION.md` has the reasons and the alternatives.

## Map

| Path | What is in it |
|---|---|
| `simulator.mjs` | The one start command |
| `server/` | Build, run, circuit solver, network bridge, HTTP. Node built-in modules only |
| `runtime/` | C++ headers and sources that replace the ESP32 core |
| `parts/` | One file per part: electrical model and drawing together |
| `web/` | The page. Plain HTML, CSS and JavaScript, no build step |
| `examples/` | One folder per example: `sketch.ino`, `circuit.json`, `test.json` |
| `test/` | Runs every example for real and checks the result |
| `libraries/`, `secrets/`, `projects/`, `local/` | Git-ignored. Downloads, keys, the user's own work, private notes |

## Rules that are easy to break

**Keep the licenses clean.** One wrong copy can stop the release, and it is hard to find later.
- Do not open, copy or translate source code from Wokwi's site, Velxio (AGPL), QEMU or PICSimLab (GPL) into this repository. Learn behaviour from datasheets and official docs.
- Do not paste from the ESP32 Arduino core (LGPL) into `runtime/`. Function names and signatures are fine, bodies are ours.
- Arduino libraries are used from the user's computer and never committed here.
- Draw parts and icons yourself as SVG. Do not imitate another simulator's look, layout, file format or name.
- Something new from outside? Read its license at the source first and add it to `THIRD-PARTY.md`. Details: [references/licenses.md](references/licenses.md).

**Keep secrets out.** Users put a real Arduino Cloud key in `secrets/arduino_secrets.h`.
- Never open, print or commit that file. Use placeholders in every example and test.
- The server masks its values in the page, the Serial Monitor and compiler output. New output paths need the same masking.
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
4. Sensors with a timing protocol (DHT22, 1-Wire) need a device model in `runtime/src/devices/`, because the browser cannot answer in microseconds. Count reads instead of measuring time, so that a busy computer does not corrupt the data.
5. Everything the user can operate needs a mouse action, a keyboard action and an `aria-label`.
6. Add an example and a row in `docs/PARTS.md`.

### Add an Arduino or ESP32 function

1. Check the signature for core 3.x: [references/esp32-arduino-api.md](references/esp32-arduino-api.md). Many tutorials still show 2.x.
2. Implement it in `runtime/`. Keep the real rules, also the unpleasant ones: input-only pins cannot drive, ADC2 fails while Wi-Fi is on.
3. If a library does not compile, fix `runtime/`, not the library. Libraries stay unmodified.
4. If arduino-cli and the ESP32 core are installed, `npm run check-real` compiles the examples for the real board. An example that builds only in the simulator teaches something wrong.

### Work on Wi-Fi or Arduino Cloud

Read [references/arduino-cloud.md](references/arduino-cloud.md) first. Test with placeholder keys: a refused login by the server is a **pass**, because it proves DNS, TLS and MQTT.

### Work on the page

Read [references/page-design.md](references/page-design.md) first. The page is recorded at 1920x1080 and watched on phones.

## Tests

`npm test` builds and runs each example without a browser. `test.json` lists steps: wait for Serial text, press a button, set a value, check a pin or a part. Rules:
- Wait for a condition with a time limit, never for a fixed time.
- GitHub runs all tests on Windows, Linux and macOS after a push to `next` or `main`. Push to `next` first: students download `main`.
- Tests that need the internet are marked `"network": true` and are skipped with `--offline`.
- The page itself is tested in `test/page.test.mjs` with an installed Chrome, without a window. Chrome only marks text or pulls things when `mouseMoved` says `button: 'left'`, so a test with other events finds nothing. Break the page once in a copy to see that a new test really fails.
- Report what was really run. "Compiles" and "works" are two different results.

## Traps we already fell into

- **`digitalWrite` before `pinMode` does nothing** in core 3.x. The simulator shows a hint. Do not "repair" the hint, repair the sketch.
- **Libraries pass arrays whose length is known only at run time** to `print` and `println`. Templates cannot take them, so `Print.h` lists every type.
- **On a computer, `strstr` and its relatives return `const char *`**, on the board `char *`. `runtime/include/board_strings.h` is put in front of every C++ file for this.
- **System calls only in `runtime/src/port.cpp`.** Windows has no `poll.h`, `unistd.h` or Unix sockets. Any other file that uses them breaks Windows, and nobody sees it on a Mac.
- **`spawn` has two ways to fail.** Some errors come later as an event. Others are thrown at once, for example when Windows blocks an unsigned program. Without `try` the server stops.
- **Windows locks a running program.** The server waits until the old sketch has ended before it builds the new one.
- **The compiler gets paths with `/` on every system.** Its answers use the backslash for something else.
- **Compilers and linkers say the same thing in different words.** `test/systems.test.mjs` has samples from four of them. Add yours there.
- **The messages of the sketch and its internet connections use two channels.** Do not expect the order "Wi-Fi is connected" first, connection second.
- **Settings of a part must not float over the circuit.** They always hide something. They are in the tool row.
- **A tap on a trackpad is shorter than one `loop()`.** The page holds every press for at least 120 ms.
- **A `loop()` without `delay()`** would use a whole processor core. The runtime rests 0.1 ms between short loops.
- **Browsers allow six connections to one address.** Each window keeps one open, so tests with many windows hang.

## Before a release

```
- [ ] npm test passes on a fresh copy of the repository, without git-ignored folders
- [ ] npm run check-release: no keys, home paths, e-mail addresses or unlisted files
- [ ] THIRD-PARTY.md is complete and LICENSE is present
- [ ] README: start command, requirements, limits, screenshots from this version
- [ ] Name and texts follow the trademark rules in references/licenses.md
- [ ] CHANGELOG.md has the version and its date
- [ ] README and docs/INSTALL.md say "not tested" for every system where nobody ran the tests
- [ ] Every command in docs/INSTALL.md was typed once, on the system it is for, or is marked as not tested
```

Publishing is the owner's decision. Do not create a repository, push, tag or upload without a clear yes.

## Language

Users are often beginners and not native speakers. Use short sentences and common words in the page, errors and docs. An error says what happened and what to do next.
