# Changes

## Next version (not released yet)

**New name: Tuts Simulator.** The project was called "Tuts ESP32 Simulator" before. It has boards of Arduino and Raspberry Pi now, too.

- Your projects, your keys and your saved programs stay where they are. The folders on your computer keep their old names.
- **GitHub:** the address is `github.com/afzalbuilds/tuts-simulator` now. The old one leads there. Only a workflow that tests your projects needs a change: write `uses: afzalbuilds/tuts-simulator@main`.
- **Docker:** the image is `mafzal9/tuts-simulator` now. The old one gets no new versions. [Take your projects with you](docs/DOCKER.md#update).
- **Without Docker:** the steps for an update now also name the folder with everything that your sketches saved on the board. Before, this got lost. [Update](docs/INSTALL.md#update).
- The Arduino IDE shows the new name when you have switched on the port of the board again and opened the Arduino IDE again.

**A new look.** The page looks like the website now, and it is easier to find things.

- **Projects with pictures:** the button with the name of the project opens all examples, sorted by topic, with a picture of each circuit and a search.
- **Parts with pictures:** **Add part** opens in place of the code, so you still see the circuit. Click a part, or pull it to its place.
- **Boards with pictures:** the name of your board is above the circuit. Click it for its settings, or to choose another board.
- **Settings beside the circuit:** they do not cover it, and nothing in the row above moves any more. For a part you also see where each of its wires goes.
- **Wi-Fi:** the router, the internet and the signal have one button together.
- **Errors:** the wrong line is marked in the code, and a button puts the cursor there.
- **Quick** and **Real hardware** are next to each other at the top. **Save as…** is now **Save**.

**Start is faster, in the usual way for the ESP32 boards.** The compiler works only when it has to. This helps most on a small computer, and with big libraries.

- **Nothing changed:** the program starts at once, without the compiler.
- **A change in your sketch:** the simulator remembers what it knows about the files of the libraries. For the example with Arduino Cloud, the compiler starts 5 times now. Before, it was 106 times.
- **Repaired:** now and then, all files of the libraries were compiled again for no reason.
- **Repaired:** when you changed a header file of a library yourself, the old program could go on running. Now everything that reads this file is compiled again.

**Lighter for small computers, and several windows do not disturb each other.**

- **Not too many compilers:** their number fits the processor and the memory of your computer, or of the container. All windows and all boards share it. `SIMULATOR_COMPILERS=2` chooses another number. [More about it](docs/INSTALL.md#on-a-small-computer).
- **Two processor cores:** now both of them compile. The first Start of the example with Arduino Cloud needed 18 seconds in place of 32, in a container with two cores.
- **A small sketch does not wait for a big library:** it gets the next free place. When a build waits, the page says so.
- **Stop really stops:** the compilers end at once. Before, they went on, and the next Start waited for them. The same happens when you close a window.
- **Two simulators with the same folder** wait for each other when they compile the same. Before, sketches for the Pico boards sometimes did not compile then.
- **Repaired:** when the computer went off while the compiler made the real firmware, a half file could stay. Then no sketch for this board compiled any more. Such a file from an older version is repaired by itself, too.

**Upload from the Arduino IDE for the Arduino and Raspberry Pi Pico boards.** The button **Port** is there for the Uno R3, the Nano, the three R4 boards and the four Pico boards, too. The simulator adds them to the Arduino IDE when it has their official package. [How to do it](docs/UPLOAD.md).

- If you added the ESP32 to the Arduino IDE before, press **Remove it from the Arduino IDE** and **Add it to the Arduino IDE** once, and open the Arduino IDE again.
- A sketch for another board than the one in the page does not get in, and the upload says why.

**A new sketch over Wi-Fi for the Pico W, the Pico 2 W and the Uno R4 WiFi.** [How to do it](docs/USE.md#a-new-sketch-over-wi-fi).

- **Pico W and Pico 2 W:** with `ArduinoOTA`, also with a password. The page sends the sketch.
- **Uno R4 WiFi:** with `OTAUpdate`. The page makes the `.ota` file for it.
- **Save the program for an update** is a new line in the menu **…** for these three boards.

**The Arduino Uno R4 WiFi, the Uno R4 Minima and the Nano R4.** Three boards with the chip RA4M1.

- The real program runs: the official package **Arduino UNO R4 Boards** makes it, and an emulated chip runs it. There is no second way for these boards, and no switch.
- **Wi-Fi of the Uno R4 WiFi** with the library `WiFiS3.h`: the router, a wrong password, web pages in both directions, encrypted connections, UDP, the time from the internet, and a network of its own. [What works, and what does not](docs/BOARDS.md#wi-fi-of-the-uno-r4-wifi).
- **Bluetooth of the Uno R4 WiFi does not work yet.**
- With the Arduino IDE 2 and version 1.6 or newer (1.x) of this package, there is nothing to download. Without them it is 114 to 146 MB, and 19 to 23 MB more for arduino-cli. See [docs/REAL-HARDWARE.md](docs/REAL-HARDWARE.md#the-arduino-uno-r4-and-the-arduino-nano-r4).
- Pins with 5 V, PWM, interrupts, a real analog output at A0, `Serial` over USB and `Serial1`, I2C, SPI, light strips, sensors with exact times, the matrix of lights of the Uno R4 WiFi, the calendar, EEPROM, the watchdog and FreeRTOS.
- **Save the program (.bin)** gives you the file for a real board.
- Sketches for the ESP32 get answers in simple words.
- A hint when a 3.3 V signal is not HIGH for sure on a 5 V board.
- When you change the board, a part with many wires gets more room beside it.
- Ten new examples, 119 to 128.
- The resistor can have 560 ohms: that is right for an LED at these boards.
- Repaired: on a board with 5 V, the distance sensor HC-SR04 and the thermocouple said that 5 V is too much for a pin.
- Nobody has compared these boards with real ones yet.

**The Raspberry Pi Pico, Pico W, Pico 2 and Pico 2 W.** Four boards with the chips RP2040 and RP2350.

- The real program runs: the package arduino-pico by Earle F. Philhower makes it, and an emulated chip runs it. There is no second way for these boards, and no switch.
- **Wi-Fi of the Pico W and the Pico 2 W** with the library `WiFi.h`: the router, a wrong password, web pages in both directions, encrypted connections, UDP, the time from the internet, names in the home network, and a network of its own. [What works, and what does not](docs/BOARDS.md#wi-fi-of-the-pico-w-and-the-pico-2-w).
- **Bluetooth of the two W boards does not work yet.** MicroPython does not work either.
- With the Arduino IDE 2 and version 6 of this package, there is nothing to download. Without them it is 272 to 350 MB. See [docs/REAL-HARDWARE.md](docs/REAL-HARDWARE.md#the-raspberry-pi-pico-boards).
- Pins with 3.3 V, PWM and interrupts at every pin, `Serial` over USB, two more serial ports, I2C, SPI, light strips, sensors with exact times, the second core, FreeRTOS, the watchdog, EEPROM, LittleFS, the button BOOTSEL, and programs for the PIO.
- **Save the program (.uf2)** gives you the file for a real board.
- Sketches for the ESP32 get answers in simple words, for example for `Preferences`, `Wire.begin()` with pins or `ledcAttach()`.
- Ten new examples: 111 to 118, 129 and 130.
- Nobody has compared these boards with real ones yet.

**The Arduino Uno R3 and the Arduino Nano.** The first two boards that are no ESP32.

- The real program runs: the official Arduino package makes it, and an emulated ATmega328P runs it. So `int` has 16 bits and the memory has 2 KB, as on the board. There is no second way for these boards, and no switch.
- With the Arduino IDE 2 and its package **Arduino AVR Boards**, there is nothing to download. Without them it is 64 to 81 MB. See [docs/REAL-HARDWARE.md](docs/REAL-HARDWARE.md#the-arduino-uno-and-the-arduino-nano).
- Pins with 5 V, PWM, interrupts, `Serial`, I2C, SPI, light strips, sensors with exact times, the watchdog, and an EEPROM that keeps its values.
- You can change a project from an ESP32 to an Uno and back. The page says which pins to write, and when a sketch needs Wi-Fi or Bluetooth, which these boards do not have.
- A sketch for the ESP32 gets answers in simple words, for example for `Serial.printf()`, `ledcAttach()` or `Preferences`. The page also tells you when a pin has no PWM or no interrupt, when the memory is full, and when a sketch is too big.
- Eight new examples, 103 to 110.
- Nobody has compared these two boards with a real one yet.

**Twelve more boards.** Official boards of Espressif: ESP32-DevKitC V4 with 38 pins, ESP32-S3-DevKitC-1 in two versions, ESP32-C3-DevKitM-1 and ESP32-C6-DevKitC-1. By Arduino: the Arduino Nano ESP32. With a touch display: the Cheap Yellow Display (ESP32-2432S028R). Small boards: ESP32-C3 SuperMini, XIAO ESP32C3, XIAO ESP32S3, XIAO ESP32S3 Sense and XIAO ESP32C6.

- Choose the board under **Add part**, or click the board in the circuit. The wires go to the right pins of the new board, on new ways around the parts, and the page says which pins to write in the sketch. Ctrl+Z brings the old board back. A project without a choice keeps the ESP32 DevKit V1. See [docs/BOARDS.md](docs/BOARDS.md).
- Each board has the limits of its chip: the analog and touch pins, the number of cores and buses, the ways out of deep sleep, `Serial` over USB, and the light that is on at LOW. A sketch for another chip gets a message that says what to write.
- Tests and AI agents can choose the board, too: `"model"` in `circuit.json` and in `test.json`.
- The Cheap Yellow Display has all its parts on the board: the display, the touch panel, the slot for a memory card, the light sensor, the three lights, and the socket for a speaker. The button **Turn** turns it, so that you can read the picture. The words that begin with `CYD_` work, as in the Arduino IDE. These parts can break on purpose, too: see the box **Faults** of the board.
- The XIAO ESP32S3 Sense has its slot for a memory card and its microphone. Its camera is not simulated.
- The light on the boards of Espressif with a newer chip shows every color, with `rgbLedWrite()`, `digitalWrite()` and the usual libraries for such lights. A hint says what to write when the light of your board is at another pin.
- `docs/BOARDS.md` helps you to find out which board you have, and which name it has in the Arduino IDE.
- On the Arduino Nano ESP32, a number in the sketch is a pin of the board and not a GPIO, as in the Arduino IDE. The new menu **Tools** of the board has the setting **Pin Numbering** for libraries that want the GPIO, and the page tells you when a library needs it. Its three lights for red, green and blue work, too.
- The pins of the newer chips do what the real ones do, also when it is a surprise: `digitalRead()` without `pinMode()` gives LOW at some pins, and `digitalWrite()` has no effect after `analogWrite()` or `tone()` at the same pin until you write `pinMode()` again. A hint tells you. The boards with the first ESP32 are more friendly here.
- Ten new examples for these boards.
- The room for files (LittleFS, SPIFFS, FFat) follows the **Partition Scheme** of the board. A hint tells you when a real board has no room for this kind of files.
- The new boards work in both ways: the usual one, and real hardware mode with the emulated chips ESP32-C3, ESP32-S3 and ESP32-C6. The page downloads only what your board needs, and shows how big it is. Nobody has compared these boards with a real one yet.
- The page tells you when a library does not work on a real board with the chip that you chose. We found two: OneWire on the ESP32-C6, and TFT_eSPI without some extra lines. See [docs/BOARDS.md](docs/BOARDS.md#libraries-on-the-newer-chips).
- On the XIAO ESP32C3, the XIAO ESP32C6 and the ESP32-C3 SuperMini, a text for the Serial Monitor can get stuck at the USB port, for example your message that a DHT sensor does not answer. Real hardware mode shows this, and a hint says what to write.
- `BOOT_PIN` is the pin of the button BOOT, as in the official package. The number is right on every board that has this button.
- The settings of the board have a new box **About** with the most important facts. The faults for the voltage and the Wi-Fi moved into the box **Faults** next to it.
- **Repaired:** a sketch that read only the temperature or only the humidity of a BME280 saw the first value forever. The same with a sketch that read only the turning of an MPU-6050.
- **Repaired:** the scale (HX711) gave twice the weight as its first value after `power_up()`, and 0 when the sketch asked in the first moment. On a very busy computer, now and then a value was much too high.
- **Repaired:** a change in `tft_setup.h` had no effect when the library TFT_eSPI was already compiled. So a corrected pin of the display stayed wrong. This file can now also ask for the chip, as on a real board: `#if CONFIG_IDF_TARGET_ESP32S3`.
- **Repaired:** in a test, and for an AI agent, a second `cut` put the wires of the first one back. Now they stay off.
- **Repaired:** when a build of a real program was stopped in the middle, for example because the computer went off, every later sketch for the same board could fail with "undefined reference". Now the next build cleans up first. This is for the Arduino and Pico boards, and for real hardware mode.
- On a slow computer, a build of a real program may take 30 minutes now, not 15. After that, the page says what happened. And when you start several sketches for the same board, they wait for the part that they share, so it is compiled only once.
- The ESP32 has four hardware timers, 16 PWM channels and eight RMT channels. One more is now an error, as on the real board. Before, the simulator had as many as you wanted. A task for a core that the chip does not have stops the board, as on the real one.

**Nine more parts: the simple sensors that are in almost every starter kit.** Door sensor (reed switch), tilt switch, vibration sensor, magnet sensor, obstacle sensor, line sensor, flame sensor, rain sensor and water level sensor.

- The names and the order of the pins are the ones of the real boards, and so is the answer: LOW for yes at most of them. See [docs/PARTS.md](docs/PARTS.md#sensors), also for boards that look the same and answer the opposite.
- Six new examples: door alarm, do not touch, rain and water tank, flame alarm, line robot, magnet.
- The sensors have three groups in the list **Add part**, because there are 24 now.
- For developers: a step with `"real": true` is only for real hardware mode.

**A touch display.** The well-known red module with 2.8 inches: ILI9341 for the picture, XPT2046 for the glass. Press on the picture with the mouse, or use the keyboard.

- New example: a dimmer on the screen. The touch functions of the library TFT_eSPI work, too, also its calibration. See [docs/PARTS.md](docs/PARTS.md#touch-display).
- While a sketch runs, a button, a slider or a display can be used also where a wire lies over it.
- A very short press of the space bar on a button or a display is now as long as a short click. Before, the sketch could miss it.
- The yellow notes of the parts are now above the wires, and their letters stay readable in a big circuit.

**Sound.** An amplifier with a speaker (MAX98357A) and a microphone (INMP441), both with I2S.

- Switch on **Sound**, and you hear in the page what the speaker plays. The part shows the tone in hertz.
- The microphone hears what its two sliders say, and a clap.
- Every way to write such a sketch works: `ESP_I2S.h`, `driver/i2s_std.h`, and the older `driver/i2s.h` of many tutorials. For the older one, the page tells you that version 4.0 of the ESP32 package does not have it any more.
- The page says what is wrong when two wires are swapped, when the microphone speaks on the other side, when the sketch uses a speed that the amplifier does not know, or when the sound is too loud. See [docs/PARTS.md](docs/PARTS.md#sound-with-i2s).
- A sketch can use a speaker and a microphone at the same time. The rules for the two sound ports and their clocks are the ones of the real chips, and different for the ESP32 and the newer ones.
- All of this works in real hardware mode, too, on all four chips.
- The tab **Files** plays sound files, for example a recording on the memory card.
- Three new examples: a melody, a clap switch, and a voice recorder for the XIAO ESP32S3 Sense.

**Names in the network, and pages that open by themselves.**

- `MDNS.begin("lamp")` gives the board a name. The tab **Phone** opens `http://lamp.local`, and the boards in the other windows find it, with `MDNS.queryHost()`, `MDNS.queryService()` or simply `http.begin("http://lamp.local/")`. Before, these names did not work. As on a real board, `MDNS.begin()` comes after `WiFi.begin()`: before it, it returns false, and a hint tells you.
- Two boards can talk to each other over the Wi-Fi, with `HTTPClient` and `WiFiClient`. Each board has its own address: 192.168.4.20, 192.168.4.21 and so on.
- The phone in the page can join the own network of a board, and has a browser. A page for guests (captive portal, with `DNSServer` or WiFiManager) opens by itself, as on an Android phone. If it does not open, the phone says why.
- **Repaired:** in real hardware mode, the messages of a sketch about its name went into the real home network of your computer. Now they stay inside of the simulator.
- Two new examples: a name for the board, and a page that opens by itself.

**A new sketch over Wi-Fi.** Both usual ways work, in the usual way and in real hardware mode.

- `ArduinoOTA`: the button **…** has **Send the sketch over Wi-Fi…**. It shows the boards that wait for a sketch, asks for the password, and sends the sketch in the window. See [docs/USE.md](docs/USE.md#a-new-sketch-over-wi-fi).
- `Update` with a web page of the board, `HTTPUpdate` and `HTTPUpdateServer`: **Save the program (.bin)** in the same menu gives you the file. The board writes it into its second place, restarts and runs it. The errors are the ones of the real library, for example for a file for another chip.
- Two boards can send each other messages with UDP, also to all boards at once and to a group.
- The hint that Wi-Fi and Bluetooth together are too big comes only when the chosen Partition Scheme is really too small.
- Tests: a step can send a file to a page of the board (`"upload"`), and a sketch over Wi-Fi (`"ota"`).
- Three new examples: a new program over Wi-Fi, one switch for all lamps, and a sketch over Wi-Fi.

**Complete projects.** Six bigger projects show how the short examples work together: a weather station with a web page and a memory card, a plant that waters itself and sleeps, a door with cards and a code, a sensor and a display in two rooms, and a lamp that listens.

- They have their own group in the list, and open with a **Guide**: what to try, parts and pins, how it works, what to do when something does not work, and ideas for your own version.
- Your own projects can have a guide, too: the file `guide.md` in the folder of the project.
- Tests: two boards can run two different projects (`"others"`). A small MQTT broker for tests (`"mqtt": true` under `"answers"`), with the steps `mqtt` and `publish`.

**Three more parts from the starter kits.** The clock DS1307, the motor driver chip L293D, and the small motor driver L9110S (HG7881).

- The DS1307 needs 5 V, as the real one, and a new one stands still until the sketch sets the time. Its battery also keeps 56 bytes for your sketch.
- Both drivers lose some voltage inside, and warn you when the motor takes too much current.
- Three new examples: a clock with its own battery, a motor with a chip, and a small robot.

**Six more sensors.** For the air: BMP180, AHT20, SHT31 and BME680, which also smells bad air. For the distance: the laser sensor VL53L0X. For very hot things: a thermocouple with the chip MAX6675.

- They work with the usual libraries, without changes, in both ways to run a sketch.
- The laser sensor has its two extra pins: XSHUT, so that two of them can work together, and GPIO1, which tells the board that something is near.
- The touch display was also tested with the library XPT2046_Touchscreen.
- Six new examples: is the air good, open the window, how high am I, a laser ruler, count people at a door, and an oven thermometer.

**Five more parts with I2C.** The pulse sensor MAX30102, the gesture and color sensor APDS-9960, the current meter INA219, the exact analog converter ADS1115, and the driver PCA9685 for 16 servos.

- They work with the usual libraries, without changes, in both ways to run a sketch.
- The current meter shows how much current your lights, motors and other parts really take in the circuit.
- Servos and lights at the PCA9685 behave as at a pin of the board.
- Five new examples: how much power, measure exactly, feel the heartbeat, wave your hand, and many servos with two pins.
- Repaired: choosing another board did not work when a light strip in `circuit.json` had no settings.

**Eight more pins with two wires.** The chip PCF8574 gives the board eight more pins over I2C, for buttons and lights, and its pin INT says when an input has changed. New example: eight more pins. The page explains the usual mistake: an LED between a pin and GND stays dark.

- Repaired, for the 74HC165, too: when a chip answered at the same moment as a button, its answer could get lost.

**The board as a USB keyboard and mouse.** A board with the ESP32-S3 can write text, press keys, move the mouse, change the volume and be a game controller, with the classes of the official package: `USBHIDKeyboard`, `USBHIDMouse`, `USBHIDConsumerControl`, `USBHIDSystemControl` and `USBHIDGamepad`.

- The new tab **USB** shows what the computer gets. Your real computer is not touched.
- The new setting **USB Mode** in the menu **Tools** of the board, as in the Arduino IDE. A hint says when you need it.
- Hints for the usual mistakes: `USB.begin()` or `begin()` is missing, a key is sent before the computer is ready, or more than six keys are down.
- New example: USB keyboard and mouse. Tests have the new step `computer`. See [docs/BOARDS.md](docs/BOARDS.md#a-usb-keyboard-or-mouse).

**The CAN bus, the network of cars and machines.** A module (SN65HVD230), a cable to the boards in your other windows, and a car with an OBD-II socket.

- It works with the driver of the ESP32 package, `driver/twai.h`, in both ways to run a sketch.
- The rules are those of a real bus: the lower ID goes first, somebody must confirm every message, and a board with too many errors has to leave.
- The page says why nothing arrives: nobody else is there, another speed, swapped wires, no power, or a sketch that reads too slowly.
- Two new examples: two boards on a CAN bus, and ask a car for its speed. See [docs/PARTS.md](docs/PARTS.md#can-bus).

**LoRa: messages over kilometers.** A radio with the chip SX1278 (433 MHz) or SX1276 (868 or 915 MHz) sends messages to the boards in your other windows, without Wi-Fi.

- It works with the usual library LoRa, without changes, in both ways to run a sketch.
- Every radio has a slider: how far away it is. Far away, a message gets weak, breaks or gets lost. A higher spreading factor reaches further, but needs more time.
- Both radios need the same settings, as real ones. When both send at the same moment, nobody hears it.
- Two new examples: messages with LoRa, and how far does LoRa reach.
- New hint: SPI inside an interrupt can stop the real board. The function `LoRa.onReceive()` does that.

**Real hardware mode: the same firmware that goes onto a real board runs on an emulated ESP32 chip.**

- The switch **Real hardware** is at the top of the page. The first time, a window shows what is missing and how big it is, and downloads it when you agree. If you have the Arduino IDE with the ESP32 package, only 6 MB are missing. See [docs/REAL-HARDWARE.md](docs/REAL-HARDWARE.md).
- The examples and all parts work in both modes. A board in one mode can talk to a board in the other one.
- A crash shows the real text of the chip, and below it an explanation with the line of the sketch.
- The board has a new menu for this mode, **Tools**, with the **Partition Scheme** as in the Arduino IDE. A sketch that is too big gets a message that says what to choose.
- **Upload from the Arduino IDE:** the button **Port** gives the simulated board a port, like a board on a USB cable. The Arduino IDE and arduino-cli find it, upload a sketch and show what it prints. For that, the page writes a small board package into your Arduino folder, and removes it again when you want. It is not a driver. esptool for Python can use the port, too. It is off until you switch it on. **Tested so far:** a Mac with an Apple chip. On Windows, Linux and a Mac with an Intel chip, the automatic tests of the port pass on GitHub's computers, but nobody has tried the Arduino IDE there yet. It works only with the ESP32 DevKit V1, and not with Docker. See [docs/UPLOAD.md](docs/UPLOAD.md).
- **Arduino Cloud can send new sketches to the simulated board over the air**, as to a real board. You need no port and no Arduino program for that, but a plan of Arduino Cloud with updates over the air. Tested with the real Arduino Cloud, on a Mac with an Apple chip. See [docs/UPLOAD.md](docs/UPLOAD.md#with-arduino-cloud).
- Several `.ino` files are put together, as in the Arduino IDE.
- The emulated chip is `esp32sim` by other people (MIT license), with additions of ours. Each kind of chip has one file, the same for Windows, Linux and Mac. **Tested so far:** a Mac with an Apple chip, and Windows, Linux and both kinds of Mac on GitHub's computers. The first ESP32 also on Linux on ARM in a container.
- **For tests and AI agents, too:** `node simulator.mjs --test my-lamp --real`, and the choice `real_hardware` in the tools of an agent. All faults work in this mode, as the real firmware sees them.
- For developers: `node test/run.mjs --real` runs all examples in this mode.

**Compared with a real ESP32 DevKit V1.** The same firmware ran on a real board and on the emulated chip, and more than 800 answers were compared, also with a real Wi-Fi router. See [Compared with a real board](docs/REAL-HARDWARE.md#compared-with-a-real-board).

In real hardware mode:

- PWM starts, stops and changes exactly as on the chip, and a pin can read its own PWM.
- Serial, SPI, I2C and analog inputs take the time that they take on the board.
- `gpio_hold_en` holds a pin, also during a restart and in deep sleep.
- A pin with nothing connected reads LOW, as on the board.
- On a slow or busy computer, the first try to join the Wi-Fi does not fail any more.
- Interrupts and the pulse counter do not miss the first pulses any more after a pin became an output.
- A keypad works with every way to scan it, also when the columns are always outputs. The same for a keypad made of single buttons.

In the usual way:

- When the computer stands still for a moment, a sketch does not read an old level of a pin any more. Before, a keypad could report a key twice, or miss one.
- The hint "Call pinMode first" does not come any more when the sketch does call `pinMode()`. In 0.2.0 it came once in a while, on every computer.
- On Windows and on older Linux systems, a sketch can use `strlcpy()` and `strlcat()`, as on the board.
- **Repaired:** when a sketch or a library reads a chip bit by bit, for example the MAX6675, and another pin changes in the middle of a byte, the bits stay right. Before, the sketch could read 0 there, with the hint "is not connected to HIGH or LOW".
- On a very busy computer, this hint does not come any more for a pin with correct wires.
- For tests: the time of `within` does not run while the computer stands still.
- `analogRead` has the curve of a real converter. On the ESP32, that is 0 below about 0.14 V and 4095 from about 3.1 V. The newer chips have their own curves.
- A division by zero, and a call of a function that is not there, stop the sketch as on the board. Before, a Mac with an Apple chip and Windows on ARM went on.
- When a sketch works too long without interrupts, the interrupt watchdog restarts the board.
- `Preferences`: a key or a name can be empty or have spaces, and a too long one behaves as on the board.
- The clock starts in 1970 and gets its time after `configTime`, as on the board.
- **`WiFi.status()` gives the numbers of the board**, measured with a real router and version 3.3.7 of the ESP32 core. After `WiFi.begin()` it is 6, then 0 when the router has accepted the board, and 3 one second later, with the address. With a wrong password it stays 6, not 4. With a wrong name it is 6, too, and only for some milliseconds after each try 1. The page still says what is wrong.
- `WiFi.begin()` leaves the network and joins it again, also with the same name and password. The events `WIFI_READY` and `WIFI_OFF` come, and `STA_LOST_IP` comes two minutes after the connection was lost, not at once.
- **Two SPIClass objects with the same bus share it**, as with version 3.3.7 of the ESP32 core. The answers come only from the MISO pin of the last `begin()`. The `end()` of one stops the bus for both, and so does a second `begin()` with the same pins. For each of these a hint says what to do. A hint also comes when `pinMode()`, `analogRead()` or `analogWrite()` takes a pin that belongs to SPI. In real hardware mode, all this is the same.
- `analogSetPinAttenuation()` has no effect before the first `analogRead()` of the pin, and `analogReadMilliVolts()` does not know of it, as with version 3.3.7 of the ESP32 core. A hint tells you to use `analogSetAttenuation()`.
- A server that does not answer is given up after 3 seconds, as on the board. Before, it took 10. `WiFi.hostByName()` returns -54 for an unknown name and empties the address.
- `HTTPClient.getSize()` keeps the size after the page was read.
- `LittleFS.usedBytes()`, `Serial.baudRate()`, the reasons for a lost Wi-Fi connection and the limits of timers and ESP-NOW are the ones of the board.
- The pulse counter counts pulses that the sketch makes itself, and `pulseIn()` measures them.
- `ledcFade` gives a hint: it stops a real board with version 3.3.7 of the ESP32 core.
- Tests and AI agents can press a key or a button several times in a row. Before, there was no moment between two presses, so a sketch saw one long press or missed the next key.
- The hint "Call pinMode(18, OUTPUT) first" does not come by mistake any more when `pinMode()` follows at once. That was very rare.

Also new, in both modes:

- **RS485:** a module (MAX3485 or MAX485) and a soil probe that speaks Modbus, with the registers of the Seeed Studio S-Soil MT-02. The page says what goes wrong most often: `flush()` is missing, A and B are swapped, the speed is not the same. The new example **Soil probe with RS485** uses the library ModbusMaster. See [RS485](docs/PARTS.md#rs485). Not yet compared with a real probe.
- Other boards see a board under the Bluetooth address that it prints itself. Before, the two were different.
- Tests: on a busy computer, `pause` could be over before the sketch had worked. Then a key press got lost. Now that time does not count.
- Your keys are covered better: also a key that has another key in it, and keys in the errors of the compiler.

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
