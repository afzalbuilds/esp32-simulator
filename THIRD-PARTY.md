# Software from other people

**This repository contains no code of other projects.** It has no npm packages. The drawings are our own.

The simulator uses the real Arduino libraries, without changes. They are not in this repository. There are two ways to get them, and they are not the same for the licenses:

- **Without Docker,** the simulator downloads a library to your computer when you press **Install**, or it uses the ones of your Arduino IDE. We give you no copy.
- **The Docker image contains copies** of the libraries in the first table: the complete source, and pieces that are already compiled. It also contains other software, see [below](#the-docker-image).

## The libraries of the examples

They are in the Docker image, in `/app/libraries`, each one complete with its license. Read on 27 December 2026:

| Library | License |
|---|---|
| [Adafruit BME280 Library](https://github.com/adafruit/Adafruit_BME280_Library) | BSD-3-Clause |
| [Adafruit BusIO](https://github.com/adafruit/Adafruit_BusIO) | MIT |
| [Adafruit GFX Library](https://github.com/adafruit/Adafruit-GFX-Library) | BSD-2-Clause |
| [Adafruit ILI9341](https://github.com/adafruit/Adafruit_ILI9341) | No file. The README says MIT, the source says BSD |
| [Adafruit NeoPixel](https://github.com/adafruit/Adafruit_NeoPixel) | LGPL-3.0 |
| [Adafruit SSD1306](https://github.com/adafruit/Adafruit_SSD1306) | BSD-3-Clause |
| [Adafruit Unified Sensor](https://github.com/adafruit/Adafruit_Sensor) | Apache-2.0 |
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
| [MFRC522](https://github.com/miguelbalboa/rfid) | Unlicense |
| [OneWire](https://github.com/PaulStoffregen/OneWire) | MIT, in the source |
| [RTClib](https://github.com/adafruit/RTClib) | MIT |
| [TM1637](https://github.com/avishorp/TM1637) | LGPL-3.0 |
| [TinyGPSPlus](https://github.com/mikalhart/TinyGPSPlus) | LGPL-2.1 or later, in the source |

If you share a **compiled** sketch, you also share these libraries (on Windows also small libraries of the compiler), and their licenses apply to you. Sharing the text of a sketch has no such effect.

## Libraries that only the tests use

They are not in the image: [Async TCP](https://github.com/ESP32Async/AsyncTCP) and [ESP Async WebServer](https://github.com/ESP32Async/ESPAsyncWebServer) (LGPL-3.0), [FastLED](https://github.com/FastLED/FastLED) (MIT), [LiquidCrystal I2C](https://github.com/marcoschwartz/LiquidCrystal_I2C) (no license), [TFT_eSPI](https://github.com/Bodmer/TFT_eSPI) (MIT, BSD and FreeBSD for its parts), [WebSockets](https://github.com/Links2004/arduinoWebSockets) (LGPL-2.1), [WiFiManager](https://github.com/tzapu/WiFiManager) (MIT).

## The Docker image

| What | License |
|---|---|
| [Debian](https://www.debian.org) 13 with about 120 packages, among them the compiler GCC and [tini](https://github.com/krallin/tini) | Many, mostly GPL and LGPL. The text for each package is in the image, in `/usr/share/doc/<package>/copyright`. The source of each package is at [packages.debian.org](https://packages.debian.org) and [snapshot.debian.org](https://snapshot.debian.org) |
| [Node.js](https://github.com/nodejs/node) 24 | MIT, with other licenses for its parts. In the image: `/usr/share/doc/nodejs/LICENSE` |
| The Arduino libraries of the first table | See there |
| The simulator | [MIT](LICENSE) |

They are separate programs that come together in one image. The license of one does not change the license of another.

## Data and names

- `examples/11-secure-login/root_ca.h` holds the public certificate "Amazon Root CA 1". It is no secret and no program.
- The example **Weather from the internet** asks [Open-Meteo](https://open-meteo.com). It is free without a key for non-commercial use. The data have the license [CC BY 4.0](https://open-meteo.com/en/licence).
- The simulated card reader answers the self test of its library with 64 bytes from the data sheet of the chip MFRC522.
- The files in `runtime/include` have the names and functions of the Arduino core for the ESP32, so that sketches find them. The code in them was written for this project.
