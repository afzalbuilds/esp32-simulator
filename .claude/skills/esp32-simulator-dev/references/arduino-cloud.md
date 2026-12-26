# Arduino Cloud: what happens between sketch and server

Checked on 26 December 2026 with the library sources and a real TLS connection.

## Contents
- The way of a value
- Servers
- Expected results
- Build notes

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

- `ARDUINO_ARCH_ESP32` selects `BOARD_ESP`, `BOARD_HAS_SECRET_KEY` and `HAS_TCP` in `AIoTC_Config.h`, and also switches on wireless updates (OTA). Updates over the air are not simulated: the headers must exist, the functions must report "not supported".
- From 2.x on the library needs `Arduino_CloudUtils` (CBOR, SHA-256, retry timing).
- The library expects from `Arduino.h` alone: `esp_partition_t` (through `Esp.h`), `PRIu32` and the functions of `WCharacter.h`. Without the first one, the compiler shows about 40 errors about `ArduinoIoTCloudTCP`, which have nothing to do with the cause.
- `open_memstream.c` in `Arduino_CloudUtils` has a branch for macOS that new versions of clang refuse. The build allows it for C files of libraries. Nobody calls the function.
- On an ESP32 the library checks the certificate of the server (`setCACert(AIoTUPCert)`). `test/cloud.mjs` is only reached because `Session.servers` switches the check off for this one address.
- Rules that surprise people, read in the source and seen in the tests: after every new login the last value of the cloud wins (`CLOUD_WINS`); a Read Only value is sent once at the first login, also when it is still 0; `On change` sends at most every 500 ms; the callback runs only for values from the cloud; `CloudSchedule::isActive()` asks the internet for the time as long as it has none, so do not call it in every `loop()`.
- 2.10.0 still prints `Arduino IoT Cloud - 2.9.0` at the start. That is the text of the library, not an old copy.
- The library has its own network requirements page: [Configure your network for Arduino Cloud](https://support.arduino.cc/hc/en-us/articles/360017279260-Configure-your-network-for-Arduino-Cloud).
