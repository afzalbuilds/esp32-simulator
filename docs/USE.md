# Use the simulator

First [install](INSTALL.md) it, or start it [with Docker](DOCKER.md). Then open the page in your browser.

The page has three areas: the **code** on the left, the **board with its parts** on the right, and below it an area with five tabs: **Serial Monitor**, **Plotter**, **Phone**, **Files** and **Libraries**. You can pull the upper edge of that area to make it bigger.

## Your first sketch

1. Press the button with the name of the project at the top, choose **Blink**, and press **Start**. The word **Building…** appears, then **Running**. The LED blinks.
2. Change `delay(1000)` to `delay(200)`. It is there two times, change both.
3. Press **Stop**, then **Start**. The LED blinks faster.

A change in the code works only after the next **Start**, as on a real board after the next upload.

If the sketch has an error, a red box below the code says what is wrong, and the line is marked. **Go to line** brings you there.

There are 130 examples. Press the button with the name of the project at the top to see them, with a picture of each circuit. Choose a topic on the left, or type a word, for example `servo`, or the name of your board. When an example is open, the line above the code says what to do with it.

Most examples are short and have one topic: a sensor, a display, a web page. The **Complete projects** join several of them to something that you can really use. They open with the tab **Guide**. It tells you what to try, which part goes to which pin, how the sketch works, and what to do when something does not work. The sketch is in the tab next to it. At the end, the guide names the short examples about its parts.

With **Save** you get your own copy of a project, also with its guide. The guide is the file `guide.md` in the folder of the project. You can write one for your own projects, too.

## Your own circuit

1. Press **Stop**. Press **Add part** and choose a part, for example **LED**. You can also type its name there. Or pull its picture into the circuit. Then drag it to its place. **Back to the sketch** shows your code again.
2. Add a **Resistor**. An LED needs one.
3. Draw a wire: press the mouse on a pin, move to another pin, and let go.
4. Click a part or a wire to change or remove it. Its settings appear beside the circuit, in a small window over the code. There you also see where each wire of a part goes.
5. Press **Start**.

The colors of the pins show what happens: red is HIGH, gray is LOW, orange is PWM or a pin that switches very fast. The page also tells you about typical mistakes, for example a missing resistor. All parts are in [PARTS.md](PARTS.md).

| To do this | Do that |
|---|---|
| Undo, and undo the undo | Ctrl+Z and Ctrl+Shift+Z |
| One more of the same part | Click the part, then Ctrl+D |
| Remove a part or a wire | Click it, then the Delete key |
| Make the drawing bigger or smaller | The buttons **+** and **−** above the circuit, or hold Ctrl and turn the mouse wheel. **100 %** shows everything |
| Move the whole drawing | Drag an empty place |
| Turn a board with a display | The button **Turn** on the board |
| Use a part without a mouse | Go to it with the Tab key, then use the arrow keys or the space bar |

On a Mac, use Command instead of Ctrl.

## Another board

The usual board is the ESP32 DevKit V1. Do you have another one, for example an ESP32-S3-DevKitC-1, an Arduino Nano ESP32, a Cheap Yellow Display, a SuperMini, a XIAO, an Arduino Uno R4 or a Raspberry Pi Pico? Press the button with the name of the board above the circuit, then **Choose another board**. The wires go to the right pins of the new board, and the page tells you which pins to write in your sketch now. Ctrl+Z brings the old board back.

