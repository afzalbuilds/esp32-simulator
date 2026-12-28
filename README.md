# Tuts ESP32 Simulator

Runs Arduino sketches for the ESP32 on your own computer. You see the board, the wires and the parts in your browser. No hardware and no account needed.

![A watering project: soil sensor, relay and pump](docs/screenshot.png)

- Write a sketch, press **Start**, and watch the parts react.
- Use the mouse: press buttons, move sliders, warm up the temperature sensor.
- Wi-Fi works. The sketch uses the internet connection of your computer, with real encryption.
- It finds typical mistakes: a missing resistor, a missing `pinMode`, a wrong Serial speed.
- Works with unmodified Arduino libraries, such as the DHT sensor library and ArduinoMqttClient.

This is an early version. Please read [what it cannot do](docs/LIMITS.md).

## Install and start

You need [Node.js](https://nodejs.org) 22 or newer and a C++ compiler. On Windows, these two commands install both:

```powershell
winget install -e --id OpenJS.NodeJS.LTS
winget install -e --id MartinStorsjo.LLVM-MinGW.UCRT
```

Then open a new terminal in this folder and run:

```bash
node simulator.mjs
```

Your browser opens the simulator. Stop it with `Ctrl+C` in the terminal.

- **[Install, step by step](docs/INSTALL.md)**: Windows, Mac and Linux, update, remove, usual errors
- **[Use it](docs/USE.md)**: first sketch, own circuit, libraries, keys, Arduino Cloud, two boards

| System | State |
|---|---|
| Mac with an Apple chip | Tested. The simulator is made and used on such a Mac |
| Windows 11, Ubuntu 24.04 and 26.04, Mac with an Intel chip | All tests pass on [GitHub's computers](https://github.com/afzalbuilds/tuts-esp32-simulator/actions/workflows/test.yml). Nobody has used it on a normal computer with these systems yet |
| Windows 10, other Linux systems | **Not tested yet** |

## The examples

| Example | Shows |
|---|---|
| Blink | `digitalWrite`, the first sketch |
| Button and light | Digital input with pull-up |
| Slider and brightness | `analogRead` and `analogWrite` |
| Serial Monitor | Text from and to the board, wrong speed |
| RGB light | Mixing colors |
| Temperature and humidity | The DHT22 sensor with its real library |
| Relay and fan | A motor with its own power supply |
| Motion alarm | Motion sensor, buzzer, no `delay()` |
| Watering a plant | Soil sensor, pump, safety time |
| Wi-Fi | Connect, signal strength, reconnect |
| Encrypted login (is refused) | A real encrypted connection with an invented key |
| Settings that stay | `Preferences`, restart, reason of the restart |
| Watchdog | Restart when the sketch hangs |
| Arduino Cloud | A sketch in the form that Arduino Cloud makes |

All parts are listed in [docs/PARTS.md](docs/PARTS.md).

## Is it safe?

The simulator compiles sketches and runs them as normal programs on your computer. **Run only sketches that you trust**, as with any other program. The page can be opened only from your own computer.

## Tests

```bash
npm test
```

This builds every example, presses the buttons, moves the sliders and checks the result. If Chrome is installed, it also tries the page with a real mouse, in a Chrome that you do not see. `npm test -- --offline` skips the tests that need the internet. `npm run check-real` compiles the examples with the official ESP32 tools, to be sure that they also fit a real board.

## Help to make it better

See [CONTRIBUTING.md](CONTRIBUTING.md). [DECISION.md](DECISION.md) explains why the simulator is built this way.

## License

[MIT](LICENSE). You may use it for free, also in paid courses and videos. The Arduino libraries have their own licenses, see [THIRD-PARTY.md](THIRD-PARTY.md).

This project is not made or supported by Arduino or Espressif. Arduino® is a trademark of Arduino SA. ESP32 is a trademark of Espressif Systems.
