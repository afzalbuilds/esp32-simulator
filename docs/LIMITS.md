# What the simulator can and cannot do

The simulator does not copy the chip. It compiles your sketch for your computer and answers the calls to the ESP32 itself. **A sketch that works here should still be tried on a real board.**

This page is about the usual way, and about the boards with an ESP32. **The Arduino Uno and the Arduino Nano have a list of their own:** [what works, and what is not there](REAL-HARDWARE.md#the-arduino-uno-and-the-arduino-nano). **The Raspberry Pi Pico boards have one, too:** [their list](REAL-HARDWARE.md#the-raspberry-pi-pico-boards). **And the Arduino Uno R4 and Nano R4:** [their list](REAL-HARDWARE.md#the-arduino-uno-r4-and-the-arduino-nano-r4). There is a second one: in [real hardware mode](REAL-HARDWARE.md), the same firmware that goes onto a real board runs on an emulated chip. It needs a big download and starts slower, but many of the limits on this page are gone there.

## What works

| Topic | What you can use |
|---|---|
| The language | Everything of Arduino C++: `String`, `Serial.printf`, your own files, `Ticker`, timers, interrupts |
| Boards | The Arduino Uno R3 and the Arduino Nano. And thirteen boards with the chips ESP32, ESP32-C3, ESP32-S3 and ESP32-C6: the usual ESP32 DevKit V1, official boards of Espressif, the Arduino Nano ESP32, the Cheap Yellow Display, the SuperMini and the small XIAO boards. The Arduino Uno R4 WiFi, the Uno R4 Minima and the Nano R4. And the Raspberry Pi Pico, Pico W, Pico 2 and Pico 2 W. The Uno R4 WiFi, the Pico W and the Pico 2 W have Wi-Fi but no Bluetooth so far. See [BOARDS.md](BOARDS.md), also for what is not exact there |
| Pins | Digital and analog pins, PWM (`analogWrite` and `ledc…`), `tone`, `pulseIn`, touch pins, the two real analog outputs of the first ESP32 (`dacWrite`), the pulse counter (`driver/pulse_cnt.h`), pulses with RMT (sending) |
| Wires to parts | I2C (`Wire`, `Wire1`), SPI, 1-Wire, three serial ports, the data line of WS2812 lights |
| Sound | I2S with `ESP_I2S.h`, `driver/i2s_std.h` and the older `driver/i2s.h`: an amplifier with a speaker, a microphone, sound files with `playWAV()` and `recordWAV()`. And the microphone of the XIAO ESP32S3 Sense (PDM) |
| Parts | 86 parts, for example displays, motors, sensors, a keypad and a memory card. All are in [PARTS.md](PARTS.md) |
| Wi-Fi | Connect, wrong password, lost router, reconnect, search for networks, events, a network of its own (access point) |
| Internet | TCP and encrypted connections with certificate check, `HTTPClient`, MQTT with the usual libraries, UDP, the time from the internet |
| A web page on the board | `WebServer` with forms, passwords and files, and `AsyncTCP` for `ESPAsyncWebServer` with WebSockets. You open the page in your browser |
| Board to board | ESP-NOW, Bluetooth Low Energy, LoRa and a CAN bus between two browser windows. Over the Wi-Fi: web pages, TCP, and messages with UDP, also to all boards at once or to a group |
| A new sketch over Wi-Fi | `ArduinoOTA`, `Update` with a web page of the board, `HTTPUpdate`, `HTTPUpdateServer`. The files `.bin` come from the button **…** |
| Bluetooth | Bluetooth Serial and Bluetooth Low Energy (BLE), with a simulated phone in the page |
| Memory | `Preferences`, `EEPROM`, files in the flash (LittleFS, SPIFFS, FFat), microSD card |
| Many things at once | FreeRTOS tasks, queues, semaphores, event groups, timers |
| Sleep | Deep sleep and light sleep. The board wakes up by time, by a pin or by touch. `RTC_DATA_ATTR` keeps its values |
| Trouble | Watchdog, reason of the restart, `ESP.restart`. Parts, Wi-Fi and voltage can break on purpose, see [TESTING.md](TESTING.md#break-things-on-purpose), also for the limits of that |
| Arduino Cloud | The complete library `ArduinoIoTCloud`, with the real Arduino Cloud |
| AI agents | Clients with MCP use the simulator by themselves. See [MCP.md](MCP.md), also for its limits |

There are 130 examples for these things.

## How it was tested

- Every example has an automatic test: it is compiled, buttons are pressed, and the test looks at the pins, the displays and the text.
- The examples for the ESP32 also compile with the original tools for the real boards (core 3.3.7), without an error. The eight for the Arduino Uno and Nano are always made with the original tools (Arduino AVR Boards 1.8.7). So are the eight for the Pico boards (package rp2040:rp2040 6.5.0). And the eight for the Uno R4 and Nano R4 (Arduino UNO R4 Boards 1.6.0).
- **The real Arduino Cloud** was tested on a Mac, with a device of its own: the login, sensor values on a dashboard, and a switch on a dashboard that turns on a light. Also with the two files exactly as Arduino Cloud wrote them. With a wrong key the server answers `Error: 5` (not authorized), as it should. In [real hardware mode](REAL-HARDWARE.md), Arduino Cloud also sent new sketches to the board over the air. Colors, schedules, a break of the connection, and two boards that share a value were tested only with a small stand-in for Arduino Cloud.
- The tests run on Windows, Ubuntu, both kinds of Mac, and in the Docker image, on [GitHub's computers](https://github.com/afzalbuilds/tuts-simulator/actions) after every change.

### Not tested yet

- **A Windows or Linux computer at home.** The tests on GitHub's computers do not show what a virus scanner does with a freshly built sketch
- The examples of the simulator next to the same circuit on a real board, one by one. The other boards than the ESP32 DevKit V1 were not compared with real ones at all
- Windows 10, and Linux systems other than Ubuntu and Debian
- Safari and Firefox
- The Arduino Uno R3, Nano, Uno R4 and Nano R4, and the Raspberry Pi Pico boards, next to real ones
- Windows 11 with **Smart App Control** switched on. It blocks programs without a signature, and a freshly built sketch has none. Use [Docker](DOCKER.md) there: the sketches then run inside of the container

## Libraries

These libraries were tested, in these versions. The examples use them: [`examples/libraries.txt`](../examples/libraries.txt).

| For | Libraries |
|---|---|
| Displays and lights | Adafruit GFX, SSD1306, ILI9341, NeoPixel · LiquidCrystal · LiquidCrystal_PCF8574 · LiquidCrystal I2C · TM1637 |
| Sensors | DHT sensor library · Adafruit BME280 · Adafruit BME680 · Adafruit BMP085 (for the BMP180) · Adafruit AHTX0 · Adafruit SHT31 · Adafruit_VL53L0X · Adafruit APDS9960 · SparkFun MAX3010x · Adafruit INA219 · Adafruit ADS1X15 · MAX6675 library · DallasTemperature, OneWire · HX711 Arduino Library · RTClib · TinyGPSPlus · ModbusMaster |
| Input | Keypad · MFRC522 |
| Radio | LoRa (by Sandeep Mistry) |
| Motors | ESP32Servo · Adafruit PWM Servo Driver |
| Internet | ArduinoJson · ArduinoHttpClient · ArduinoMqttClient · PubSubClient · ArduinoIoTCloud with its helpers |

### Other popular libraries

The examples do not use these libraries, but they were tested too, with the newest versions of December 2026:

| How | Libraries |
|---|---|
| With an automatic test, in these versions: [`test/libraries.txt`](../test/libraries.txt) | FastLED · TFT_eSPI · ESP Async WebServer · WebSockets · WiFiManager · LiquidCrystal I2C · XPT2046_Touchscreen |
| Tried once, together with the right part on the page | Displays: U8g2 · ESP8266 and ESP32 OLED driver for SSD1306 displays · Adafruit ST7735 and ST7789 · LedControl · MD_Parola with MD_MAX72XX<br>Sensors: MPU6050 · Adafruit MPU6050 · MPU6050_light · BH1750 · NewPing · DHT sensor library for ESPx<br>Input: IRremote and IRremoteESP8266 (receiving) · ESP32Encoder · RotaryEncoder · Ai Esp32 Rotary Encoder · OneButton · Bounce2 · ezButton<br>Motors: AccelStepper · Stepper<br>Other: NTPClient · TaskScheduler · Time |
| Only compiled, without an error | Blynk · ThingSpeak · UniversalTelegramBot · FirebaseClient (only on Linux and in Docker) · MQTT · ArduinoWebsockets · Adafruit SH110X · Adafruit BMP280 · DFRobotDFPlayerMini |

Three of them need a word:

- **TFT_eSPI** must know the display and its pins. Usually you change a file inside of the library for that. Here you put the file `tft_setup.h` into your sketch, see [Use the simulator](USE.md#libraries).
- **FastLED** works for lights with one data wire, for example WS2812B or SK6812. Lights with a second wire for the clock, for example APA102, stay dark.
- **Blynk** on a Mac: `BLYNK_WRITE_DEFAULT()` is not called. A function for each pin, such as `BLYNK_WRITE(V1)`, works.

Many other libraries work too, because they use the usual functions of Arduino. Some cannot work:

- **A library that writes directly into the chip**, if it has no other way.
- **A library with its own radio program**, for example NimBLE-Arduino. Use the Bluetooth library that comes with the ESP32.
- **A library that uses parts of the chip that are missing here**, for example the camera.
- **A library for MP3 files or internet radio:** nobody tried one yet.

You then see an error of the compiler, not a sketch that does strange things.

## Does not work

- **MicroPython,** also not on a Raspberry Pi Pico. The simulator only runs Arduino sketches in C++
- **Bluetooth of the Pico W and the Pico 2 W.** Not yet. Their Wi-Fi works, see [BOARDS.md](BOARDS.md#wi-fi-of-the-pico-w-and-the-pico-2-w). Arduino Cloud does not work with these boards. A warning tells you
- **Bluetooth of the Arduino Uno R4 WiFi** (`ArduinoBLE`). Not yet. Its Wi-Fi works, see [BOARDS.md](BOARDS.md#wi-fi-of-the-uno-r4-wifi). `WiFi.ping()`, a client certificate with `setEccSlot()`, `Preferences`, `WiFiFileSystem`, `SoftwareATSE` and Arduino Cloud do not work with this board. A hint tells you, and never says that it worked
- **Boards that are not in [the list](BOARDS.md)**, for example the Arduino Mega or an ESP32-S2
- Camera, Ethernet, Matter, Zigbee
- USB, except [a keyboard, a mouse, media keys and a game controller](BOARDS.md#a-usb-keyboard-or-mouse) with the ESP32-S3: no MIDI, no USB stick (`USBMSC`), no HID device of your own, no second serial port (`USBCDC`), no other keyboard layout than the American one, and no device that you plug into the board. On a Pico, `Serial` works, but a USB keyboard, mouse or drive does not: nobody gets the keys
- Some kinds of sound: MP3 files with `playMP3()` (they work in [real hardware mode](REAL-HARDWARE.md)), more than two sides (TDM), another chip that gives the clock (`I2S_ROLE_SLAVE`), raw PDM data, and sound at the two analog outputs of the first ESP32. The simulator tells you so
- `ArduinoOTA` with the Arduino IDE: the Arduino IDE does not find the simulated board in the Wi-Fi. Use **…**, **Send the sketch over Wi-Fi**
- New files for LittleFS or SPIFFS over Wi-Fi (`U_SPIFFS`), signed updates, and `httpUpdate` with `https`: not tested
- Updates from Arduino Cloud over Wi-Fi in the usual way. In [real hardware mode](REAL-HARDWARE.md) they [work](UPLOAD.md#with-arduino-cloud)
- Upload from the Arduino IDE, arduino-cli or esptool. In real hardware mode it works, when you switch on [the port of the board](UPLOAD.md). It is there for the ESP32 DevKit V1 and for the Arduino and Raspberry Pi Pico boards, and esptool works only with the ESP32. So far, these programs were tried with it only on a Mac with an Apple chip. With Docker it is not possible
- Upload from Arduino Cloud with the Arduino Cloud Agent. The agent only shows devices that are really on USB. Use updates over the air for that
- Receiving with RMT. Infrared works without it: with an interrupt as in the example **Remote control**, or with the libraries IRremote and IRremoteESP8266
- CAN with the header `esp_twai.h`, which came with ESP-IDF 5.5. Use `driver/twai.h`: most tutorials have it. CAN FD: these chips cannot do it. Other CAN chips, for example the MCP2515
- LoRaWAN, for example The Things Network: its library was not tested, and there is no gateway. The older FSK mode of the LoRa chip. Its pins DIO2 to DIO5
- Counting the PWM of a servo driver PCA9685 with a pin of the board, or measuring it with `pulseIn()`. Servos and lights at it work, and `analogRead()` gives its average
- Interrupts from the PWM that the board makes itself. The pulse counter does count these pulses, and `pulseIn()` measures them
- The check of a server by a fingerprint (`verify()` of `WiFiClientSecure`). It always says no. Use a certificate with `setCACert()`
- Several `.ino` files that use functions of each other. Here, each file is compiled for itself. Put these functions into a file `.h` or `.cpp`, or use [real hardware mode](REAL-HARDWARE.md)
- A breadboard and a capacitor. Wires go directly from pin to pin, so you do not need them here. On a real circuit you do
- The board as a helper on somebody else's I2C bus (`Wire.begin(address)`)
- Pairing and encryption for BLE, a BLE keyboard or mouse
- A name such as `esp32.local` in the browser of your computer or on your real phone. The name works in the tab **Phone**, and between the boards in all windows. The simulator does not send it into your real home network
- A board that joins the own network (access point) of another simulated board. Both can join the router
- Encrypted connections from one simulated board to another. `HTTPClient`, `WiFiClient`, UDP and ESP-NOW work between them

## Different from a real board

Many of these differences are smaller in real hardware mode: [compare them](REAL-HARDWARE.md#what-is-different-from-the-usual-way).

| Topic | Here | Real board |
|---|---|---|
| Speed | The sketch runs as fast as your computer, but a `loop()` that switches no pin runs at most about 8000 times per second | 160 or 240 MHz, a short `loop()` runs much more often |
| Memory | As much as your computer has. `ESP.getFreeHeap()` begins with the number of a small sketch on the board, and counts what your sketch takes. It falls a little faster than on the board | 300 to 400 KB. Big sketches can fail there |
| Size of the sketch | No limit | About 1.3 MB with the usual setting. Wi-Fi together with Bluetooth needs **Huge APP** in the menu **Tools > Partition Scheme** |
| Exact timing | Not exact below about one millisecond. Pulses for the parts of this simulator are exact | Exact to microseconds |
| Tasks | All tasks run at the same time, on the cores of your computer. The priority changes nothing. A deleted or suspended task stops when it waits, reads or writes the next time | Two cores, or one on the C3 and the C6. The task with the higher priority goes first |
| Stack of a task | Always big enough | Too small a number is a crash |
| A pin that switches very fast | The page draws about 30 pictures a second and shows the average, so an LED is weaker. In a `loop()` without any delay the brightness is only an estimate | The eye sees the average too |
| Analog values | With the bends of a real converter, and different for each chip. On the ESP32: 0 below about 0.14 V, 4095 from about 3.1 V, and not straight above 2.45 V. But without noise | The same bends, a little different on every board, and the value jumps by 5 to 30. See [the numbers of the other chips](REAL-HARDWARE.md#analog-inputs) |
| A pin with nothing connected | Reads LOW, and a hint appears. `analogRead` gives 0 to 9 | The same on the board that we measured. With a long wire or a finger near it, the value jumps |
| `temperatureRead()`, the temperature of the chip | Always 41 degrees, as on a real ESP32 on our table | Much warmer than the room, and not exact |
| `digitalRead()` without `pinMode()` | On the ESP32, it shows the level of the pin. On the newer chips, as on the real board | On many pins it is always LOW. Write `pinMode(pin, INPUT)` first |
| `digitalWrite()` after `analogWrite()`, `ledcAttach()` or `tone()` at the same pin | On the ESP32, it works. On the newer chips, as on the real board | It has no effect until you write `pinMode(pin, OUTPUT)` again |
| `analogRead()` at a pin with `INPUT_PULLUP` | On the ESP32, the resistor stays on. On the newer chips, as on the real board | It switches the resistor off. Write `pinMode(pin, INPUT_PULLUP)` again before the next `digitalRead()` |
| `pinMode()`, `analogRead()` or `analogWrite()` for a pin that belongs to SPI, after `SPI.begin()` | On the ESP32, SPI goes on, and a hint appears. On the newer chips, as on the real board | It takes the pin away from SPI, and then SPI does not work any more |
| `tone()` | Every pin can play. A new tone begins at once | Only one pin can play. A tone waits for the end of the one before, when that one has a length |
| Touch pins | ESP32: about 1900 without a finger, about 320 with a finger. S3: about 30,000, and about 117,000 with a finger. The numbers with a finger are estimates | On a real ESP32 we measured 1300 to 2200 without a finger. The numbers depend on the pin, on your wires and on the version of the ESP32 core. Print them first, then choose your limit |
| Fading with `ledcFade` | Works. On the ESP32, a hint appears | With version 3.3.7 of the ESP32 core, a real ESP32 stops there and the sketch does not go on. In real hardware mode it is the same. Use `ledcWrite` in small steps. On the newer chips it works in real hardware mode |
| Electricity | The page calculates voltage and current and tells you about usual mistakes. Nothing breaks, and nothing gets hot | A wrong wire can destroy a part. Check the voltages, for example of a 5 V sensor at a pin for 3.3 V |
| Flame, rain and water level sensor | Their numbers are typical ones, calculated from the circuit of the board | Every board is a little different, and so is every kind of water. Print the numbers first, then choose your limit |
| Touch display | One finger, always with the same force, and no jumping numbers. The chip of the glass does not measure its temperature and voltage. There is no slot for a memory card. In real hardware mode, T_IRQ does not go LOW for a moment during each measurement | The numbers jump a little, and every glass has others. Calibrate it, as the example or your library shows |
| Light sensor of the Cheap Yellow Display | 300 kΩ in the dark, 5 to 10 kΩ in light, as in its catalog. How much light that is, we had to guess. The slider begins at the middle again when you open the project | Every board is different. Print the numbers first, then choose your limit |
| Speaker of the Cheap Yellow Display | You hear what a passive buzzer would play. The sound is not weaker or worse through the amplifier | It is quiet, and it does not sound good |
| Speaker at an amplifier (I2S) | It comes out of your computer, about 0.2 seconds later | A small speaker has nearly no low tones, and it sounds worse |
| Microphones | They hear one tone with the slider, a clap, and a little noise of their own. They do not hear your voice. How big the numbers are comes from the data sheets of the parts | They hear the whole room, with many tones at the same time |
| The functions for sound | Real firmware with Espressif's drivers ran on the emulated chips, and answered the same: errors, times, sizes, ports, clocks. What goes to the left and to the right side follows Espressif's documents: the [guide for I2S](https://docs.espressif.com/projects/esp-idf/en/v5.5.1/esp32/api-reference/peripherals/i2s.html), and the technical reference manuals of the ESP32 (chapter 22) and of the ESP32-C3 (chapter 29) | Nobody has measured it here with a real board |
| Sensors for the air (BMP180, AHT20, SHT31, BME680) | They give the values of the sliders at once, always the same, without noise. The pin AL of the SHT31 does nothing. Nobody has compared these parts with real ones | They need minutes in a new place, their own warmth changes the temperature a little, and every measurement jumps |
| Gas sensor of the BME680 | One slider from 5 to 500 kΩ. The start value of 120 kΩ and the range are from reports of users, not from the data sheet. It does not matter how hot the heater is, and the humidity changes nothing. Only I2C works, not SPI. The library BSEC by Bosch, which calculates an air quality number, was not tested | Every sensor has other numbers. A new one needs a day or two, and after every start up to half an hour, until the number is quiet. Damp air also changes it. So compare with your own fresh air, as the example does |
| Laser sensor VL53L0X | It sees 1.26 m far, and 2 m in the mode for long distances, for everything in front of it. These numbers fit to the data sheet, for a white wall in a room. When nothing is there, the number is 8190. It always measures for 33 ms, also when the sketch asks for more exact measurements. When it measures all the time, a new value comes every 50 ms or later | Black things and sunlight make the distance much shorter, and the value jumps by some millimeters. It sees a cone of 25 degrees, not a point |
| Pulse sensor MAX30102 | A perfect finger: every heartbeat looks the same, and it never moves. How strong the light is, we had to guess. The temperature of its chip is always 27.5 °C. It has no green light. We could not read its own data sheet, so it follows the one of the MAX30105, which has the same library | The finger moves, and the numbers jump. Hold still for some seconds. Never use it for your health |
| Gesture and color sensor APDS-9960 | Every wave of a hand is a clean one. The light around it is always the same, and how near something is, we had to guess | It misses some waves. The best distance is 5 to 20 cm, and the color changes with the lamp in the room |
| Current meter INA219 and converter ADS1115 | They measure the circuit of the simulator exactly, without noise. The wires have no resistance | The last digits jump, and long wires change the numbers a little |
| PCF8574 | HIGH is a resistor of 33 kΩ to VCC. A number with several digits at its pins (without a chip like the TM1637) does not look right. The address is a setting | HIGH is a current of about 0.1 mA. The address comes from three jumpers on the module |
| Interrupt pins of the ADS1115, MAX30102 and APDS-9960 | The simulator looks 20 times in a second if something is new. When the ADS1115 measures all the time, ALRT gives at most 20 signs in a second | One sign for every measurement, up to 860 in a second |
| Driver for 16 servos PCA9685 | Exactly the frequency that the sketch asks for. All outputs begin at the same moment, also when the sketch asks for a later start | Its clock can be some percent wrong, so a servo can stop at another angle. The library has `setOscillatorFrequency()` to correct it |
| CAN bus | Whole frames, not single bits. The length of a frame, the IDs, the filters and the counters for errors follow the rules of CAN. Many frames in a row are slower than on a real bus: we measured one frame in about 1 ms, in real hardware mode about 8 ms, and a real bus with 500 kbit/s needs about 0.25 ms. When two boards send the same ID at the same moment, one goes first and nothing happens. A cable is never too long, and missing resistors at its ends change nothing | The real bus needs 120 Ω at each of its two ends, and none in between. Two boards with the same ID destroy each other's frames |
| Car with an OBD-II socket | It answers one question at a time: speed, engine speed, coolant, fuel and voltage, and it shows and deletes one error code | A real car has more computers and more values, and long answers in several frames. Many cars do not answer while the engine is off |
| LoRa radio | The time of a message, the settings and the sensitivity are from the data sheet. The distance is a simple formula: free space for the first meter, and after that ten times the distance costs 35 dB, as between houses. The distances of both radios are added. A message arrives up to 0.05 seconds late | Hills, walls and the antenna change everything, so a real message can reach much further, or not even to the next street. Only a test at the place shows it |
| Thermocouple with MAX6675 | The value of the slider at once | The probe needs a moment until it is as hot as the thing. The chip alone can be wrong by 2 degrees, and the probe adds its own error |
| Vibration sensor | It always sends the same pulses, 1 to 11 milliseconds long. Nobody measured them at a real one | Every knock looks different |
| Buttons, switches, the tilt switch and the door sensor | They open and close cleanly | They jump between open and closed for some milliseconds (they "bounce") |
| Clock DS1307 | The pin SQ gives only the slow wave, one in a second. The fast ones (4, 8 and 32 kHz) stay HIGH, and a hint tells you. `Wire.setClock(400000)` works. The memory chip that many small boards also have is not there. When you load the page again, the clock is new | SQ gives all four waves. The data sheet allows only 100 kHz for I2C. A new clock should stand still, but the shop may have set it already. SDA and SCL are at 5 V through the resistors of its board: use a level converter |
| Motor drivers L293D and L9110S | They always lose the voltage that their data sheets give for 0.6 and 0.75 A. An open input of the L293D is HIGH, one of the L9110S is LOW | With a small motor they lose less. An open input can be anything: connect all of them |
| Motors | They always have enough power | A motor or servo needs its own supply. The USB port is often too weak |
| Error messages of the compiler | From the compiler of your computer. The words can be different from the Arduino IDE | From the ESP32 compiler |
| Wi-Fi | One simulated router, 2.4 GHz | Your router |
| The web page of the board | The address is `localhost` with a number, for example `http://localhost:8080`. The sketch does not notice it. For that, the simulator adds one line of JavaScript to the page, which leads the addresses of the board to this door | The address that the board prints, for example `http://192.168.1.50` |
| The page that opens by itself | The phone in the page follows the rule of Android: it asks for a page of Google that is always empty, and an answer from 200 to 399, but not 204, means that the network has a page of its own. Nobody has compared it with a real phone | Android shows a message first, and you touch it. An iPhone has another rule, and we did not find it written down. Some phones do not open the page at all when mobile data is on |
| Two boards with the same name | The one with the lower address becomes `esp32-2`, and a hint tells you. This rule comes from the code of Espressif | The same, but nobody tells you |
| Router without internet | A connection to a name fails after seven seconds, one to an address with numbers after three. `loop()` waits so long | The same, but longer: on our board, a sketch for Arduino Cloud waited 15 seconds for each try, and 30 seconds for the first one. It depends on your router |
| ADC2 pins of the ESP32 (0, 2, 4, 12 to 15, 25 to 27) with Wi-Fi | `analogRead` gives 0 and a hint appears | Reading fails |
| `HTTPClient` | Keeps no cookies | Can keep cookies |
| Files | LittleFS, SPIFFS and FFat all work, and a hint tells you when the chosen **Partition Scheme** has no room for them on a real board. The folder `data` of your project is in the flash at once. The usual C functions, for example `fopen("/littlefs/a.txt", "r")`, do not work, only `LittleFS.open` | Copy the folder with a tool such as the [LittleFS uploader](https://github.com/earlephilhower/arduino-littlefs-upload) |
| Deep sleep | Outputs switch off. `gpio_hold_en` does not hold them | Can hold them |
| Resistors of `INPUT_PULLUP` and `INPUT_PULLDOWN` in deep sleep | They stay on | They go off, and then an open pin can wake the board at once. [BOARDS.md](BOARDS.md#deep-sleep) shows what to write |
| `long` | 64 bits on a Mac and on Linux, 32 bits on Windows | 32 bits |
| Two functions with an effect in one `Serial.printf()` | The compiler of your computer decides which one runs first. On Linux with an Intel or AMD chip it is often the last one | In our tests from left to right, but C++ does not promise it. Write each result into a variable first |
| Time from the internet | As on the board, the clock starts in 1970 and is right a moment after `configTime`, when Wi-Fi is on. The time comes from your computer, also where the network blocks time servers. On Windows it is right at once | Needs some seconds after `configTime`. If the network blocks time servers (port 123), the board gets no time and cannot connect to Arduino Cloud |
| UDP | Works between the boards in all windows, and to a server in the internet, also with its answers. A message to everybody (`255.255.255.255`) or to a group stays inside of the simulator. No other device in your home can call the board, and no message gets lost | Every device in your home can send messages to the board. Now and then one gets lost, and nobody tells you |
| A new sketch over Wi-Fi | The file `.bin` from the button **…** is not a real firmware. It has a number, and the simulator keeps the program for it, on this computer, for the 30 newest files. It is 512 KB big, whatever your sketch is. A file for a real board, or for another chip, gets a hint and the error of the real library | The file is the firmware itself. In [real hardware mode](REAL-HARDWARE.md), too |
| Summer time (`configTzTime`) | On Windows it can be wrong, because Windows does not know rules like `M3.5.0` | Right, also with such rules |

## Good to know

- One browser can have about five simulator windows open at the same time.
- A sketch that switches a pin in every `loop()` without any delay keeps one processor core of your computer busy.
- Keys are hidden in the Serial Monitor when they appear as they are. A sketch that changes a key first, for example prints it backwards, can still show it. So do not print keys. The same is true for a key in a sketch that you uploaded from another program: the simulator does not know it.
