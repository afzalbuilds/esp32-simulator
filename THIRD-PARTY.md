# Software from other people

**This repository contains code of other projects, for the emulated chips:**

| What | License |
|---|---|
| [avr8js](https://github.com/wokwi/avr8js) 0.21.2, the emulated chip of the Arduino Uno and the Arduino Nano. In `server/real/avr8js`, without changes, together with the license | MIT. Copyright (c) 2019-2025 Uri Shaked |
| [rp2350js](https://github.com/c1570/rp2350js) 2.0.1, the emulated chips RP2040 and RP2350 of the Raspberry Pi Pico boards. It is inside of `server/real/pico/chip-pico.wasm`, together with code of our own. Changed: `server/real/pico/prepare.mjs` lists every change. License: [rp2350js.txt](server/real/pico/licenses/rp2350js.txt) | MIT. Copyright (c) 2021-2025 Uri Shaked, Copyright (c) 2023-2026 github.com/c1570 |
| Boot ROM of the RP2350, `server/real/pico/rom-rp2350.bin`. It is the same file as `bootrom-combined.bin` in the [official release A4](https://github.com/raspberrypi/pico-bootrom-rp2350/releases/tag/A4) of Raspberry Pi, compared on 30 December 2026. `prepare.mjs` makes it from the copy in rp2350js and checks its SHA-256. It contains two libraries, armulet and Sweet B. All three licenses: [bootrom-rp2350.txt](server/real/pico/licenses/bootrom-rp2350.txt) | BSD-3-Clause, all three. Copyright 2020 (c) 2020 Raspberry Pi (Trading) Ltd., Copyright 2024 (c) 2020 Raspberry Pi (Trading) Ltd., Copyright (c) 2020 Western Digital Corporation or its affiliates |

The boot ROM of the RP2040 is not here: a part of it may only run on a real RP2040, or under the GPL. `server/real/pico/rom2040.h` was written for this project instead.

The emulated chip RA4M1 of the Arduino Uno R4 and the Nano R4, `server/real/ra4m1`, is our own, too. It was written from the public manuals of Renesas and Arm and from the sources of the Arduino package, and it contains no code of them. Its test `same.c` compares it with rp2350js.

Everything else is our own. There is nothing to install with npm. The drawings and the icons are our own. Only the letters of the page come from somebody else, see [the fonts](#the-fonts-of-the-page).

The simulator uses the real Arduino libraries, without changes. They are not in this repository. There are two ways to get them, and they are not the same for the licenses:

- **Without Docker,** the simulator downloads a library to your computer when you press **Install**, or it uses the ones of your Arduino IDE. We give you no copy.
- **The Docker image contains copies** of the libraries in the first table: the complete source, and pieces that are already compiled. It also contains other software, see [below](#the-docker-image).

## The libraries of the examples

They are in the Docker image, in `/app/libraries`, each one complete with its license. Read on 27 December 2026:

| Library | License |
|---|---|
| [Adafruit ADS1X15](https://github.com/adafruit/Adafruit_ADS1X15) | BSD-3-Clause |
| [Adafruit AHTX0](https://github.com/adafruit/Adafruit_AHTX0) | BSD-3-Clause |
| [Adafruit APDS9960 Library](https://github.com/adafruit/Adafruit_APDS9960) | BSD-3-Clause |
| [Adafruit BME280 Library](https://github.com/adafruit/Adafruit_BME280_Library) | BSD-3-Clause |
| [Adafruit BME680 Library](https://github.com/adafruit/Adafruit_BME680) | No file. The source says BSD, and the part by Bosch Sensortec BSD-3-Clause |
| [Adafruit BMP085 Library](https://github.com/adafruit/Adafruit-BMP085-Library) | No file. The source says BSD |
| [Adafruit BusIO](https://github.com/adafruit/Adafruit_BusIO) | MIT |
| [Adafruit GFX Library](https://github.com/adafruit/Adafruit-GFX-Library) | BSD-2-Clause |
| [Adafruit ILI9341](https://github.com/adafruit/Adafruit_ILI9341) | No file. The README says MIT, the source says BSD |
| [Adafruit INA219](https://github.com/adafruit/Adafruit_INA219) | BSD-3-Clause |
| [Adafruit NeoPixel](https://github.com/adafruit/Adafruit_NeoPixel) | LGPL-3.0 |
| [Adafruit PWM Servo Driver Library](https://github.com/adafruit/Adafruit-PWM-Servo-Driver-Library) | BSD-3-Clause |
| [Adafruit SHT31 Library](https://github.com/adafruit/Adafruit_SHT31) | BSD-3-Clause |
| [Adafruit SSD1306](https://github.com/adafruit/Adafruit_SSD1306) | BSD-3-Clause |
| [Adafruit Unified Sensor](https://github.com/adafruit/Adafruit_Sensor) | Apache-2.0 |
| [Adafruit_VL53L0X](https://github.com/adafruit/Adafruit_VL53L0X) | No file. The README says MIT, the source BSD, and the part by STMicroelectronics BSD-3-Clause |
| [ArduinoHttpClient](https://github.com/arduino-libraries/ArduinoHttpClient) | Apache-2.0, in the source |
| [ArduinoIoTCloud](https://github.com/arduino-libraries/ArduinoIoTCloud), [Arduino_CloudUtils](https://github.com/arduino-libraries/Arduino_CloudUtils), [Arduino_ConnectionHandler](https://github.com/arduino-libraries/Arduino_ConnectionHandler), [Arduino_DebugUtils](https://github.com/arduino-libraries/Arduino_DebugUtils) | MPL-2.0 |
| [ArduinoJson](https://arduinojson.org) | MIT |
| [ArduinoMqttClient](https://github.com/arduino-libraries/ArduinoMqttClient) | LGPL-2.1 |
| [DHT sensor library](https://github.com/adafruit/DHT-sensor-library) | MIT |
| [DallasTemperature](https://github.com/milesburton/Arduino-Temperature-Control-Library) | MIT |
| [ESP32Servo](https://github.com/madhephaestus/ESP32Servo) | LGPL-2.1 or later, in the source |
| [HX711 Arduino Library](https://github.com/bogde/HX711) | MIT |
| [Keypad](https://github.com/Chris--A/Keypad) | The license file says GPL-3.0, the source says LGPL-2.1 |
| [LiquidCrystal](https://github.com/arduino-libraries/LiquidCrystal) | LGPL-2.1 or later, in the README |
| [LiquidCrystal_PCF8574](https://github.com/mathertel/LiquidCrystal_PCF8574) | BSD-3-Clause |
| [MAX6675 library](https://github.com/adafruit/MAX6675-library) | BSD-3-Clause |
| [LoRa](https://github.com/sandeepmistry/arduino-LoRa) | MIT |
| [MFRC522](https://github.com/miguelbalboa/rfid) | Unlicense |
| [ModbusMaster](https://github.com/4-20ma/ModbusMaster) | Apache-2.0 |
| [OneWire](https://github.com/PaulStoffregen/OneWire) | MIT, in the source |
| [RTClib](https://github.com/adafruit/RTClib) | MIT |
| [Servo](https://github.com/arduino-libraries/Servo) | LGPL-2.1 or later, in the source. Only for the Arduino Uno and Nano |
| [SparkFun MAX3010x Pulse and Proximity Sensor Library](https://github.com/sparkfun/SparkFun_MAX3010x_Sensor_Library) | MIT for the code. The parts by Maxim Integrated have their own short license, similar to MIT |
| [TM1637](https://github.com/avishorp/TM1637) | LGPL-3.0 |
| [TinyGPSPlus](https://github.com/mikalhart/TinyGPSPlus) | LGPL-2.1 or later, in the source |

If you share a **compiled** sketch, you also share these libraries (on Windows also small libraries of the compiler), and their licenses apply to you. Sharing the text of a sketch has no such effect.

## Libraries that only the tests use

They are not in the image: [Async TCP](https://github.com/ESP32Async/AsyncTCP) and [ESP Async WebServer](https://github.com/ESP32Async/ESPAsyncWebServer) (LGPL-3.0), [FastLED](https://github.com/FastLED/FastLED) (MIT), [LiquidCrystal I2C](https://github.com/marcoschwartz/LiquidCrystal_I2C) (no license), [TFT_eSPI](https://github.com/Bodmer/TFT_eSPI) (MIT, BSD and FreeBSD for its parts), [WebSockets](https://github.com/Links2004/arduinoWebSockets) (LGPL-2.1), [WiFiManager](https://github.com/tzapu/WiFiManager) (MIT), [XPT2046_Touchscreen](https://github.com/PaulStoffregen/XPT2046_Touchscreen) (MIT, in the source).

## The fonts of the page

They are in `web/fonts`, without changes, together with their license. So the page needs no other server for them.

| Font | License |
|---|---|
| [Geist](https://github.com/vercel/geist-font), for the page | [OFL-1.1](web/fonts/OFL-Geist.txt) |
| [Barlow](https://github.com/jpt/barlow), for the letters in the drawing of the circuit | [OFL-1.1](web/fonts/OFL-Barlow.txt) |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | [OFL-1.1](web/fonts/OFL-JetBrains-Mono.txt) |

## The Docker image

| What | License |
|---|---|
| [Debian](https://www.debian.org) 13 with about 120 packages, among them the compiler GCC and [tini](https://github.com/krallin/tini) | Many, mostly GPL and LGPL. The text for each package is in the image, in `/usr/share/doc/<package>/copyright`. The source of each package is at [packages.debian.org](https://packages.debian.org) and [snapshot.debian.org](https://snapshot.debian.org) |
| [Node.js](https://github.com/nodejs/node) 24 | MIT, with other licenses for its parts. In the image: `/usr/share/doc/nodejs/LICENSE` |
| The Arduino libraries of the first table | See there |
| The emulated chips of the first section: avr8js, rp2350js and the boot ROM of the RP2350 | MIT, MIT and BSD-3-Clause, see [above](#software-from-other-people) |
| The simulator | [MIT](LICENSE) |

They are separate programs that come together in one image. The license of one does not change the license of another.

## Real hardware mode

[This mode](docs/REAL-HARDWARE.md) needs programs from other people. **They are not in this repository and not in the Docker image.** The simulator downloads them to your computer when you press **Download**, each one from the place where its makers offer it. If you have the Arduino IDE with the ESP32 package, it uses these and copies nothing. The licenses were read on 27 December 2026:

| What | License |
|---|---|
| [esp32sim](https://github.com/mikroverk/esp32sim) 0.5.0, the emulated chip | MIT. The file that you download is made from its source with additions of this project, for example for the parts of the circuit and for Bluetooth. There is one file for each chip: ESP32, ESP32-S3, ESP32-C3, ESP32-C6. They come from the release `chip-4` of this repository, together with the license and all our changes |
| [ROM of the ESP32, ESP32-S3, ESP32-C3 and ESP32-C6](https://github.com/espressif/esp-rom-elfs), the programs that are built into the chips | Apache-2.0 |
| [arduino-cli](https://github.com/arduino/arduino-cli) | GPL-3.0. It runs as a separate program |
| [ESP32 package for Arduino](https://github.com/espressif/arduino-esp32) | LGPL-2.1 |
| [Arduino AVR Boards](https://github.com/arduino/ArduinoCore-avr) 1.8.7, only for the Arduino Uno and Nano | LGPL-2.1. Read on 30 December 2026 |
| Its compiler [avr-gcc](https://github.com/arduino/toolchain-avr) 7.3.0 | GPL-3.0 with the exception for compiled programs. It comes with avr-libc, which has a license like BSD |
| [Arduino UNO R4 Boards](https://github.com/arduino/ArduinoCore-renesas) 1.6.0, only for the Arduino Uno R4 and the Nano R4 | LGPL-2.1 and MIT. Read on 30 December 2026. It contains other software, for example the drivers of Renesas, TinyUSB and FreeRTOS, each with its own license |
| Its compiler [GCC for Arm](https://developer.arm.com/downloads/-/gnu-rm) 7-2017q4 | GPL-3.0 with the exception for compiled programs. It runs as a separate program |
| [arduino-pico](https://github.com/earlephilhower/arduino-pico) 6.5.0 by Earle F. Philhower, only for the Raspberry Pi Pico boards | LGPL-2.1. It contains other software, for example the Pico SDK and FreeRTOS, each with its own license |
| Its tools: the compiler GCC, Python, [picotool](https://github.com/raspberrypi/picotool), pioasm and [mklittlefs](https://github.com/earlephilhower/mklittlefs) | GPL-3.0, PSF-2.0, BSD-3-Clause, BSD-3-Clause, MIT. They run as separate programs. On Linux, the Python of your system is used |
| Libraries of Espressif in this package ([ESP-IDF](https://github.com/espressif/esp-idf), Wi-Fi, Bluetooth) | Mostly Apache-2.0. The package has the list |
| Tools in this package: the compilers, [esptool](https://github.com/espressif/esptool), [mklittlefs](https://github.com/earlephilhower/mklittlefs), [mkspiffs](https://github.com/igrr/mkspiffs) | GPL-3.0 with the exception for compiled programs, GPL-2.0, MIT, MIT. They run as separate programs |

The other files in `server/real` are our own. The simulated phone was written from the public Bluetooth specification, and the memory card from the public descriptions of FAT and SD cards.

**[The port of the board](docs/UPLOAD.md)** was written from public documents, too. No code was copied:

| What | Document |
|---|---|
| The port, `server/real/port.mjs` and `server/ide/line.mjs` | The standard [RFC 2217](https://www.rfc-editor.org/rfc/rfc2217.txt) |
| The upload program, `server/ide/loader.mjs` | Espressif's description of the [serial protocol](https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/serial-protocol.html) |
| The board package and its other programs | Arduino's specifications for a [platform](https://arduino.github.io/arduino-cli/latest/platform-specification/), a [port search](https://arduino.github.io/arduino-cli/latest/pluggable-discovery-specification/) and a [monitor](https://arduino.github.io/arduino-cli/latest/pluggable-monitor-specification/) |

The description of the board in this package comes from the ESP32 package (LGPL-2.1) on your own computer. The simulator reads it there when you press **Add it to the Arduino IDE**, and we give you no copy of it.

## Data and names

- The boards in `parts/boards`: the names and numbers of the pins are facts from the pin maps of [Seeed Studio](https://wiki.seeedstudio.com/SeeedStudio_XIAO_Series_Introduction/) and from the documents of [Arduino](https://docs.arduino.cc/hardware/nano-esp32/) and [Espressif](https://docs.espressif.com). The drawings are our own, without logos. The names of the boards only say which board is meant.
- `examples/11-secure-login/root_ca.h` holds the public certificate "Amazon Root CA 1". It is no secret and no program.
- The example **Weather from the internet** asks [Open-Meteo](https://open-meteo.com). It is free without a key for non-commercial use. The data have the license [CC BY 4.0](https://open-meteo.com/en/licence).
- The simulated card reader answers the self test of its library with 64 bytes from the data sheet of the chip MFRC522.
- The files in `runtime/include` have the names and functions of the Arduino core for the ESP32, so that sketches find them. The code in them was written for this project.
