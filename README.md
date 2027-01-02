# Tuts Simulator

**Free simulator for ESP32, Raspberry Pi Pico and Arduino.** Your sketches run on your own computer. You see the board, the wires and the parts in your browser. No hardware and no account needed.

![A door lock with a code: the sketch, a keypad, the board, a servo motor and the Serial Monitor](docs/screenshot.png)

- Write a sketch, press **Start**, and watch the parts react.
- **Twenty-two boards.** Thirteen with the chips ESP32, ESP32-C3, ESP32-S3 and ESP32-C6: the ESP32 DevKit V1, official boards of Espressif, the Arduino Nano ESP32, the Cheap Yellow Display with its touch display, the small SuperMini, and the XIAO boards. Two without Wi-Fi: the Arduino Uno R3 and the Arduino Nano. Three newer ones by Arduino: the Uno R4 WiFi, the Uno R4 Minima and the Nano R4. And four by Raspberry Pi: the Pico, Pico W, Pico 2 and Pico 2 W. Wi-Fi of the Uno R4 WiFi, the Pico W and the Pico 2 W works, their Bluetooth does not yet. [See them all](docs/BOARDS.md).
- **86 parts:** displays, motors, sensors, a speaker, a microphone, a keypad, a card reader, a radio for long distances, a memory card and more. **130 examples** show how to use them: 124 short ones for one topic each, and 6 bigger projects with a guide.
- Use the mouse: press buttons, move sliders, warm up the temperature sensor.
- **Wi-Fi works** on the boards with an ESP32. The sketch uses the internet connection of your computer, with real encryption. It can also make a web page that you open in your browser.
- **Bluetooth works** with a simulated phone in the page, and two boards can talk to each other.
- **Real hardware mode:** if you want, the same firmware that goes onto a real board runs on an emulated ESP32 chip. The boards of Arduino and the Pico boards always run the real program. [More about it](docs/REAL-HARDWARE.md).
- **Upload from the Arduino IDE:** the ESP32 DevKit V1, the Arduino boards and the Pico boards can have a port, like a board on a USB cable. Arduino Cloud can send sketches to it over the air. [How to do it](docs/UPLOAD.md).
- It finds typical mistakes: a missing resistor, a missing `pinMode`, a wrong Serial speed.
- It works with the real Arduino libraries, without changes. You install more of them in the page.
- **Test your projects with one command**, also on GitHub after every change. **Break things on purpose:** a silent sensor, a lost Wi-Fi, a weak battery.
- **AI agents can use it.** Claude Code, Codex, Cursor and others build a project, run it, press its buttons and correct their own mistakes.

This is an early version. Please read [what it cannot do](docs/LIMITS.md).

## Install and start

### With Docker: the easiest way

