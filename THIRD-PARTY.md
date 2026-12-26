# Software from other people

**This repository contains no code of other projects.** It has no npm packages. The drawings are our own.

The simulator uses libraries that are already on your computer. They are compiled there, unmodified. Their licenses, read on 26 December 2026:

| Library | License | Needed for |
|---|---|---|
| [DHT sensor library](https://github.com/adafruit/DHT-sensor-library) | MIT | Temperature example |
| [Adafruit Unified Sensor](https://github.com/adafruit/Adafruit_Sensor) | Apache-2.0 | Temperature example |
| [ArduinoMqttClient](https://github.com/arduino-libraries/ArduinoMqttClient) | LGPL-2.1 | Encrypted login, Arduino Cloud |
| [ArduinoIoTCloud](https://github.com/arduino-libraries/ArduinoIoTCloud) | MPL-2.0 | Arduino Cloud |
| [Arduino_ConnectionHandler](https://github.com/arduino-libraries/Arduino_ConnectionHandler) | MPL-2.0 | Arduino Cloud |
| [Arduino_DebugUtils](https://github.com/arduino-libraries/Arduino_DebugUtils) | MPL-2.0 | Arduino Cloud |
| [Arduino_CloudUtils](https://github.com/arduino-libraries/Arduino_CloudUtils) | MPL-2.0 | Arduino Cloud |

Node.js and the C++ compiler are installed by the user. They are not part of this repository either.

If you share a **compiled** sketch, you also share these libraries (on Windows also small libraries of the compiler), and their licenses apply to you. Sharing the text of a sketch has no such effect.

`examples/11-secure-login/root_ca.h` holds the public certificate "Amazon Root CA 1". It is no secret and no program.

The files in `runtime/include` have the names and functions of the Arduino core for the ESP32, so that sketches find them. The code in them was written for this project.
