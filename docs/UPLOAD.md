# Upload from the Arduino IDE: the port of the board

When the simulator runs the [real program](REAL-HARDWARE.md) of a board, the simulated board can have a **port**, like a real board on a USB cable. The Arduino IDE finds it in its list of boards. It uploads your sketch, and its Serial Monitor shows what the board prints. You need no driver.

![The window "Port of the board" in the simulator](port.png)

**These boards have a port:** the ESP32 DevKit V1, the Arduino Uno R3, the Nano, the Uno R4 WiFi, the Uno R4 Minima, the Nano R4, and the Raspberry Pi Pico, Pico W, Pico 2 and Pico 2 W. With another board, for example an ESP32-S3, the button **Port** is not there.

Do you write your sketches in Arduino Cloud? Then you do not need the port: go to [With Arduino Cloud](#with-arduino-cloud).

The port is off until you switch it on. It is good for you when

- you like to write your sketches in the Arduino IDE, and want to try them without a board,
- you have a file that is already compiled (`.bin`), and want to see what it does,
- you want to learn how an upload works before your board arrives.

## Switch it on

1. With the ESP32 DevKit V1, press **Real hardware** at the top of the page. The first time, it needs [a download](REAL-HARDWARE.md#switch-it-on). The other boards always run the real program, so there is nothing to press.
2. Press the button **Port** next to it.
3. Switch on **The port is on**. Now the board has an address, for example `rfc2217://127.0.0.1:8090`.

You do not need to press **Start**. An upload starts the board.

## With the Arduino IDE

You need the Arduino IDE 2, and in it the official package for your board. It is the same one as for a real board. You find it under **Tools > Board > Boards Manager**:

| Board | Package | Its name in the simulator's board package |
|---|---|---|
| ESP32 DevKit V1 | **esp32** by Espressif Systems, version 3 | `esp32:devkit-v1` |
| Arduino Uno R3, Nano | **Arduino AVR Boards** by Arduino, version 1.8 | `avr:uno-r3`, `avr:nano` |
| Arduino Uno R4 WiFi, Uno R4 Minima, Nano R4 | **Arduino UNO R4 Boards** by Arduino, version 1.6 or newer | `renesas_uno:uno-r4-wifi`, `renesas_uno:uno-r4-minima`, `renesas_uno:nano-r4` |
| Raspberry Pi Pico, Pico W, Pico 2, Pico 2 W | **Raspberry Pi Pico/RP2040/RP2350** by Earle F. Philhower, version 6. [It needs one more address](BOARDS.md#the-pico-boards-in-the-arduino-ide) | `rp2040:pico`, `rp2040:pico-w`, `rp2040:pico-2`, `rp2040:pico-2-w` |

**Only once:**

1. In the window **Port of the board**, press **Add it to the Arduino IDE**. The simulator writes a small board package into your Arduino folder. It is not a driver, and it changes nothing in the official packages.
2. Close the Arduino IDE, and open it again.

Did you install one more package later? Then press **Remove it from the Arduino IDE** and **Add it to the Arduino IDE** again, so that its boards appear, too.

**For every sketch:**

1. Open a project in the simulator that has the right parts and wires. An upload only brings the sketch, not the circuit.
2. Open the list of boards at the top of the Arduino IDE. Choose the board of your project with the word **(simulated)**, for example **ESP32 DevKit V1 (simulated)** or **Arduino Uno R3 (simulated)**.
3. Press **Upload**.

The page shows **Upload…**, and then the board runs your sketch. On a Mac with an M1 Pro chip, a small sketch needs about 3 seconds, and a big one with Wi-Fi and Arduino Cloud about 11 seconds. The other boards need less than a second. The compiler needs its time before that, as always.

Good to know:

- **Wi-Fi:** the board only sees the simulated router. Write its name `Simulator-WiFi` and its password `12345678` into your sketch.
- **Serial Monitor:** the one in the Arduino IDE and the one in the page show the same text. In the Arduino IDE, choose the speed of your sketch. With a wrong speed you see strange signs, as with a real board.
- **Your sketch in the page** does not change. Press **Start** there, and the board gets it back. **EN** and **Restart** start the uploaded sketch again.
- **A sketch for another board** does not get in: the upload says for which board it was built, and which board the simulator shows.
- **The menus under Tools** are those of the official package, for example the **Flash Size** of a Pico.
- **Several windows:** each window of the simulator is its own board and has its own port. The Arduino IDE shows the address below the name of the board. The window **Port of the board** shows the same address.
- To get rid of the board package, press **Remove it from the Arduino IDE** in the same window.

## With arduino-cli

It uses the same board package, so first press **Add it to the Arduino IDE**. Then:

```bash
arduino-cli board list
```

```bash
arduino-cli compile --upload --fqbn tuts-esp32-simulator:esp32:devkit-v1 --port rfc2217://127.0.0.1:8090 my-sketch
```

```bash
arduino-cli monitor --port rfc2217://127.0.0.1:8090 --config baudrate=115200
```

For another board, take its name from [the table above](#with-the-arduino-ide), for example `tuts-esp32-simulator:avr:uno-r3`.

Does arduino-cli not know the board? Then it uses another Arduino folder than the Arduino IDE. This command shows which one:

```bash
arduino-cli config get directories.user
```

The board package is in the folder `hardware/tuts-esp32-simulator` in the Arduino folder of the Arduino IDE.

## With esptool, and with a compiled file

This works only with the ESP32 DevKit V1. The other boards do not have their start program here, so `avrdude`, `picotool`, `bossac` and `dfu-util` cannot talk to them.

[esptool](https://docs.espressif.com/projects/esptool/en/latest/esp32/) is the upload program of Espressif. The version for Python knows the address of the port. You do not need the board package for it.

In the Arduino IDE, **Sketch > Export Compiled Binary** makes the compiled files. The one with `merged` in its name has everything in it:

```bash
esptool.py --chip esp32 --port rfc2217://127.0.0.1:8090 --baud 460800 write_flash 0x0 my-sketch.ino.merged.bin
```

This writes the complete flash memory. The files and settings that were on the board are gone then, as on a real board. Your project folder stays as it is.

- We tested version 3.0. In newer versions, the commands have slightly other names.
- Do not choose a speed above 460800. The chip can lose data then.
- The esptool inside of the ESP32 package 3.3.7 of the Arduino IDE cannot do this. It is a packed program without these addresses.

Other programs work too, when they know addresses that begin with `rfc2217://`. We have not tested any others, and also not PlatformIO.

## With Arduino Cloud

Arduino Cloud can send a sketch to a board **over the air**, that means over Wi-Fi. The simulated board gets it like a real one. You need no port, no cable, and no program of Arduino on your computer.

You need:

- [real hardware mode](REAL-HARDWARE.md),
- a device of its own for the simulated board in Arduino Cloud, with the type **DOIT ESP32 DEVKIT V1**,
- a plan of Arduino Cloud with updates over the air. They are [not included in the free plan](https://docs.arduino.cc/arduino-cloud/spaces-plans-account/plans-limits-quotas/).

**Only once: bring the board online.** Arduino Cloud can only reach a board that is online. A real board gets its first sketch over the USB cable. The simulated board gets it from the page.

1. In Arduino Cloud, open your Thing, and there its device. Press **Change Network**. The name of the Wi-Fi is `Simulator-WiFi`, and the password is `12345678`. Type your secret key there, too. Arduino Cloud puts these three into every sketch that it sends, and the simulated board cannot see your own Wi-Fi.
2. [Copy the sketch from Arduino Cloud into the page](USE.md#a-sketch-from-arduino-cloud).
3. Press **Real hardware**, then **Start**. Wait for `Connected to Arduino IoT Cloud` in the Serial Monitor.

**For every change:**

1. Change your sketch in Arduino Cloud.
2. Next to the two round buttons is a small switch with a USB plug and a cloud. Choose the **cloud**. You see this switch only while the board is online. Look at it before every upload, because it can be back at the USB plug.
3. Press the button with the arrow. Arduino Cloud compiles the sketch and sends it, and the board restarts with it. In our tests, the board was online again after one to one and a half minutes.

Good to know:

- **Your sketch in the page** does not change. After **EN** and **Restart**, the board still has the sketch from Arduino Cloud. Press **Start**, and it gets the one from the page back.
- **`Over-The-Air upload pending...`** in Arduino Cloud means: the board runs in the usual way, and not in real hardware mode. There it cannot get an update. In our tests, a waiting update also did not come later. Press the **×** next to **Pending...**, press **Real hardware**, then **Start**, wait until the board is online, and upload again.
- **Arduino Cloud compiles with an older ESP32 package** than the simulator: 2.0.17 in our tests, and 3.3.7 here. A few functions have other names there. For example, Arduino Cloud has `ledcSetup` and `ledcAttachPin`, where the simulator has `ledcAttach`. `analogWrite` works with both.
- The board needs a **Partition Scheme** with two places for a sketch. **No OTA** and **Huge APP** have only one.

**Over the USB cable, with the Arduino Cloud Agent, it does not work.** The agent is a small program on your computer, and it only shows devices that are really on USB. The simulated board is not one. To look like one, it would need a driver deep inside of your system. On a Mac, Apple has to allow such a driver. We tried agent 1.7.0 on a Mac, with different kinds of ports.

## Is it safe?

- The port is only open inside of your computer (`127.0.0.1`). Other computers cannot reach it. Web pages cannot use it either: the port answers only to a program that speaks its language from the first sign on.
- Every program on your computer can use the port while it is on, as with a real board on a cable. Only one program at a time.
- An uploaded sketch runs on the emulated chip. It can use your internet connection, as every sketch here. So upload only what you trust.
- **Keys:** the simulator puts stars over the keys that it knows, the ones in your folder `secrets`. An uploaded sketch can have other keys in it. The simulator does not know them, so it cannot cover them. And a program that reads the flash memory through the port sees everything in it, as on a real board.

## What was tested

| | Mac with an Apple chip | Windows, Linux, Mac with an Intel chip |
|---|---|---|
| Our automatic tests: the port, an upload, the Serial Monitor, and the small programs that the Arduino IDE starts for them | Pass | Pass on [GitHub's computers](https://github.com/afzalbuilds/tuts-simulator/actions) |
| Arduino IDE 2.3.8: find the board, upload, Serial Monitor | Works | **Not tested yet** |
| arduino-cli 1.4.1: the same | Works | **Not tested yet** |
| arduino-cli 1.4.1 with the nine Arduino and Raspberry Pi Pico boards: find the board, upload | Works | **Not tested yet** |
| The window of the Arduino IDE with these nine boards | **Not tested yet** | **Not tested yet** |
| esptool 3.0 for Python | Works | **Not tested yet** |
| Arduino Cloud, over the air | Works | **Not tested yet** |

With **Docker**, there is no port. The board is inside of the container, and programs on your computer cannot reach it there. Updates from Arduino Cloud need no port, but nobody has tried them with Docker yet.

## If it does not work

| You see | Do this |
|---|---|
| The Arduino IDE does not show the board | Is the port on? Have you closed and opened the Arduino IDE after **Add it to the Arduino IDE**? |
| "Your Arduino IDE does not have the …" | Install this package in the Arduino IDE: **Tools > Board > Boards Manager**. [The table above](#with-the-arduino-ide) has the names |
| "This sketch was built for the board …" | The page shows another board than the one that you chose in the Arduino IDE |
| "The port of the simulated board is closed" | Start the simulator, and switch on the port |
| "Another program uses the port of the board" | Close the Serial Monitor of the other program |
| "… is not a simulated board" | You chose the port of a real board together with the simulated one. Choose the simulated board in the list again |
| The page says **Waiting** | An upload has stopped in the middle, so the board waits for the next one. Upload again, or press **EN** |
| The sketch runs, but no light goes on | Does the circuit in the page use the same pins as your sketch? |
| The sketch does not get into the Wi-Fi | Use the name and the password of the simulated router, see above |
| "All addresses for the port of a board … are in use" | Close other windows of the simulator |
| Arduino Cloud does not show the switch with the cloud | Is the board online? Does your plan have updates over the air? |
| Arduino Cloud says `Over-The-Air upload pending...` | The board does not run in real hardware mode, see [With Arduino Cloud](#with-arduino-cloud) |
| After an update from Arduino Cloud, the board does not get into the Wi-Fi | Press **Change Network** in Arduino Cloud. The name must be `Simulator-WiFi`. Then press **Start** in the page, wait until the board is online, and upload again |
| After an upload, the phone does not find the board, or a crash has no line number | The simulator does not know the inside of a sketch that it did not build. The sketch in the page has both |

## For developers

The port speaks [RFC 2217](https://www.rfc-editor.org/rfc/rfc2217.txt), a language for serial ports over a network. The lines DTR and RTS work as on a DevKit: they press **EN** and **BOOT**, so an upload program starts the chip by itself. The program in the ROM of the chip takes the upload. BREAK does nothing.

The Arduino and Raspberry Pi Pico boards get their sketch in another way than a real one: `upload.mjs` sends the finished program and its `.elf` file through the port, with two orders of our own, and the board starts with it. The real ways need a start program, or a USB drive, and the simulator has neither. DTR and RTS do nothing with these boards.

| File | What it does |
|---|---|
| `server/real/port.mjs` | The port |
| `server/real/platform.mjs` | Writes the board package. It has a folder for each official package on your computer, and takes the description of the boards from there |
| `server/ide/discovery.mjs`, `monitor.mjs`, `upload.mjs` | Three small programs for the Arduino IDE: find the board, show its text, upload |
| `server/ide/loader.mjs`, `program.mjs` | The upload for the ESP32, and the one for the other boards |

The first free number from 8090 to 8099 is the port. `SIMULATOR_PORTS=8200-8209` chooses other numbers.
