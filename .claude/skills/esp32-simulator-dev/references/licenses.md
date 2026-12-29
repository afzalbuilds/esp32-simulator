# Licenses and names

Read at the source on 26 and 27 December 2026. Check again before a release.

## Contents
- What we use
- What we do not use, and why
- Names and trademarks

## What we use

`THIRD-PARTY.md` has the complete list with the license of every library. In short:

| Project | License | How |
|---|---|---|
| Our own code | MIT | Everything committed here |
| The libraries of `examples/libraries.txt` | MIT, BSD, Apache-2.0, MPL-2.0, LGPL, one GPL-3.0 (Keypad) | Unmodified, never committed. The user downloads them, **or gets them with the Docker image** |
| The libraries of `test/libraries.txt` | MIT, LGPL, one without a license (LiquidCrystal I2C) | Only for tests, never committed and **not in the image** |
| Barlow, Barlow Condensed, JetBrains Mono | OFL-1.1 | The fonts of the page, in `web/fonts` with their licenses. Do not change the files, and do not sell them alone |
| Debian, GCC, Node.js | GPL, LGPL, MIT and others | Only in the Docker image |

The Docker image distributes copies. So:

- A library goes into `examples/libraries.txt` only if its license allows a copy. "No license" means no.
- The image holds the complete source of each library with its license file, and the license texts of Debian and Node.js.
- A new library, a new package in the `Dockerfile` or a new service on the internet needs a line in `THIRD-PARTY.md` in the same change.

Somebody who shares a **compiled sketch** distributes LGPL code and has to follow the LGPL. Ship source, not compiled sketches.

## What we do not use, and why

| Project | License | Why not |
|---|---|---|
| Wokwi (site and simulator) | Closed, free tier for personal non-commercial use | Reason for this project. Do not copy code, name, look or file format |
| [wokwi-elements](https://github.com/wokwi/wokwi-elements) | MIT | Allowed, but own drawings avoid the likeness |
| [Velxio](https://github.com/davidmonterocrespo24/velxio) | AGPL-3.0, or a paid commercial license | Copying code would put this project under the AGPL. Good to recommend as an alternative |
| [QEMU for ESP32](https://github.com/espressif/qemu), [PICSimLab](https://github.com/lcgamboa/picsimlab) | GPL-2.0 | Could be started as a separate program, not merged |
| [ESP32 Arduino core](https://github.com/espressif/arduino-esp32) | LGPL-2.1 | Used as API documentation, by `check-real`, and by real hardware mode. Always on the user's computer, never in this repository |
| [esp32sim](https://github.com/mikroverk/esp32sim) | MIT | It is the emulated chip of real hardware mode. Its code and our changes to it are in a release, not in this repository. See `THIRD-PARTY.md` |

## Names and trademarks

From Arduino's guide for [websites and publications](https://www.arduino.cc/en/trademark/guides/trademark-guide-for-websites-and-publications/) and for [courses](https://www.arduino.cc/en/trademark/guides/trademark-guide-for-courses-workshops-and-tutorials/):
- Describe, do not brand: "a simulator **for** Arduino sketches" is fine. Do not start the name with Arduino and do not put it in a domain.
- Do not use the Arduino logo to identify the project.
- Say in the README that the project is not made or approved by Arduino, and add "Arduino® is a trademark of Arduino SA."

Treat Espressif, ESP32 and Wokwi the same way: name them only to describe, never as our brand, with a "not affiliated" line.
