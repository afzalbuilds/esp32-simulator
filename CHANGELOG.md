# Changes

## Next version (not released yet)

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
