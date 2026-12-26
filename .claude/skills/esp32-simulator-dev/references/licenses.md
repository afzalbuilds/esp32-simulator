# Licenses and names

Read at the source on 26 December 2026. Check again before a release.

## Contents
- What we use
- What we do not use, and why
- Names and trademarks

## What we use

| Project | License | How |
|---|---|---|
| Our own code | MIT | Everything committed here |
| [ArduinoIoTCloud](https://github.com/arduino-libraries/ArduinoIoTCloud) | MPL-2.0 | Compiled on the user's computer, unmodified, not in this repository |
| [Arduino_ConnectionHandler](https://github.com/arduino-libraries/Arduino_ConnectionHandler), [Arduino_DebugUtils](https://github.com/arduino-libraries/Arduino_DebugUtils), [Arduino_CloudUtils](https://github.com/arduino-libraries/Arduino_CloudUtils) | MPL-2.0 | Same |
| [ArduinoMqttClient](https://github.com/arduino-libraries/ArduinoMqttClient) | LGPL-2.1 | Same |
| [DHT sensor library](https://github.com/adafruit/DHT-sensor-library) | MIT | Same |
| [Adafruit Unified Sensor](https://github.com/adafruit/Adafruit_Sensor) | Apache-2.0 | Same |

Because the libraries are fetched by the user, we distribute no copy of them. Somebody who shares a **compiled sketch** distributes LGPL code and has to follow the LGPL. Ship source, not compiled sketches.

## What we do not use, and why

| Project | License | Why not |
|---|---|---|
| Wokwi (site and simulator) | Closed, free tier for personal non-commercial use | Reason for this project. Do not copy code, name, look or file format |
| [wokwi-elements](https://github.com/wokwi/wokwi-elements) | MIT | Allowed, but own drawings avoid the likeness |
| [Velxio](https://github.com/davidmonterocrespo24/velxio) | AGPL-3.0, or a paid commercial license | Copying code would put this project under the AGPL. Good to recommend as an alternative |
| [QEMU for ESP32](https://github.com/espressif/qemu), [PICSimLab](https://github.com/lcgamboa/picsimlab) | GPL-2.0 | Could be started as a separate program, not merged |
| [ESP32 Arduino core](https://github.com/espressif/arduino-esp32) | LGPL-2.1 | Only used as API documentation, and by `check-real` on the user's computer |
| [esp32sim](https://github.com/mikroverk/esp32sim) | MIT | Possible second engine that runs the real firmware. See `DECISION.md` |

## Names and trademarks

From Arduino's guide for [websites and publications](https://www.arduino.cc/en/trademark/guides/trademark-guide-for-websites-and-publications/) and for [courses](https://www.arduino.cc/en/trademark/guides/trademark-guide-for-courses-workshops-and-tutorials/):
- Describe, do not brand: "a simulator **for** Arduino sketches" is fine. Do not start the name with Arduino and do not put it in a domain.
- Do not use the Arduino logo to identify the project.
- Say in the README that the project is not made or approved by Arduino, and add "Arduino® is a trademark of Arduino SA."

Treat Espressif, ESP32 and Wokwi the same way: name them only to describe, never as our brand, with a "not affiliated" line.
