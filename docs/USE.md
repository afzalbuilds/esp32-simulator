# Use the simulator

First [install](INSTALL.md) it. Then open a terminal in its folder and run `node simulator.mjs`.

The page has three areas: the **code** on the left, the **board with its parts** on the right, and the **Serial Monitor** below.

## Your first sketch

1. Choose **Blink** at the top and press **Start**. The word **Building…** appears, then **Running**. The LED blinks.
2. Change `delay(1000)` to `delay(200)`. It is there two times, change both.
3. Press **Stop**, then **Start**. The LED blinks faster.

A change in the code works only after the next **Start**, as on a real board after the next upload.

If the sketch has an error, a red box below the code shows the line and the reason. Click it to go to the line.

## Your own circuit

1. Press **Stop**. Press **Add part** and choose a part, for example **LED**. Drag it to its place.
2. Add a **Resistor**. An LED needs one.
3. Draw a wire: press the mouse on a pin, move to another pin, and let go.
4. Click a part or a wire to change or remove it. Its settings appear above the circuit.
5. Press **Start**.

The colors of the pins show what happens: red is HIGH, gray is LOW, orange is PWM or a pin that switches very fast. The page also tells you about typical mistakes, for example a missing resistor. All parts are in [PARTS.md](PARTS.md).

## Your own sketch

1. Choose an example that is close to your idea, for example **Blink**.
2. Press **Save as…** and give it a name, for example `my-lamp`. Now you work on your own copy, and the example stays as it is.
3. Click into the code, select everything (Ctrl+A, on a Mac Command+A) and paste your sketch. The main file is always called `sketch.ino` here.
4. Does your sketch have more files, for example `settings.h`? Press **+** next to the file names, type the name, and paste the text.
5. Press **Save as…** again and keep the name. **Nothing is saved automatically.**

Your projects are in the folder `projects`. In the list at the top they are under **My projects**.

## Wi-Fi

The simulated board sees one router:

| | |
|---|---|
| Name | `Simulator-WiFi` |
| Password | `12345678` |

Use these two values in your sketch. Do not use the name and password of your own router. The internet connection behind it is the real one of your computer, so the sketch can reach real servers.

Switch off **Wi-Fi router** or **Internet**, or move **Signal**, to see what your sketch does in a bad network.

## Libraries

If you have the **Arduino IDE**, install the library there: **Tools**, **Manage Libraries…**. The simulator finds it at the next **Start**.

Without the Arduino IDE: download the library as a ZIP file, unpack it, and put its folder into the folder `libraries` of the simulator.

If a library is missing, the page tells you its name. Libraries that need I2C, SPI or a display do not work yet, see [LIMITS.md](LIMITS.md).

## Your keys

A key is like a password. Do not write it into a sketch.

1. Start the simulator once. It makes the file `secrets/arduino_secrets.h`.
2. Open this file with a simple text editor and put your own values between the quotes. Save it.
3. Leave the first two lines as they are. They are the simulated router.
4. In your sketch, use the names from the file, for example `SECRET_DEVICE_KEY`. For the Arduino IDE, also write `#include "arduino_secrets.h"`.

The tab **Keys (hidden)** shows which names you have. It shows dots instead of your own values. The Serial Monitor hides them too, but a sketch that changes a key first can still show it. So never print a key.

Never send the folder `secrets` to anybody. Git ignores it.

## A sketch from Arduino Cloud

The simulated board logs in to the real Arduino Cloud. Then your dashboard works with it, as with a real board.

**Give the simulator its own device in Arduino Cloud.** One key is for one board. If a real board uses the same key, the two throw each other out again and again.

1. Install the library `ArduinoIoTCloud`. The Library Manager of the Arduino IDE also installs the other libraries that it needs: choose **Install All**.
2. Put your device ID and your secret key into `secrets/arduino_secrets.h`, as above.
3. Choose an example that has your parts, for example **Blink** for a light on pin 2. Press **Save as…** and give it a name.
4. In Arduino Cloud, open your sketch. Copy the main file (it ends with `.ino`) into the tab `sketch.ino`, in place of the old text.
5. Press **+** next to the tabs, type the name `thingProperties.h`, and copy this file too.
6. Look at the names in your `thingProperties.h` that begin with `SECRET_`. The same names must be in `secrets/arduino_secrets.h`. If one is different, change it there.
7. Press **Save as…** with the same name. Choose the speed **9600** at the Serial Monitor, because the sketches from Arduino Cloud use it. Then press **Start**.

The first lines say `Connection to "Simulator-WiFi" failed` and `Retrying`. This is normal. A few seconds later you see `Connected to Arduino IoT Cloud`.

The example **Arduino Cloud** has the same form, with a sensor for temperature and humidity. It also needs the `DHT sensor library`.

Do not copy the tab with your secrets into the page. The file in the folder `secrets` replaces it.

`Error: 5` in the Serial Monitor means: the server refused the login. Check the device ID and the key. `Error: -2` means: the board did not reach the server.

## Two boards

1. Open the address of the simulator in a second browser window. Each window is its own board.
2. Choose another project there and press **Start** in both windows.

Each board needs its own device ID and key. Make a second file in `secrets` with the name of the project. For the project `my-board-2` it is `secrets/my-board-2.h`. Copy the content of `arduino_secrets.h` into it and change the ID and the key.

The two boards do not see each other directly. They talk over the internet, for example with MQTT or Arduino Cloud. One browser can have about five windows open.

## Other useful things

| To do this | Do that |
|---|---|
| Restart the board | Press **EN** on the board, or **Restart** |
| Send text to the board | Type it in the Serial Monitor and press **Send** |
| Strange signs in the Serial Monitor | The **Speed** must be the number in `Serial.begin()` |
| Delete the values saved with `Preferences` | Click the board, then **Erase flash** |
| Switch off the buzzer | Switch off **Sound** |

A sketch runs as a normal program on your computer. **Run only sketches that you trust.** And try your project on a real board at the end: [the differences](LIMITS.md#different-from-a-real-board).
