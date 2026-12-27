# What the simulator can and cannot do

The simulator does not copy the chip. It compiles your sketch for your computer and answers the calls to the ESP32 itself. **A sketch that works here should still be tried on a real board.**

## Tested

- `setup`, `loop`, `delay`, `millis`, digital and analog pins, PWM, `tone`, Serial, `String`
- Wi-Fi: connect, wrong password, lost router, reconnect, signal strength
- Encrypted connections with certificate check, to the Arduino Cloud server and others
- Arduino's own Wi-Fi library `Arduino_ConnectionHandler` 1.2.0, with a router break
- The complete library `ArduinoIoTCloud` 2.10.0 with `Arduino_ConnectionHandler` 1.3.0 and `Arduino_CloudUtils` 1.2.1
- **The real Arduino Cloud**, on a Mac, with a device of its own: the login, sensor values on a dashboard, and a switch on a dashboard that turns on a light. Also with the two files exactly as Arduino Cloud wrote them. With a wrong key the server answers `Error: 5` (not authorized), as it should
- Colors, schedules, a break of the connection, and two boards that share a value: only with a small stand-in for Arduino Cloud on this computer
- DHT22 with the library from Adafruit 1.4.6
- `Preferences`, `ESP.restart`, reason of the restart, watchdog, `Ticker`
- PubSubClient 2.8 with `WiFiClientSecure`, the right and a wrong certificate
- Interrupts from a pin, and UDP as a client
- Two boards in two browser windows
- All of this on Windows, Ubuntu and both kinds of Mac, on [GitHub's computers](https://github.com/afzalbuilds/esp32-simulator/actions/workflows/test.yml) after every change

## Not tested yet

- **A Windows or Linux computer at home.** The tests on GitHub's computers do not show what a virus scanner does with a freshly built sketch
- Windows 10, and Linux systems other than Ubuntu
- Safari and Firefox
- Windows 11 with **Smart App Control** switched on. It blocks programs without a signature, and a freshly built sketch has none. The way with WSL is in [INSTALL.md](INSTALL.md#if-it-does-not-work-on-windows)

## Does not work

- **MicroPython.** The simulator only runs Arduino sketches in C++. Use a real board for it
- `FreeRTOS` tasks (`xTaskCreate`). Only `vTaskDelay` and `xTaskGetTickCount` are there
- I2C, SPI, displays, servo motors, SD cards, `HTTPClient`, web servers on the board, ESP-NOW
- Bluetooth, camera, deep sleep, touch pins, the DAC
- Updates over Wi-Fi (OTA). The simulated board says that it has no space for them

## Different from a real board

| Topic | Here | Real board |
|---|---|---|
| Speed | The sketch runs as fast as your computer, but a `loop()` that switches no pin runs at most about 8000 times per second | 240 MHz, a short `loop()` runs much more often |
| Memory | As much as your computer has. `ESP.getFreeHeap()` gives an invented number | About 300 KB. Big sketches can fail there |
| Exact timing | Not exact below about one millisecond | Exact to microseconds |
| A pin that switches very fast | The page draws about 30 pictures a second and shows the average, so an LED is weaker. In a `loop()` without any delay the brightness is only an estimate | The eye sees the average too |
| Analog values | Clean and linear | With noise, and not linear near 0 and 3.3 V |
| Error messages of the compiler | From the compiler of your computer. The words can be different from the Arduino IDE | From the ESP32 compiler |
| Wi-Fi | One simulated router, 2.4 GHz | Your router |
| Router without internet | Each connection fails after seven seconds. `loop()` waits so long | The same, but it can also take much longer. It depends on your router |
| ADC2 pins (0, 2, 4, 12 to 15, 25 to 27) with Wi-Fi | `analogRead` gives 0 and a hint appears | Reading fails |
| `long` | 64 bits on a Mac and on Linux, 32 bits on Windows | 32 bits |
| Time from the internet | It comes from the clock of your computer and is right at once, also where the network blocks time servers | Needs some seconds after `configTime`. If the network blocks time servers (port 123), the board gets no time and cannot connect to Arduino Cloud |
| UDP | Can only send and get answers. Nobody can call the board | Both directions |
| Summer time (`configTzTime`) | On Windows it can be wrong, because Windows does not know rules like `M3.5.0` | Right, also with such rules |

## Good to know

- One browser can have about five simulator windows open at the same time.
- A sketch that switches a pin in every `loop()` without any delay keeps one processor core of your computer busy.
- Keys are hidden in the Serial Monitor when they appear as they are. A sketch that changes a key first, for example prints it backwards, can still show it. So do not print keys.
