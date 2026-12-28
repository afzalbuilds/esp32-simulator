# Upload from the Arduino IDE: the port of the board

In [real hardware mode](REAL-HARDWARE.md), the simulated board can have a **port**, like a real board on a USB cable. The Arduino IDE finds it in its list of boards. It uploads your sketch, and its Serial Monitor shows what the board prints. You need no driver.

![The window "Port of the board" in the simulator](port.png)

**It works only with the ESP32 DevKit V1.** When your project has another board, the button **Port** is not there.

The port is off until you switch it on. It is good for you when

- you like to write your sketches in the Arduino IDE, and want to try them without a board,
- you have a file that is already compiled (`.bin`), and want to see what it does,
- you want to learn how an upload works before your board arrives.

## Switch it on

1. Switch on **Real hardware** at the top of the page. The first time, it needs [a download](REAL-HARDWARE.md#switch-it-on).
2. Press the button **Port** next to it.
3. Switch on **The port is on**. Now the board has an address, for example `rfc2217://127.0.0.1:8090`.

You do not need to press **Start**. An upload starts the board.

## With the Arduino IDE

You need the Arduino IDE 2 and in it the package **esp32 by Espressif Systems**, version 3.

**Only once:**

1. In the window **Port of the board**, press **Add it to the Arduino IDE**. The simulator writes a small board package into your Arduino folder. It is not a driver, and it changes nothing in the package of Espressif.
2. Close the Arduino IDE, and open it again.

**For every sketch:**

1. Open a project in the simulator that has the right parts and wires. An upload only brings the sketch, not the circuit.
2. Open the list of boards at the top of the Arduino IDE. Choose **ESP32 DevKit V1 (simulated)**.
3. Press **Upload**.

The page shows **Upload…**, and then the board runs your sketch. On a Mac with an M1 Pro chip, a small sketch needs about 3 seconds, and a big one with Wi-Fi and Arduino Cloud about 11 seconds. The compiler needs its time before that, as always.

Good to know:

- **Wi-Fi:** the board only sees the simulated router. Write its name `Simulator-WiFi` and its password `12345678` into your sketch.
- **Serial Monitor:** the one in the Arduino IDE and the one in the page show the same text. In the Arduino IDE, choose the speed of your sketch. With a wrong speed you see strange signs, as with a real board.
- **Your sketch in the page** does not change. Press **Start** there, and the board gets it back. **EN** and **Restart** start the uploaded sketch again.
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

Does arduino-cli not know the board? Then it uses another Arduino folder than the Arduino IDE. This command shows which one:

```bash
arduino-cli config get directories.user
```

The board package is in the folder `hardware/tuts-esp32-simulator` in the Arduino folder of the Arduino IDE.

## With esptool, and with a compiled file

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

## And Arduino Cloud?

Arduino Cloud has two ways to bring a sketch to a board.

**Over the USB cable, with the Arduino Cloud Agent: this does not work.** The agent is a small program on your computer, and it only shows devices that are really on USB. The simulated board is not one. To look like one, it would need a driver deep inside of your system. On a Mac, Apple has to allow such a driver. We tried agent 1.7.0 on a Mac, with different kinds of ports.

**Over Wi-Fi ("over the air"): the board can do it, but nobody has tried it with the real Arduino Cloud yet.** This way needs no cable, no agent and no port. The board logs in to Arduino Cloud, and Arduino Cloud sends it the new sketch. We tested the way of the update with a stand-in for Arduino Cloud on our own computer: the board loaded the new sketch, started it, and was online again. These updates are [not included in the free plan of Arduino Cloud](https://docs.arduino.cc/arduino-cloud/spaces-plans-account/plans-limits-quotas/).

What works for sure in both modes: [copy your sketch from Arduino Cloud into the page](USE.md#a-sketch-from-arduino-cloud).

## Is it safe?

- The port is only open inside of your computer (`127.0.0.1`). Other computers cannot reach it. Web pages cannot use it either: the port answers only to a program that speaks its language from the first sign on.
- Every program on your computer can use the port while it is on, as with a real board on a cable. Only one program at a time.
- An uploaded sketch runs on the emulated chip. It can use your internet connection, as every sketch here. So upload only what you trust.
- **Keys:** the simulator puts stars over the keys that it knows, the ones in your folder `secrets`. An uploaded sketch can have other keys in it. The simulator does not know them, so it cannot cover them. And a program that reads the flash memory through the port sees everything in it, as on a real board.

## What was tested

| | Mac with an Apple chip | Windows, Linux, Mac with an Intel chip |
|---|---|---|
| Arduino IDE 2.3.8: find the board, upload, Serial Monitor | Works | **Not tested yet** |
| arduino-cli 1.4.1: the same | Works | **Not tested yet** |
| esptool 3.0 for Python | Works | **Not tested yet** |
| Arduino Cloud over Wi-Fi | Only with a stand-in | **Not tested yet** |

With **Docker**, there is no port. The board is inside of the container, and programs on your computer cannot reach it there.

## If it does not work

| You see | Do this |
|---|---|
| The Arduino IDE does not show the board | Is the port on? Have you closed and opened the Arduino IDE after **Add it to the Arduino IDE**? |
| "Your Arduino IDE does not have the ESP32 package" | Install it in the Arduino IDE: **Tools > Board > Boards Manager**, `esp32` by Espressif Systems |
| "The port of the simulated board is closed" | Start the simulator, and switch on the port |
| "Another program uses the port of the board" | Close the Serial Monitor of the other program |
| "… is not a simulated board" | You chose the port of a real board together with the simulated one. Choose the simulated board in the list again |
| The page says **Waiting** | An upload has stopped in the middle, so the board waits for the next one. Upload again, or press **EN** |
| The sketch runs, but no light goes on | Does the circuit in the page use the same pins as your sketch? |
| The sketch does not get into the Wi-Fi | Use the name and the password of the simulated router, see above |
| "All addresses for the port of a board … are in use" | Close other windows of the simulator |
| After an upload, the phone does not find the board, or a crash has no line number | The simulator does not know the inside of a sketch that it did not build. The sketch in the page has both |

## For developers

The port speaks [RFC 2217](https://www.rfc-editor.org/rfc/rfc2217.txt), a language for serial ports over a network. The lines DTR and RTS work as on a DevKit: they press **EN** and **BOOT**, so an upload program starts the chip by itself. The program in the ROM of the chip takes the upload. BREAK does nothing.

| File | What it does |
|---|---|
| `server/real/port.mjs` | The port |
| `server/real/platform.mjs` | Writes the board package. It takes the description of the board from the ESP32 package on your computer |
| `server/ide/discovery.mjs`, `monitor.mjs`, `upload.mjs` | Three small programs for the Arduino IDE: find the board, show its text, upload |

The first free number from 8090 to 8099 is the port. `SIMULATOR_PORTS=8200-8209` chooses other numbers.