[BOARDS.md](BOARDS.md) has the pins of all boards, helps you to [find out which one you have](BOARDS.md#which-one-do-i-have), and names the surprises that a sketch for another ESP32 can bring.

## Your own sketch

1. Choose an example that is close to your idea, for example **Blink**.
2. Press **Save** and give it a name, for example `my-lamp`. Now you work on your own copy, and the example stays as it is.
3. Click into the code, select everything (Ctrl+A, on a Mac Command+A) and paste your sketch. The main file is always called `sketch.ino` here.
4. Does your sketch have more files, for example `settings.h`? Press **+** next to the file names, type the name, and paste the text.
5. Press **Save** again and keep the name, or press Ctrl+S. **Nothing is saved automatically.**

Your projects are in the folder `projects`. When you press the button with the name of the project, they are under **My projects**.

The button **…** (More) next to **Save** has other functions:

- **Download as a ZIP file:** the sketch with its circuit, for example to send it to a friend. Your keys are not in it.
- **Open a ZIP or .ino file…:** a file that you got from somebody, or a sketch from the Arduino IDE.
- **Delete this project…**

## Serial Monitor and plotter

The **Speed** of the Serial Monitor must be the number in `Serial.begin()`. If not, you see strange signs, as with a real board.

The tab **Plotter** draws the numbers that your sketch prints. Every line with numbers is one step to the right. Give each number a name:

```cpp
Serial.printf("temperature:%.1f,humidity:%.0f\n", t, h);
```

Click a name to hide its curve. Move the mouse over the curves to read the numbers.

## Wi-Fi

The simulated board sees one router:

| | |
|---|---|
| Name | `Simulator-WiFi` |
| Password | `12345678` |

Use these two values in your sketch. Do not use the name and password of your own router. The internet connection behind it is the real one of your computer, so the sketch can reach real servers.

The Arduino Uno R4 WiFi, the Raspberry Pi Pico W and the Pico 2 W use the same router. What is different there: [the Uno R4 WiFi](BOARDS.md#wi-fi-of-the-uno-r4-wifi), [the two Pico boards](BOARDS.md#wi-fi-of-the-pico-w-and-the-pico-2-w).

Press **Wi-Fi** above the circuit. Switch off **Router** or **Internet**, or move **Signal**, to see what your sketch does in a bad network.

### A web page on the board

If the sketch makes a web server, the link **Open web page** appears above the circuit. Click it. This also works when the board makes its own network (access point).

The address is different from a real board: here it is `localhost` with a number between 8080 and 8089. A name such as `esp32.local` works in the tab **Phone**, but not in the browser of your computer.

### Two boards in one network

Open the simulator in two windows. Both boards see the same router, so one board can open a page of the other, with its address or with its name: see the example **A name for the board**. The first board has the address 192.168.4.20, the second one 192.168.4.21. In real hardware mode it is 192.168.1.20 and so on. All of this stays inside of the simulator.

A board can also say something to all boards at once, without knowing their addresses: see the example **One switch for all lamps**.

### A new sketch over Wi-Fi

A board on the roof or in a wall has no cable to your computer. It can get its next sketch over Wi-Fi. There are two usual ways, and both work here:

| Way | What you do here | On a real board |
|---|---|---|
| **The computer sends it.** The sketch uses `ArduinoOTA`. Example: **A sketch over Wi-Fi** | Change your sketch while the old one runs. Then **…**, **Send the sketch over Wi-Fi…**. Choose the board, and write the password if the sketch on the board has one | The Arduino IDE shows the board in its list of ports, with its name |
| **The board has a page for it.** The sketch uses `Update`. Example: **A new program over Wi-Fi** | **…**, **Save the program (.bin)**. Then open the web page of the board, choose the file and send it | In the Arduino IDE: **Sketch**, **Export Compiled Binary** |

**Boards without an ESP32:**

- **Raspberry Pi Pico W and Pico 2 W:** the first way works, with `ArduinoOTA`. Choose a **Flash Size** with room for files first, for example **FS: 1MB**.
- **Arduino Uno R4 WiFi:** the board loads the new sketch itself, with `#include <OTAUpdate.h>`. Press **…**, **Save the program for an update (.ota)**, and put this file on a web server that the board can reach. The Arduino package has an example under **File > Examples > OTAUpdate**.

Good to know:

- The new sketch must also have the lines for `ArduinoOTA` or `Update`. Without them it was the last one over Wi-Fi.
- **Start** brings back the sketch in the window. As after an upload with a cable, the sketch from the Wi-Fi is gone then.
- The Partition Scheme must have room for two programs. **Huge APP** has not. See [Too big?](REAL-HARDWARE.md#too-big)
- In real hardware mode, the file is the real firmware, with your Wi-Fi password and your keys in it. Do not give it to other people.

## Phone (Bluetooth and Wi-Fi)

The tab **Phone** is a simulated phone. It works only with the simulated board, not with your real phone.

- **Bluetooth Serial:** press **Connect**, then write a message to the board and read its answers.
- **Bluetooth Low Energy (BLE):** press **Connect**. You see the values of the board, and you can read them, write them, or switch their messages on.

- **Wi-Fi of the board:** when the sketch makes its own network, press **Join**. If the sketch has a page for guests (a captive portal, for example with `DNSServer` or WiFiManager), the page opens by itself. If not, the phone tells you why.
- **Browser:** write an address of the board, for example `http://esp32.local`, and press **Open**. The page appears on the screen of the phone, next to the circuit. **Close** or the key Esc takes the phone away.

Move the signal to make the phone go away. The box **Visible for boards** is for sketches in which the board looks for other devices.

## Files on the board

The tab **Files** shows the files that a sketch keeps in the flash memory (LittleFS, SPIFFS, FFat), and the files on a memory card. Click a file to read it. A sound file (`.wav` or `.mp3`) gets a player. You can also add and delete files there. In [real hardware mode](REAL-HARDWARE.md), a board that runs gets such a change when it starts the next time: press **EN**.

The files stay when you restart the board, like on a real one. To delete everything, click the board, then **Tools** and **Erase flash**.

**With a Raspberry Pi Pico,** this tab does not show the files in the flash, and the folder `data` is not put there. The sketch itself can use LittleFS, when you choose a **Flash Size** with room for files under **Tools**. A memory card works as with the other boards.

Should a project bring its own files? Put them into two folders of the project: `data` for the flash memory, `sd` for the memory card. For a real board, a tool such as the [LittleFS uploader](https://github.com/earlephilhower/arduino-littlefs-upload) copies the folder `data`.

## Libraries

The simulator uses the real Arduino libraries, without changes.

- **The tab Libraries:** type a name or a header, for example `DHT.h`, press **Search**, then **Install**. The library comes from the official list of Arduino. Other libraries that it needs come with it.
- **From an error message:** if a library is missing, the red box has a button to install it.
- **From the Arduino IDE:** if you have it on this computer, the simulator also finds the libraries that you installed there. This does not work with Docker.
- **By hand:** put the folder of a library into the folder `libraries` of the simulator.

This command installs everything that the examples need. With Docker it is already there:

```bash
node simulator.mjs --install examples
```

A library works here if it uses the usual functions of Arduino and the ESP32. A library that writes directly into the chip cannot work. [LIMITS.md](LIMITS.md#libraries) has a list of the libraries that were tested.

**TFT_eSPI** must know your display and its pins. Usually you change a file inside of the library for that. A better way works here and in the Arduino IDE: add a file with the name `tft_setup.h` to your sketch. This one fits the display of the example **Color display, joystick**:

```cpp
#define ILI9341_DRIVER
#define TFT_MOSI 23
#define TFT_SCLK 18
#define TFT_CS 5
#define TFT_DC 2
#define TFT_RST 4
#define LOAD_GLCD
#define LOAD_FONT2
#define LOAD_FONT4
#define LOAD_GFXFF
#define SPI_FREQUENCY 40000000
```

Another board can have other pins. And on a real board with a newer chip, this library needs two or four more lines: [Libraries on the newer chips](BOARDS.md#libraries-on-the-newer-chips).

## Your keys

A key is like a password. Do not write it into a sketch.

1. Start the simulator once. It makes the file `secrets/arduino_secrets.h`. With Docker, read [this part](DOCKER.md#your-keys-without-a-folder) to get to the file.
2. Open this file with a simple text editor and put your own values between the quotes. Save it.
3. Leave the first two lines as they are. They are the simulated router.
4. In your sketch, use the names from the file, for example `SECRET_DEVICE_KEY`. For the Arduino IDE, also write `#include "arduino_secrets.h"`.

The tab **Keys (hidden)** shows which names you have. It shows dots instead of your own values. The Serial Monitor hides them too, but a sketch that changes a key first can still show it. So never print a key.

Never send the folder `secrets` to anybody. Git ignores it.

## A sketch from Arduino Cloud

The simulated board logs in to the real Arduino Cloud. Then your dashboard works with it, as with a real board.

**Give the simulator its own device in Arduino Cloud.** One key is for one board. If a real board uses the same key, the two throw each other out again and again.

1. Install the library `ArduinoIoTCloud` in the tab **Libraries**. The other libraries that it needs come with it. With Docker it is already there.
2. Put your device ID and your secret key into `secrets/arduino_secrets.h`, as above.
3. Choose an example that has your parts, for example **Blink** for a light on pin 2. Press **Save** and give it a name.
4. In Arduino Cloud, open your sketch. Copy the main file (it ends with `.ino`) into the tab `sketch.ino`, in place of the old text.
5. Press **+** next to the tabs, type the name `thingProperties.h`, and copy this file too.
6. Look at the names in your `thingProperties.h` that begin with `SECRET_`. The same names must be in `secrets/arduino_secrets.h`. If one is different, change it there.
7. Press **Save** with the same name. Choose the speed **9600** at the Serial Monitor, because the sketches from Arduino Cloud use it. Then press **Start**.

The first lines say `Connection to "Simulator-WiFi" failed` and `Retrying`. This is normal. A few seconds later you see `Connected to Arduino IoT Cloud`.

The example **Arduino Cloud** has the same form, with a sensor for temperature and humidity. It also needs the `DHT sensor library`.

In [real hardware mode](REAL-HARDWARE.md), you only copy the sketch once. After that, Arduino Cloud can send every change to the board over the air: **[With Arduino Cloud](UPLOAD.md#with-arduino-cloud)**.

Do not copy the tab with your secrets into the page. The file in the folder `secrets` replaces it.

`Error: 5` in the Serial Monitor means: the server refused the login. Check the device ID and the key. `Error: -2` means: the board did not reach the server.

## Two boards

1. Open the address of the simulator in a second browser window. Each window is its own board.
2. Choose a project there and press **Start** in both windows.

The two boards can talk directly with **ESP-NOW**: try the example **Two boards with ESP-NOW**. They can also use Bluetooth LE: one board is the server, the other one searches for it with `BLEScan` and connects with `BLEClient`. With **LoRa** radios they send small messages over kilometers: try **Messages with LoRa**, and move a radio away with its slider. With a cable, the **CAN bus** connects them: try **Two boards on a CAN bus**. Or they talk over the internet, for example with MQTT or Arduino Cloud.

In Arduino Cloud, each board needs its own device ID and key. Make a second file in `secrets` with the name of the project. For the project `my-board-2` it is `secrets/my-board-2.h`. Copy the content of `arduino_secrets.h` into it and change the ID and the key.

One browser can have about five windows open.

## Real hardware mode

Usually, your sketch becomes a program for your computer. With **Real hardware** at the top, it becomes the same firmware that the Arduino IDE sends to a board, and it runs on an emulated ESP32 chip. So you also see the limits of a real board: its memory, its tasks, and the text of a crash.

The first time, it needs a big download. The page shows how big it is, and asks before it starts. Everything about it is in **[Real hardware mode](REAL-HARDWARE.md)**.

**With an Arduino Uno R3 or an Arduino Nano,** the sketch always runs like this, and the page has no switch. The download for these boards is small: about 65 to 80 MB, or nothing when you have the Arduino IDE with its package for them.

**With an Arduino Uno R4 or a Nano R4,** it is the same. The download is 114 to 146 MB, and 19 to 23 MB more for arduino-cli, or nothing when you have the Arduino IDE with its package for these boards.

**With a Raspberry Pi Pico board,** it is the same. The download is bigger: 272 to 350 MB, or nothing when you have the Arduino IDE with version 6 of its package.

With these boards and with the ESP32 DevKit V1, the board can also have a port, like a board on a USB cable. Then you can write your sketch in the Arduino IDE and press Upload there: **[Upload from the Arduino IDE](UPLOAD.md)**.

## Other useful things

| To do this | Do that |
|---|---|
| Start and stop | **Start** and **Stop** at the top. Ctrl+Enter only starts, it does not stop |
| Restart the board | Press **EN** on the board (**RST**, **R** or **RESET** on others), or **Restart** |
| Use the button on the board | Hold **BOOT** (**B** on a XIAO). It pulls its pin to LOW. In the sketch, this pin is `BOOT_PIN`. The boards of Arduino have no such button. On a Pico it is **BOOTSEL**: a sketch reads it with `BOOTSEL` |
| Send text to the board | Type it in the Serial Monitor and press **Send** |
| Delete the values saved with `Preferences`, and all files in the flash | Click the board, then **Tools** and **Erase flash** |
| Delete the EEPROM of an Arduino Uno, Nano, Uno R4 or Nano R4 | Click the board, then **Tools** and **Erase EEPROM** |
| Delete the EEPROM and the files of a Raspberry Pi Pico | Click the board, then **Tools** and **Erase flash** |
| Give a Raspberry Pi Pico room for files | Click the board, then **Tools**, and choose a **Flash Size** with FS |
| Get more room for a big sketch, only in real hardware mode | Click the board, then **Tools**, and choose a **Partition Scheme** |
| Hear the buzzer and the speaker, or not | The button with the speaker above the circuit |

A sketch runs as a normal program on your computer. **Run only sketches that you trust.** And try your project on a real board at the end: [the differences](LIMITS.md#different-from-a-real-board).
