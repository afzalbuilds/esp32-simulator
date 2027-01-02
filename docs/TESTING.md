# Test your own projects

A test does by itself what you would do by hand: it starts the board, presses a button, sets a sensor, and looks at the result. You write it once. After that, one command shows if everything still works.

You can also **break things on purpose**: a sensor gives no answer, the Wi-Fi goes away, the battery is weak. On a real board that is hard to try.

- [Your first test](#your-first-test)
- [All steps](#all-steps)
- [Break things on purpose](#break-things-on-purpose)
- [The command](#the-command)
- [With the real firmware](#with-the-real-firmware)
- [On GitHub, after every change](#on-github-after-every-change)
- [Other systems, with Docker](#other-systems-with-docker)
- [Keys](#keys)
- [What a test cannot tell you](#what-a-test-cannot-tell-you)

## Your first test

A project is a folder with these files:

| File | What is in it |
|---|---|
| `my-lamp.ino` | The sketch. The name does not matter, and there can be more files with `.ino`, `.h` and `.cpp` |
| `circuit.json` | The parts and the wires. Without this file there is only the board |
| `test.json` | The test |

You do not write `circuit.json` by hand. Draw the circuit in the page, press **Save**, and take the file from the folder `projects`. Or press **…**, then **Download as a ZIP file**: the file is in there, too.

This `test.json` tests a button that switches a light:

```json
{
  "steps": [
    { "wait": "Ready" },
    { "press": "button1.pressed" },
    { "wait": "On" },
    { "part": "led1.light", "above": 0.5 }
  ]
}
```

`button1` and `led1` are the names of the parts in `circuit.json`. Now run it, in the folder of the simulator:

```bash
node simulator.mjs --test path/to/my-lamp
```

```text
ok      my-lamp (4 steps, 2.8 s)

1 of 1 tests passed.
```

When something is wrong, you see the step, the reason, and the last lines of the Serial Monitor.

### Several tests in one project

Each test gets a name. Each one starts with a new board: the flash memory and the memory card are empty.

```json
{
  "tests": [
    { "name": "the button works", "steps": [{ "wait": "Ready" }, { "press": "button1.pressed" }, { "wait": "On" }] },
    { "name": "the sensor is broken", "steps": [{ "break": "dht1" }, { "wait": "no answer", "within": 8000 }] }
  ]
}
```

### On another board

A test uses the board of the project. With `"model"`, it takes [another one](BOARDS.md), and the wires go to the pins of that board. So one sketch can be tested on several boards:

```json
{
  "tests": [
    { "name": "on the DevKit", "steps": [{ "wait": "Ready" }] },
    { "name": "on the small board", "model": "XIAO ESP32C3", "steps": [{ "wait": "Ready" }] }
  ]
}
```

The sketch must know the pins of both boards. The page shows them when you change the board there. In the sketch, `#if CONFIG_IDF_TARGET_ESP32C3` is only true for the chip ESP32-C3:

```cpp
#if CONFIG_IDF_TARGET_ESP32C3
const int BUTTON = D3;
#else
const int BUTTON = 18;
#endif
```

### Two boards with two projects

`"others"` names more projects. Each one runs on a board of its own, and its folder must be next to the folder of this project. Board 1 is this project. A step for another board says so with `"board"`:

```json
{
  "others": ["my-display"],
  "steps": [
    { "set": "sensor1.celsius", "to": 30 },
    { "board": 2, "wait": "30.0 C", "within": 8000 }
  ]
}
```

`"boards": 2` starts the same project two times. A test can have four boards.

### Servers of the internet

`"answers"` puts a small server on your computer in the place of a real one. So your test needs no internet, and it gets the same answer every time. The sketch does not change.

```json
{
  "answers": {
    "api.example.com:80": { "text": "{\"celsius\": 21}" },
    "broker.example.com:1883": { "mqtt": true }
  },
  "steps": [
    { "mqtt": "my-plant/soil", "has": "60", "within": 10000 },
    { "publish": "my-plant/limit", "text": "50" }
  ]
}
```

The broker for MQTT is simple: version 3.1.1, without encryption, without user names, and QoS 0 or 1.

## All steps

The steps run one after the other. When a step fails, the test ends. A step waits until it is true: for a text at most 4 seconds, for a value 0.4 seconds. `"within": 10000` makes that longer. All times are in milliseconds.

**Look and wait**

| Step | What it does |
|---|---|
| `{ "wait": "Ready" }` | Waits for this text in the Serial Monitor. It looks only at text that came after the last text it found |
| `{ "never": "Error", "for": 2000 }` | This text must not come in the next 2 seconds |
| `{ "part": "led1.light", "above": 0.5 }` | A value of a part. Also `"below"` and `"is"` |
| `{ "pin": "D4", "is": "high" }` | A pin of the board: `high`, `low`, `pwm` or `float` |
| `{ "lit": "oled1", "area": [0, 0, 128, 16], "above": 20 }` | How many points of a display are on in this area |
| `{ "pixel": "tft1", "at": [10, 20], "is": "#ff0000" }` | The color of one point |
| `{ "pixel": "board", "at": [11, 0], "is": true }` | One light of the matrix of the Arduino Uno R4 WiFi: `true` is on. `lit` works with `board`, too |
| `{ "colors": "strip1", "led": 0, "is": "#00ff00" }` | The color of one light of a strip |
| `{ "file": "littlefs/log.txt", "has": "start" }` | A file in the flash memory or on a memory card (`sd-card1/log.csv`) |
| `{ "visit": "/led?on=1", "has": "The light is on" }` | Opens a web page of the board. Also with `"form": { … }` or `"status": 404`. `"upload": { "name": "a.txt", "field": "file", "text": "hello" }` sends a file. With `"firmware": true` instead of `"text"`, the file is the program of this project, for a sketch that uses `Update` |
| `{ "mqtt": "plant/soil", "has": "60" }` | A message that came to the broker of the test, see [above](#servers-of-the-internet). `+` and `#` work as in MQTT |
| `{ "socket": "/ws", "send": "on", "has": "ok" }` | Opens a WebSocket of the board |
| `{ "hint": "INPUT_PULLUP" }` | A hint of the simulator, as in the yellow bar of the page |
| `{ "pause": 500 }` | Just waits. On a busy computer it takes a little longer, so that the sketch gets its time |

**Do something**

| Step | What it does |
|---|---|
| `{ "press": "button1.pressed", "for": 300 }` | Presses a button and lets it go again. For a keypad: `{ "press": "pad1.key", "to": "5" }`. For a touch display: `{ "press": "tft1.finger", "to": "120 160" }`, the point as with `setRotation(0)`. Several presses in a row are fine: between two presses of the same part there are 150 ms, as with a hand |
| `{ "set": "dht1.celsius", "to": 30 }` | Sets a value of a part, like the slider in the page |
| `{ "pulse": "pir1.motion" }` | Starts something that ends by itself, such as a movement |
| `{ "type": "on\n" }` | Writes into the Serial Monitor |
| `{ "phone": { "what": "connect", "kind": "ble" } }` | Uses the phone. The examples `43-bluetooth-serial` and `44-bluetooth-le` show more |
| `{ "phone": { "what": "join" } }` | The phone joins the own Wi-Fi of the board, and looks for a page that opens by itself. The next step can be `{ "phone": "so the phone opened it" }` |
| `{ "computer": { "text": "Hello\n" } }` | What a board with an ESP32-S3 did as [USB keyboard or mouse](BOARDS.md#a-usb-keyboard-or-mouse). Also `keys` (the last ones), `held`, `lights`, `pointer`, `volume`, `mute`, `plays`, `device`. The example `100-usb-keyboard` shows more |
| `{ "computer": { "do": "lock", "key": "caps" } }` | Somebody presses Caps Lock on the computer. Also `num`, `scroll`, and `"do": "clear"` |
| `{ "phone": { "what": "open", "value": "http://lamp.local" } }` | Writes an address into the browser of the phone. To read a page, use `visit` |
| `{ "ota": true, "password": "secret" }` | Sends the program of this project over Wi-Fi to the board, for a sketch with `ArduinoOTA`. Without a password in the sketch, leave it out. With `"has": "The password is wrong"`, this error must come |
| `{ "publish": "plant/limit", "text": "50" }` | Somebody else sends this message. The step waits until a board has subscribed. With `"keep": true`, the broker keeps the message for later (retain) |
| `{ "restart": true }` | Presses the EN button |
| `{ "erase": true }` | Stops the board and deletes its flash memory. `{ "run": true }` starts it again |
| `{ "router": { "on": false } }` | Changes the router. Also `"internet"`, `"ssid"`, `"password"`, `"rssi"` |
| `{ "cut": "led1.anode" }` | Takes the wires off a pin until the end of the test. `restart` and `run` do not put them back |
| `{ "baud": 9600 }` | Changes the speed of the Serial Monitor. At the start it is the speed in the sketch |

The parts on a board have the name of the board in front. On the Cheap Yellow Display, they are `board-display`, `board-light` and `board-card`: `{ "set": "board-light.light", "to": 0 }` makes the room dark.

The examples have a `test.json` for every part of the simulator. They are a good place to copy from.

## Break things on purpose

`break` makes a fault, and `repair` ends it. The best question for a test is: *what does my sketch do now, and does it go on when the fault is over?*

```json
{ "steps": [
  { "wait": "21.0 C" },
  { "break": "dht1" },
  { "wait": "Sensor: no answer", "within": 8000 },
  { "repair": "dht1" },
  { "wait": "it answers again", "within": 8000 }
] }
```

| What | `"how"` | What happens |
|---|---|---|
| A part, for example `"dht1"` | `"silent"` (usual) | It gives no answer, as when all its wires are off |
| | `"loose"` | A loose contact: it goes away and comes back, every second or so |
| | `"stuck"` | Its values do not change any more |
| | `"noisy"` | Its values jump. `"by": 3` means: up to 3 more or less |
| `"wifi"` | `"off"` (usual) | The router is gone |
| | `"drops"` | Gone for 2 seconds, there for 5 seconds, again and again |
| | `"no internet"` | The Wi-Fi is there, but the internet is not |
| | `"slow"` | Answers from the internet come late. `"by": 5000` means 5 seconds. Usual: 2 seconds |
| `"power"` | `"dip"` (usual) | The voltage falls for a moment, and the board restarts. `esp_reset_reason()` says `ESP_RST_BROWNOUT` |
| | `"low"` | A weak battery: less voltage at all pins. `"by": 2.6` sets the volts. Usual: 2.8 |

- `{ "break": "wifi", "for": 3000 }` repairs itself after 3 seconds. The next step comes after that.
- `{ "repair": "all" }` ends all faults.
- The faults always come in the same rhythm. So a test that passed once also passes the next time.

**In the page** you find the same faults: click on a part and choose a **Fault**. For the voltage, the Wi-Fi and the parts on the board, for example its display, click on the board and open **Faults**.

The example **When things break** (`51-when-things-break`) shows a sketch that lives through a broken sensor, a lost Wi-Fi and a weak battery, with three tests.

## The command

```bash
node simulator.mjs --test folder another/folder
```

- A folder can have many projects. Every folder in it with a `test.json` is tested, up to 6 levels deep.
- The name of a project in the page works too, for example `--test my-lamp`. Without a name, all projects of the page are tested.
- Your files stay as they are. The board of a test has a memory of its own.

| Option | What it does |
|---|---|
| `--junit report.xml` | Writes a report in the JUnit form. Jenkins, GitLab and most other systems can read it |
| `--json report.json` | The same as JSON, also with the last text of the Serial Monitor |
| `--limit 300` | The most seconds for one test |
| `--patience 3` | All steps may wait 3 times longer. Good for a slow computer |
| `--real` | Tests [with the real firmware](#with-the-real-firmware) |

With `-` in place of a file name, the report goes to the output.

| The command ends with | That means |
|---|---|
| `0` | All tests passed |
| `1` | At least one test failed, or a sketch does not compile |
| `2` | Nothing was tested: a wrong folder, a wrong option, or `--real` on a computer that does not have this mode |

A sketch that needs a library tells you how to install it. In a script, install the libraries first. A text file with one name in each line works too, and `@2.1.4` chooses a version:

```bash
node simulator.mjs --install "DHT sensor library" "RTClib@2.1.4"
```

```bash
node simulator.mjs --install libraries.txt
```

## With the real firmware

```bash
node simulator.mjs --test my-lamp --real
```

This is [real hardware mode](REAL-HARDWARE.md): the same firmware that goes onto a real board runs on an emulated chip. It finds more: a sketch that needs too much memory, a crash with the text of the board, a task that forgets the watchdog. Get this mode once with the button **Real hardware** in the page, or with `node simulator.mjs --install real`. Another board than the ESP32 DevKit V1 [needs its name there](REAL-HARDWARE.md#switch-it-on).

It is slower. The first build of a project needs 10 to 40 seconds. So a test may take 600 seconds here, and all steps may wait 3 times longer.

**A project for an Arduino Uno or Nano is always tested like this,** with or without `--real`. There, the program is ready after a few seconds. If the package for these boards is missing, the test says so and does not run.

**And for a project for an Arduino Uno R4 or a Nano R4.** Their package is another one.

**The same is true for a project for a Raspberry Pi Pico board.** Its first build takes longer: on a busy Mac, one test sketch needed about 30 seconds.

Most tests work in both ways without a change. Is a value different on the chip? Then write it into the step, in `"real"`. With `"real": false`, this mode leaves the step out. With `"real": true`, only this mode does the step:

```json
{ "steps": [
  { "wait": "slider: 1.00 V", "real": { "wait": "slider: 0.9" } },
  { "part": "led1.light", "above": 0.5, "real": false },
  { "hint": "The sketch crashed in line 12", "real": true }
] }
```

Some faults look different there, because the real firmware has to notice them by itself:

| Fault | The usual way | With the real firmware |
|---|---|---|
| The router is gone (`"off"`) | The sketch hears it at once | The firmware waits for the router first. That needs about 8 seconds. The usual 4 seconds of a step are 12 seconds here, so they are enough |
| `"drops"` | The connection is lost when the router goes | 2 seconds are too short for the firmware to notice. But the router has forgotten the board, and tells it so when it is back. Then the board connects again |
| `"dip"` | The Serial Monitor says that the voltage was too low | It shows the real text, `Brownout detector was triggered`. When the board sleeps, or when the sketch has switched this detector off, `esp_reset_reason()` says `ESP_RST_POWERON` |

## On GitHub, after every change

Write this into the file `.github/workflows/esp32.yml` of your repository. GitHub then tests your sketches after every push:

```yaml
name: ESP32
on: [push, pull_request]
permissions:
  contents: read

jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v7
      - uses: afzalbuilds/tuts-simulator@main
        with:
          path: sketches
          libraries: |
            DHT sensor library
            RTClib@2.1.4
      - uses: actions/upload-artifact@v7
        if: always()
        with:
          name: esp32-report
          path: esp32-report.xml
```

A failed test shows up as a red cross. A mistake in a sketch is marked at its line in the pull request, and the page of the run has a table with all tests.

`@main` always takes the newest simulator. Write a version from the [list of releases](https://github.com/afzalbuilds/tuts-simulator/releases) in its place, if nothing should change by itself.

| Input | What it is | Without it |
|---|---|---|
| `path` | Folders with projects, one in each line | The whole repository |
| `libraries` | Libraries, one in each line, or a text file with them | None |
| `report` | The file for the JUnit report | `esp32-report.xml` |
| `limit` | The most seconds for one test | 300 |
| `patience` | How many times longer the steps may wait | 3 |

It is made for `ubuntu-latest` and `macos-latest`. With Windows it was not tried. It tests in the usual way, not with the real firmware.

## Other systems, with Docker

The image has everything in it, also the libraries of the examples. This tests all projects in the folder where you are, and writes `report.xml`:

```bash
docker run --rm -v "$PWD":/work:ro mafzal9/tuts-simulator node simulator.mjs --test /work --junit - > report.xml
```

GitLab, in the file `.gitlab-ci.yml`:

```yaml
esp32:
  image:
    name: mafzal9/tuts-simulator
    entrypoint: [""]
  script:
    - node /app/simulator.mjs --test . --junit report.xml --patience 3
  artifacts:
    when: always
    reports:
      junit: report.xml
```

## Keys

A test needs no real keys. `#include "arduino_secrets.h"` works without a file of yours: `SECRET_SSID` and `SECRET_OPTIONAL_PASS` are then the simulated router.

- **Do not put a file with real keys into your repository.**
- Your own keys from `secrets/` are never in the output or in a report. You see `••••••••` in their place. This protects you from accidents. A sketch that wants to show a key can still do it, for example backwards.
- **On GitHub, a test can run a sketch from a stranger's pull request.** With `on: pull_request`, as above, GitHub gives such a run no keys. Do not use `pull_request_target` for this.

## What a test cannot tell you

- **It is not the real board.** A project that passes here should still be tried on real hardware. [LIMITS.md](LIMITS.md) has the details. The option `--real` comes closer.
- **The voltage is simple here.** With `low`, the pins and the parts get less voltage. The simulator does not know at which voltage a certain sensor stops, and the board itself goes on. A real board can restart by itself long before that.
- `slow` holds back the answers of the internet. The network at home, UDP and the web page of the board stay fast.
- Examples that need Arduino Cloud cannot be tested with this command.

### What was tried

| Where | Result |
|---|---|
| Mac with an Apple chip, December 2026 | The command, all faults, both reports, also with `--real` |
| Linux, in the Docker image | The same, and both ways to use Docker from above |
| The GitHub Action | Runs on GitHub with `ubuntu-latest`, after every change of the simulator: with good projects, and with a sketch that has a mistake. **Not tried yet:** `macos-latest`, and the repository of somebody else |
| GitLab, Jenkins | **Not tested yet** |
| Windows, Ubuntu, Mac with an Intel chip | The automatic tests of the command and of all faults pass on GitHub's computers, in the usual way. Nobody has used them on a normal computer with these systems yet |