Everything is already in the box: the compiler, the libraries and all examples. You only need [Docker](https://www.docker.com/products/docker-desktop/). This is one line:

```bash
docker run -d --name tuts-simulator -p 127.0.0.1:8032:8032 -p 127.0.0.1:8080-8089:8080-8089 -v tuts-simulator:/data mafzal9/tuts-simulator
```

Then open <http://localhost:8032>. Stop it with `docker stop tuts-simulator`, start it again with `docker start tuts-simulator`.

**[Use the simulator with Docker](docs/DOCKER.md)** explains the command, updates, your keys, and usual errors.

### Without Docker

You need [Node.js](https://nodejs.org) 22 or newer and a C++ compiler. On Windows, these two commands install both:

```powershell
winget install -e --id OpenJS.NodeJS.LTS
winget install -e --id MartinStorsjo.LLVM-MinGW.UCRT
```

Then open a new terminal in this folder and run:

```bash
node simulator.mjs
```

Your browser opens the simulator. Stop it with `Ctrl+C` in the terminal. **[Install, step by step](docs/INSTALL.md)** has everything for Windows, Mac and Linux.

### And then

**[Use the simulator](docs/USE.md)**: first sketch, own circuit, Wi-Fi, Bluetooth, files, libraries, keys, Arduino Cloud, two boards.

**[Test your own projects](docs/TESTING.md)**: write a test, break a sensor or the Wi-Fi on purpose, and run everything on GitHub.

**[Use it with an AI agent](docs/MCP.md)**: how to connect Claude Code, Claude Desktop, Cursor, VS Code, Codex and others.

**[Real hardware mode](docs/REAL-HARDWARE.md)**: what it is, what it downloads, and what is different.

**[Upload from the Arduino IDE](docs/UPLOAD.md)**: the port of the board, also for arduino-cli and esptool, and updates over the air from Arduino Cloud.

| System | State |
|---|---|
| Mac with an Apple chip | Tested, with and without Docker. The simulator is made and used on such a Mac |
| Docker image, for Intel or AMD and for ARM | All tests pass in both kinds of the image |
| Windows 11, Ubuntu 24.04 and 26.04, Mac with an Intel chip | All tests pass on [GitHub's computers](https://github.com/afzalbuilds/tuts-simulator/actions/workflows/test.yml). Nobody has used it on a normal computer with these systems yet |
| Windows 10, other Linux systems | **Not tested yet** |
| [Real hardware mode](docs/REAL-HARDWARE.md) | The ESP32 DevKit V1 was compared with a real one, and tested on a Mac with an Apple chip, in the Docker image for ARM, and on [GitHub's computers](https://github.com/afzalbuilds/tuts-simulator/actions/workflows/real.yml) with Windows, Linux and both kinds of Mac. Nobody has used it on a normal computer with these systems yet. The other ESP32 boards pass their tests on the same Mac and on GitHub's computers, but nobody has compared them with real ones |
| The Arduino Uno R3, Nano, Uno R4 and Nano R4, and the Raspberry Pi Pico boards | Tested on a Mac with an Apple chip. All 28 of their examples also pass on [GitHub's computers](https://github.com/afzalbuilds/tuts-simulator/actions) with Windows, Ubuntu and both kinds of Mac, and in both kinds of the Docker image. Nobody has compared them with real boards |
| [Upload from the Arduino IDE](docs/UPLOAD.md) | With the ESP32 DevKit V1, the Arduino Uno and Nano boards, and the Raspberry Pi Pico boards. Tested on a Mac with an Apple chip, the boards without an ESP32 only with arduino-cli. On Windows, Linux and a Mac with an Intel chip, the automatic tests of the port pass on [GitHub's computers](https://github.com/afzalbuilds/tuts-simulator/actions), but nobody has tried the Arduino IDE there yet. Not possible with Docker |

## The examples

| Topic | Examples |
|---|---|
| First steps | Blink · Button and light · Slider and brightness · Serial Monitor · RGB light · Curves in the plotter |
| Displays and lights | OLED display · LCD with two wires (I2C) · LCD with many wires · Color display, joystick · Dimmer on a touch display · LED ring and rotary knob · Seven-segment counter · Digital clock · Clock with its own battery · LED matrix |
| Sound | Melody from a real speaker · Clap switch: microphone · Voice recorder |
| Sensors | Temperature and humidity · Two kinds of thermometers · Oven thermometer · Weather station · Is the air good? · Open the window? · How high am I? · Parking sensor · Laser ruler · Count people at a door · Street light · Gas alarm · Which way is up? · Kitchen scale · Touch lamp · Where am I? (GPS) · Door alarm · Do not touch · Soil probe with RS485 · Rain and water tank · Flame alarm · Magnet · Feel the heartbeat · Wave your hand · How much power? · Measure exactly |
| Motors and switches | Relay and fan · Robot car · Small robot · Motor with a chip · Line robot · Many servos, two pins · Stepper motors · Watering a plant · Motion alarm |
| Input | Door lock with a code · Door with a card · Remote control · More inputs with a chip · Eight more pins |
| Internet | Wi-Fi · Encrypted login (is refused) · Weather from the internet · Clock from the internet · A web page on the board · A network of its own · A name for the board · A page that opens by itself · A new program over Wi-Fi · One switch for all lamps · A sketch over Wi-Fi · Arduino Cloud |
| Bluetooth and two boards | Bluetooth Serial · Bluetooth LE thermometer · Two boards talk · Two boards with ESP-NOW · Messages with LoRa · How far does LoRa reach? · Two boards on a CAN bus · Ask a car (OBD-II) |
| Inside of the board | Settings that stay · Files on the board · Data logger · Deep sleep · Watchdog · Two tasks at once · When things break |
| **Complete projects with a guide** | Weather station with a page · Plant that waters itself · Door with card and code · Two rooms: sensor · Two rooms: display · Lamp that listens |
| Arduino Uno and Nano | Blink on an Arduino Uno · Button with an interrupt (Uno) · Turn the light up and down (Uno) · Servo motor (Uno) · LCD with two wires (Uno) · Temperature (Arduino Nano) · LED ring (Arduino Nano) · Remember a number (Arduino Nano) |
| Arduino Uno R4 and Nano R4 | Blink on an Arduino Uno R4 · Pictures on the light matrix (Uno R4 WiFi) · A real voltage (Uno R4) · A clock with a display (Uno R4) · A button for colors (Nano R4) · Parking sensor (Nano R4) · A thermometer of lights (Uno R4 WiFi) · Remember a number (Uno R4) · A web page switches the lights (Uno R4 WiFi) · Clock from the internet (Uno R4 WiFi) |
| Raspberry Pi Pico | Blink on a Raspberry Pi Pico · Turn the light up and down (Pico) · Count on an OLED display (Pico) · Two cores (Pico 2) · The temperature of the chip (Pico W) · A file that stays (Pico 2 W) · Parking sensor (Pico) · LED ring with a comet (Pico 2) · A web page switches the light (Pico W) · Internet clock (Pico 2 W) |
| Other boards | XIAO ESP32C3: doorbell · XIAO ESP32S3: touch lamp · USB keyboard and mouse · XIAO ESP32S3 Sense: logger · XIAO ESP32C6: weather display · ESP32-S3-DevKitC-1: RGB light · ESP32-C3 SuperMini: kitchen timer · ESP32-DevKitC V4: traffic lights · Arduino Nano ESP32: color mixer · Cheap Yellow Display: panel |

All parts are listed in [docs/PARTS.md](docs/PARTS.md), and all boards in [docs/BOARDS.md](docs/BOARDS.md).

## Is it safe?

The simulator compiles sketches and runs them as normal programs on your computer. **Run only sketches that you trust**, as with any other program. With Docker, the sketches run in a closed box and do not see the files of your computer. The page can be opened only from your own computer. The [port of the board](docs/UPLOAD.md#is-it-safe) is off until you switch it on, and only programs on your own computer can use it. An [AI agent](docs/MCP.md#is-it-safe) that uses the simulator runs sketches in the same way.

## Tests

For your own projects, see [docs/TESTING.md](docs/TESTING.md). This tests the simulator itself:

```bash
npm test
```

It builds every example, presses the buttons, moves the sliders and checks the result. If Chrome is installed, it also tries the page with a real mouse, in a Chrome that you do not see. `npm test -- --offline` skips the tests that need the internet. `npm run check-real` compiles the examples with the official ESP32 tools, to be sure that they also fit a real board. `npm test -- --real` runs them all in [real hardware mode](docs/REAL-HARDWARE.md).

The tests need the libraries of the examples, and a few more. This command installs them:

```bash
node simulator.mjs --install examples tests
```

## Help to make it better

See [CONTRIBUTING.md](CONTRIBUTING.md). [DECISION.md](DECISION.md) explains why the simulator is built this way.

## License

[MIT](LICENSE). You may use it for free, also in paid courses and videos. The Arduino libraries have their own licenses, see [THIRD-PARTY.md](THIRD-PARTY.md).

This project is not made or supported by Arduino, Espressif, Raspberry Pi or Seeed Studio. Arduino® is a trademark of Arduino SA. ESP32 is a trademark of Espressif Systems. XIAO is the name of a family of boards by Seeed Studio. Raspberry Pi is a trademark of Raspberry Pi Ltd. We use these names only to say which board is meant.
