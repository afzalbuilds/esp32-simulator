# Changes

## Next version (not released yet)

**Real hardware mode: the same firmware that goes onto a real board runs on an emulated ESP32 chip.**

- The switch **Real hardware** is at the top of the page. The first time, a window shows what is missing and how big it is, and downloads it when you agree. If you have the Arduino IDE with the ESP32 package, only 6 MB are missing. See [docs/REAL-HARDWARE.md](docs/REAL-HARDWARE.md).
- All 51 examples and all parts work in both modes. A board in one mode can talk to a board in the other one.
- A crash shows the real text of the chip, and below it an explanation with the line of the sketch.
- The board has a new setting for this mode: **Partition Scheme**, as in the Arduino IDE. A sketch that is too big gets a message that says what to choose.
- **Upload from the Arduino IDE:** the button **Port** gives the simulated board a port, like a board on a USB cable. The Arduino IDE and arduino-cli find it, upload a sketch and show what it prints. For that, the page writes a small board package into your Arduino folder, and removes it again when you want. It is not a driver. esptool for Python can use the port, too. It is off until you switch it on. **Tested so far:** only a Mac with an Apple chip. It does not work with Docker. See [docs/UPLOAD.md](docs/UPLOAD.md).
- A board can get a new firmware over its own web page (`Update`), restart, and run it.
- **Arduino Cloud can send new sketches to the simulated board over the air**, as to a real board. You need no port and no Arduino program for that, but a plan of Arduino Cloud with updates over the air. Tested with the real Arduino Cloud, on a Mac with an Apple chip. See [docs/UPLOAD.md](docs/UPLOAD.md#with-arduino-cloud).
- Several `.ino` files are put together, as in the Arduino IDE.
- The emulated chip is `esp32sim` by other people (MIT license), with additions of ours. It is the same file for Windows, Linux and Mac. **Tested so far:** a Mac with an Apple chip, and Linux on ARM in a container. Not tested yet: Windows, Intel computers, and the same sketch on a real board side by side.
- **For tests and AI agents, too:** `node simulator.mjs --test my-lamp --real`, and the choice `real_hardware` in the tools of an agent. All faults work in this mode, as the real firmware sees them.
- For developers: `node test/run.mjs --real` runs all examples in this mode.

Also new, in both modes:

- Your keys are covered better: also a key that has another key in it, and keys in the errors of the compiler.
- Other boards see a board under the Bluetooth address that it prints itself. Before, the two were different.

## 0.2.0 (28 December 2026)

**The big one: Docker, 53 parts, 51 examples, Bluetooth, web pages on the board, tests with one command, and AI agents.**

- **New name: Tuts ESP32 Simulator.** The project was called "ESP32 Simulator" before. The old address on GitHub still leads here.
- **AI agents can use the simulator.** Claude Code, Claude Desktop, Cursor, VS Code, Codex and other programs connect with MCP: `node simulator.mjs --mcp`, or the address `http://localhost:8032/mcp` when the simulator runs, for example in Docker. With 12 tools an agent finds examples and parts, writes a project, checks the wires, reads the errors of the compiler, runs the sketch, presses buttons, sets sensors, looks at the displays and runs tests. See [docs/MCP.md](docs/MCP.md).
- **Watch the agent:** it gets a link to a page that shows its board. You can use the buttons there, too.
- An agent never sees your keys, and it works only in the folder `projects`.
- **Test your own projects with one command:** `node simulator.mjs --test my-folder`. It writes reports for GitHub, GitLab, Jenkins and others. See [docs/TESTING.md](docs/TESTING.md).
- **A GitHub Action** runs these tests after every change and marks a mistake at its line.
- **Break things on purpose:** a part gives no answer, has a loose contact, gets stuck or gives jumping values. The Wi-Fi goes away, comes and goes, is slow or has no internet. The voltage falls for a moment or stays too low. In a test, in the page, and for AI agents.
- One project can have several tests, each with a name.
- New example: **When things break**.
- `--install` also takes a text file with one library in each line.
- Tests: the new step `press` presses a button and lets it go again.
- A key with a quotation mark or a backslash is now covered in the Serial Monitor, too.
- On a busy computer a press on the remote control could get lost. Now an interrupt always sees the exact time of its pulse.
- **Docker:** one command starts the simulator on Windows, Linux and Mac. The compiler, all libraries and all examples are already in the image. See [docs/DOCKER.md](docs/DOCKER.md).
- **53 parts** instead of 14. New: OLED, LCD and color displays, LED strips and matrix, seven-segment displays, keypad, joystick, rotary knob, touch, card reader, remote control, servo, DC and stepper motors with their drivers, many sensors, clock, scale, GPS, microSD card, a chip for more inputs, and others. All of them are in [docs/PARTS.md](docs/PARTS.md).
- **51 examples** instead of 14, in groups, each one with a test.
- **Libraries:** the new tab **Libraries** installs them from the official list of Arduino, also with one press from an error message. About 60 libraries were tried, among them FastLED, TFT_eSPI, U8g2, IRremote, WiFiManager and ESP Async WebServer. [docs/LIMITS.md](docs/LIMITS.md#libraries) has the list.
- **Web pages on the board:** `WebServer`, `ESPAsyncWebServer`, WebSockets, and a network of the board's own (access point). You open the page in your browser.
- **Bluetooth:** Bluetooth Serial and Bluetooth Low Energy, with a simulated phone in the tab **Phone**. Two boards find each other in two windows, with BLE or ESP-NOW.
- **Files:** LittleFS, SPIFFS, FFat, `EEPROM` and the microSD card. The tab **Files** shows them.
- **Plotter:** draws the numbers of the sketch as curves.
- **More of the ESP32:** FreeRTOS tasks and queues, deep and light sleep, hardware timers, touch pins, analog outputs, the pulse counter, I2C, SPI, 1-Wire, three serial ports, UDP, `HTTPClient`, Wi-Fi search and events.
- **The page:** groups in the list of examples, search for parts, zoom, undo, a ZIP file with the sketch and its circuit, keyboard shortcuts. Its rows also fit with the wide letters of some Linux computers.
- **Old code** from the internet gets an explanation when it was written for core 2.x: which name is new, and what to write instead.
- A DHT11 or DHT22 sensor, an infrared receiver and a rotary knob give right values also when the computer is very busy.
- `digitalWrite(pin, HIGH)` on an input now says that `INPUT_PULLUP` is the right way for a pull-up resistor.
- **Windows:** libraries that set their pins before `setup()`, for example for an LCD with single wires, work now. In 0.1.0 Windows started the parts of a program in the wrong order, and these pins stayed dead.
- A short flash of an LED is always seen. On a busy computer the page could miss it.
- A motor directly at a pin: the bar now says that the pin has to carry too much current. In 0.1.0 it talked about a short circuit.
- **Arduino Cloud:** the complete library `ArduinoIoTCloud` 2.10.0 builds and runs. In 0.1.0 it did not compile. It was tested with the real Arduino Cloud: login, sensor values on a dashboard, and a switch that turns on the light. With a wrong key, the server refuses the login, as it should.
- **Windows, Linux, Mac with an Intel chip:** all tests pass there now. They run on GitHub's computers after every change.
- **Mac:** `delay()` is exact now. macOS saves energy and made short pauses longer: `delay(20)` took 28 milliseconds, and in energy saving mode up to 170.
- **Linux:** the simulator finds the libraries now. In 0.1.0 a sketch with a library did not compile there.
- New: `Ticker`, a clock that works beside `loop()`.
- New: `isDigit()`, `isSpace()` and the other questions about one character.
- **Router without internet:** a connection now fails after seven seconds, about as long as on a real board. In 0.1.0 it failed at once, so a sketch looked faster than it is.
- The names from `secrets/arduino_secrets.h` work without an `#include` line, as in Arduino Cloud. If a name is missing there, the message says which line to add.
- For developers: the tests have a small stand-in for Arduino Cloud (`test/cloud.mjs`), so cloud sketches are tested without a key. `npm run check-cloud` tries a login at the real server with your own key.
- A comment over several lines has one color in the editor.
- Selected code can still be read. The blue mark covered it.
- A warning of the compiler also appears when you start the same sketch a second time.
- The page shows compiler warnings only for your own lines, not for the inside of a library.
- Two sketches that start at the same time compile the files of a library only once. On Linux, one of them could read a file that was not complete yet.
- `{ r, g, b }` with `int` variables for a list of small numbers is a warning, as on the real board. On Windows and on a Mac it was an error.
- Questions for the time (NTP) get the clock of your computer. In a network that blocks time servers, a sketch with Arduino Cloud never got further than "could not get valid time".

## 0.1.0 (26 December 2026)

First working version: board, 12 parts, Serial Monitor, Wi-Fi, encrypted connections, saved settings, watchdog, 14 examples. Tested on a Mac with an Apple chip. The code for Windows and Linux is written, but not tested.
