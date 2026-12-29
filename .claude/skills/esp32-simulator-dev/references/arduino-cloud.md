# Arduino Cloud: what happens between sketch and server

Checked on 26 December 2026 with the library sources and a real TLS connection.

## Contents
- The way of a value
- Servers
- Expected results
- Build notes
- Updates over the air

## The way of a value

`ArduinoCloud.update()` runs a state machine: connect Wi-Fi, set the clock, connect MQTT over TLS, attach the Thing, then exchange values as CBOR messages. We run Arduino's own library for all of this and only supply the layer below: `WiFi`, `WiFiClientSecure`, `WiFiUDP`, time and random numbers.

TLS is done by Node in `server/netbridge.mjs`, with certificate checking **on**. The sketch talks to the bridge through a TCP connection on 127.0.0.1 that needs the password of this run. Do not switch off certificate checks to make a test pass.

## Servers

| Host and port | Used for |
|---|---|
| `iot.arduino.cc:8884` | Boards that log in with Device ID and Secret Key, such as the ESP32. Public Amazon certificate, TLS 1.2 |
| `iot.arduino.cc:8885` | Boards with a secure element. Refuses a connection without a client certificate |

Both constants are in `ArduinoIoTCloudTCP.h`.

## Expected results

| Keys | Result | Meaning |
|---|---|---|
| Placeholders | `could not connect to iot.arduino.cc:8884`, `Error: 5` | Pass for tests. MQTT code 5 is "not authorized", so DNS, TLS and MQTT work |
| Placeholders | `Error: -2` or a timeout | Fail. The connection itself does not work |
| Real, from the user | Connected, Thing ID printed | Only the user can run this |

Do not call the simulator "works with Arduino Cloud" until a user has seen the last row.

## Build notes

- `ARDUINO_ARCH_ESP32` selects `BOARD_ESP`, `BOARD_HAS_SECRET_KEY` and `HAS_TCP` in `AIoTC_Config.h`, and also switches on wireless updates (OTA). In the usual way, updates over the air are not simulated: the headers must exist, the functions must report "not supported". In real hardware mode they work, see below.
- From 2.x on the library needs `Arduino_CloudUtils` (CBOR, SHA-256, retry timing).
- The library expects from `Arduino.h` alone: `esp_partition_t` (through `Esp.h`), `PRIu32` and the functions of `WCharacter.h`. Without the first one, the compiler shows about 40 errors about `ArduinoIoTCloudTCP`, which have nothing to do with the cause.
- `open_memstream.c` in `Arduino_CloudUtils` has a branch for macOS that new versions of clang refuse. The build allows it for C files of libraries. Nobody calls the function.
- On an ESP32 the library checks the certificate of the server (`setCACert(AIoTUPCert)`). `test/cloud.mjs` is only reached because `Session.servers` switches the check off for this one address.
- Rules that surprise people, read in the source and seen in the tests: after every new login the last value of the cloud wins (`CLOUD_WINS`); a Read Only value is sent once at the first login, also when it is still 0; `On change` sends at most every 500 ms; the callback runs only for values from the cloud; `CloudSchedule::isActive()` asks the internet for the time as long as it has none, so do not call it in every `loop()`.
- 2.10.0 still prints `Arduino IoT Cloud - 2.9.0` at the start. That is the text of the library, not an old copy.
- The library has its own network requirements page: [Configure your network for Arduino Cloud](https://support.arduino.cc/hc/en-us/articles/360017279260-Configure-your-network-for-Arduino-Cloud).

## Updates over the air

Read in the source of version 2.10.0, and tried on 28 December 2026 in real hardware mode, first against a stand-in on this computer, then with the real Arduino Cloud. The steps for users are in `docs/UPLOAD.md`.

1. After the login, the board sends `OtaBeginUp` (CBOR tag 0x010000) with the SHA-256 of the sketch that runs.
2. The cloud answers with `OtaUpdateCmdDown` (0x010100): an id, an address, and the SHA-256 of the old and of the new sketch.
3. The board loads the file, writes it into the other half of its flash memory, and sends `OtaProgressCmdUp` (0x010200) on the way. Then it restarts and logs in again.

- The address must begin with `https`, and the certificate of its server must fit to the list `AIoTUPCert` of the library.
- The library looks for the header `Content-Length` in exactly this spelling. With `content-length` it stops with the error -11.
- The file is not the `.bin` of the compiler. It is packed (LZSS), behind a head with its length, its CRC32, the magic number `0x45535033` and a version of 8 bytes.
- The flash memory needs two places for a sketch, so the partition schemes **No OTA** and **Huge APP** do not work.
- Arduino's page [Over-the-air updates](https://docs.arduino.cc/arduino-cloud/sketches-editor/upload-over-the-air/) says which boards and plans have them.

What the real Arduino Cloud did, on a Mac with an Apple chip:

| The board | Arduino Cloud | Result |
|---|---|---|
| Real hardware mode, sketch from the simulator | A changed sketch | Works: 33 to 45 seconds from the finished sketch until the board is online again (4 times) |
| Real hardware mode, sketch that came from Arduino Cloud | A changed sketch | Works (52 seconds). So an updated board can update itself again |
| The same, then **EN** | | The board keeps the sketch from Arduino Cloud |
| Usual mode | The same sketch, or a changed one | `Over-The-Air upload pending...`. The library finds no second place for a sketch (`esp_partition_find_first`), so it never sends `OtaBeginUp` |
| Usual mode, then real hardware mode | The update waits | It does not arrive, not in 4 minutes and not after a restart. After cancelling, the next upload works |

- The chip program was `chip-2`, and once `chip-3`. Both work.
- Arduino Cloud compiled with the ESP32 package **2.0.17** (ESP-IDF 4.4.7). The bootloader and the partition table on our board are from 3.3.7. They fit together.
- The page of the Thing has a list **OTA Updates** with the result of each one. In the simulator, the page says that the board runs another firmware now.
- Network name, password and key are compiled into the sketch by Arduino Cloud. They come from **Change Network** of the device, so it must be `Simulator-WiFi` there.
- There is no automatic test for this: it needs an account, a key and a plan. `Update` over a web page has one (`update`, `update-other`). To try it again, ask the user for a test device of its own. Never use a device that belongs to a real board or a course.
