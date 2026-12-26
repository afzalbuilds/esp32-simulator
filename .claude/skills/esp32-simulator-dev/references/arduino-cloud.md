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
- The library has its own network requirements page: [Configure your network for Arduino Cloud](https://support.arduino.cc/hc/en-us/articles/360017279260-Configure-your-network-for-Arduino-Cloud).
