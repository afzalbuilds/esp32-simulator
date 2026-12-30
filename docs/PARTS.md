# The parts

There are 86 parts. Every part has an example that runs in the automatic test. The last column says which one.

Press **Add part** to choose one. Click a part to change its settings, for example the color of an LED. If something is wrong with a part, the page says it.

## The board

The usual one is the **ESP32 DevKit V1** with 30 pins, as printed on the board. You can also choose one of twenty-one other boards, for example the **ESP32-S3-DevKitC-1**, the **Arduino Nano ESP32**, the **Cheap Yellow Display**, the **ESP32-C3 SuperMini**, a **XIAO**, an **Arduino Uno R3**, an **Arduino Uno R4** or a **Raspberry Pi Pico**. [BOARDS.md](BOARDS.md) shows how, and what is different.

Click **EN** to restart the board. On other boards, this button has the name **RST** or **R**. Hold **BOOT** to pull its pin to LOW: GPIO 0 on the ESP32 and the S3, GPIO 9 on the C3 and the C6. In a sketch, `BOOT_PIN` is the right number on every board with this button. On a XIAO, it has the name **B**. The Arduino Nano ESP32 and the boards of Arduino do not have it. A Raspberry Pi Pico has the button **BOOTSEL** in its place.

The official boards of Espressif with a newer chip have a light that can show every color. It is a part of the board, so you do not connect anything: `rgbLedWrite(RGB_BUILTIN, 0, 60, 0)` is green. Example: **ESP32-S3-DevKitC-1: RGB light**.

The Arduino Nano ESP32 has three lights in one, for red, green and blue: `LED_RED`, `LED_GREEN` and `LED_BLUE`. Each one is on at LOW. Example: **Arduino Nano ESP32: color mixer**.

The Arduino Nano R4 has three lights in one, too: `LEDR`, `LEDG` and `LEDB`. Each one is on at LOW. Example: **A button for colors (Nano R4)**.

The Arduino Uno R4 WiFi has a matrix of 12 x 8 red lights on the board. The library `Arduino_LED_Matrix` switches it. Example: **Pictures on the light matrix (Uno R4 WiFi)**.

The Cheap Yellow Display has many parts on the board: a touch display, a slot for a memory card, a light sensor, three lights in one, and a socket for a small speaker. [Its pins](BOARDS.md#the-cheap-yellow-display) are in a table. The button **Turn** turns the board, so that you can read the picture. Example: **Cheap Yellow Display: panel**.

The XIAO ESP32S3 Sense has a microphone and a slot for a memory card on the board. The sliders and the button **Clap** above it are the sound that the microphone hears. Example: **Voice recorder**.

## Lights and sound

| Part | Pins | Settings | Good to know | Example |
|---|---|---|---|---|
| LED | +, − | Color | Without a resistor it warns you. It also sees when the LED is the wrong way round | Blink |
| RGB LED | R, −, G, B | | Common minus. Each color needs its own resistor | RGB light |
| NeoPixel LEDs (WS2812) | GND, 5V, DIN, DOUT | Strip, ring, matrix or one LED | Connect DOUT with the next DIN for a longer chain | LED ring and rotary knob |
| Buzzer | +, − | Active or passive | You hear it when **Sound** is on. A passive one needs `tone()` | Motion alarm |
| Amplifier MAX98357A with a speaker | LRC, BCLK, DIN, GAIN, SD, GND, VIN | | I2S. You hear it when **Sound** is on. GAIN and SD can stay without a wire. [More below](#sound-with-i2s) | Melody from a real speaker |

## Inputs

| Part | Pins | With the mouse | Example |
|---|---|---|---|
| Push button | 1, 1, 2, 2 | Hold the button down | Button and light |
| Slide switch | 1, 2, 3 | Click it | Street light |
| Slider (potentiometer) | GND, SIG, VCC | Drag the slider | Slider and brightness |
| Joystick | GND, +5V, VRx, VRy, SW | Drag the stick, click it to press | Color display, joystick |
| Keypad 4×4 | R1 to R4, C1 to C4 | Click the keys | Door lock with a code |
| Rotary encoder | GND, +, SW, DT, CLK | Click the two arrows, or press the knob | LED ring and rotary knob |
| Touch field | pad | Hold it | Touch lamp |

## Sensors

### Temperature and air

| Part | Pins | With the mouse | Good to know | Example |
|---|---|---|---|---|
| DHT22, DHT11 | +, OUT, − | Two sliders | The DHT11 measures only whole degrees | Temperature and humidity |
| DS18B20 | GND, DATA, VCC | Slider | DATA needs a resistor of 4.7 kΩ to VCC, or it warns you. Several sensors can share one pin | Two kinds of thermometers |
| Thermistor 10 kΩ (NTC) | two ends | Slider | Build a voltage divider with a resistor | Two kinds of thermometers |
| BME280, BMP280 | VCC, GND, SCL, SDA | Three sliders | I2C, address 0x76 or 0x77. The BMP280 has no humidity | Weather station |
| BMP180 (GY-68) | VIN, GND, SCL, SDA | Two sliders | I2C, address 0x77, always. It has no humidity. Its library has the name of the older BMP085 | How high am I? |
| AHT20 | VIN, GND, SCL, SDA | Two sliders | I2C, address 0x38, always | Open the window? |
| SHT31 | VIN, GND, SCL, SDA, AD, AL | Two sliders | I2C, address 0x44, or 0x45 with AD at 3V3 | Open the window? |
| BME680 | VCC, GND, SCL, SDA, SDO, CS | Four sliders | I2C, address 0x77, or 0x76 with SDO at GND. It also measures the gas in the air: a high number is fresh air. Leave CS without a wire | Is the air good? |
| Thermocouple with MAX6675 | GND, VCC, SCK, CS, SO | Slider up to 1000 °C. Click the button to take the probe off | Wait at least 250 ms between two readings. Every reading stops the measurement | Oven thermometer |
| Gas and smoke sensor MQ-2 | VCC, GND, DO, AO | Slider | Needs 5 V. DO is LOW when there is gas | Gas alarm |

On the newer boards in these tables (BMP180, AHT20, SHT31, BME680, MAX6675, VL53L0X, INA219, ADS1115, MAX30102 and APDS-9960), the pins can be in another order, or have a name such as VCC or 3V3 for VIN. Read what is printed on yours.

### Movement and distance

| Part | Pins | With the mouse | Good to know | Example |
|---|---|---|---|---|
| Distance sensor HC-SR04 | VCC, TRIG, ECHO, GND | Slider | The 5 V type gives 5 V at ECHO: too much for the ESP32, and it warns you. The type HC-SR04P works with 3.3 V | Parking sensor |
| Laser distance sensor VL53L0X | VIN, GND, SCL, SDA, GPIO1, XSHUT | Slider | I2C, address 0x29. It sees 1.2 m far, or 2 m in the mode for long distances. For two of them, [see below](#two-laser-sensors) | Laser ruler, Count people at a door |
| Motion sensor (PIR) | VCC, OUT, GND | Click **Move** | Needs 5 V | Motion alarm |
| Obstacle sensor (infrared, FC-51) | OUT, GND, VCC | Slider: how near something is | OUT is **LOW when something is near**. How far it sees is a setting. On the real board it is the small screw | Line robot |
| Line sensor (TCRT5000) | G, V+, S | Click it: the black line moves | S is **HIGH on a black line**, and LOW on a white floor | Line robot |
| Door sensor (reed switch MC-38) | two wires | Click it: the door opens | Use `INPUT_PULLUP`: door closed is LOW, door open is HIGH | Door alarm |
| Magnet sensor (hall, 49E) | −, +, S | Slider: the magnet | S is analog. Without a magnet it has half of the supply. A south pole makes it higher, a north pole lower | Magnet |
| Tilt switch (SW-520D) | two legs | Slider: the angle | Use `INPUT_PULLUP`: upright is LOW, on its side is HIGH | Do not touch |
| Vibration sensor (SW-420) | DO, GND, VCC | Hold **Shake** | DO is LOW at rest, and gives very short HIGH pulses. Count them with an interrupt | Do not touch |
| Gesture and color sensor APDS-9960 | VIN, GND, SCL, SDA, INT | Click an arrow: a hand moves over it. Sliders: how near something is, and its color | I2C, address 0x39, always. Only 3.3 V. INT needs `INPUT_PULLUP` or the resistor on its board | Wave your hand |
| MPU-6050 motion sensor | VCC, GND, SCL, SDA | Two sliders tip it | I2C, address 0x68 or 0x69 | Which way is up? |

### Light, water and more

| Part | Pins | With the mouse | Good to know | Example |
|---|---|---|---|---|
| Light sensor board | VCC, GND, DO, AO | Slider | DO is HIGH when it is dark. The limit is a setting | Gas alarm |
| Light resistor (LDR) | two ends | Slider | Build a voltage divider with a resistor | Street light |
| BH1750 light sensor | VCC, GND, SCL, SDA | Slider | I2C, address 0x23 or 0x5C | Weather station |
| Flame sensor | AO, DO, GND, VCC | Slider: the fire | DO is **LOW when there is fire**, and AO falls. The limit is a setting | Flame alarm |
| Soil moisture sensor | GND, VCC, AOUT | Slider | **Wet soil gives a low value**, as with the real capacitive sensor | Watering a plant |
| Soil probe with RS485 | A, B, V+, GND | Two sliders | It measures water and temperature, and speaks Modbus over two wires, see [RS485](#rs485). It needs 3.6 V or more. The address and the speed are settings | Soil probe with RS485 |
| Rain sensor | AO, DO, GND, VCC | Slider: the rain | DO is **LOW when it is wet**, and AO falls. The limit is a setting | Rain and water tank |
| Water level sensor | S, +, − | Slider: the water | S rises with the water, but not in a straight line. With 3.3 V it ends at about 1.5 V | Rain and water tank |
| Scale: load cell with HX711 | GND, DT, SCK, VCC | Slider | | Kitchen scale |
| Microphone INMP441 | SCK, WS, L/R, SD, VDD, GND | Two sliders: how loud, and which tone. Click **Clap** | I2S, only 3.3 V. Connect L/R with GND or with 3V3. [More below](#sound-with-i2s) | Clap switch: microphone |
| Pulse sensor MAX30102 | VIN, GND, SCL, SDA, INT | Click **Put a finger on it**. Two sliders: pulse and oxygen | I2C, address 0x57, always. The SparkFun library for the MAX30105 works with it, but there is no green light. The first value of the library is old: throw it away. **It is not a medical device** | Feel the heartbeat |
| Current meter INA219 | VCC, GND, SCL, SDA, VIN+, VIN− | | I2C, address 0x40, 0x41, 0x44 or 0x45. It goes **into** the plus wire: from the supply to VIN+, from VIN− to the part. Up to 3.2 A | How much power? |
| Analog converter ADS1115 | VDD, GND, SCL, SDA, ADDR, ALRT, A0 to A3 | | I2C, 16 bits. The address is 0x48, or 0x49 with ADDR at VDD, 0x4A at SDA, 0x4B at SCL. No input may get more than VDD | Measure exactly |
| DS3231 clock | VCC, GND, SCL, SDA | | I2C. It keeps the time when the board is off | Digital clock |
| DS1307 clock | SQ, SCL, SDA, VCC, GND | | I2C, **needs 5 V** at VCC, for example from VIN. With 3.3 V it does not answer. A new one stands still until your sketch sets the time. 56 bytes of memory that the battery keeps. SQ gives one wave in a second, and needs `INPUT_PULLUP` | Clock with its own battery |

### Boards that look the same

Many companies make the small sensor boards of the kits, and they are not all the same:

- **The pins can be in another order.** Read the names on your board, not the order of the wires in a picture.
- **DO can say the opposite.** The flame, rain, obstacle and gas sensor here say LOW for yes, as most boards do. Others say HIGH, for example the flame sensor with the name KY-026. Try it once: `Serial.println(digitalRead(27));`
- **The limit of DO is a small blue screw.** Turn it slowly until the lamp on the board changes. In the simulator it is the setting **Limit in %**.
- **Water and current together destroy the copper** of a rain or water level sensor. Give it power only while you measure, as the example **Rain and water tank** does.

## Outputs and motors

| Part | Pins | Good to know | Example |
|---|---|---|---|
| Relay module 5 V | VCC, GND, IN, NO, COM, NC | Needs 5 V. It switches with HIGH or with LOW: a setting | Relay and fan |
| Fan 5 V, water pump 5 V | +, − | Too weak from a GPIO pin. Use a relay or a transistor, and a power supply | Watering a plant |
| Servo motor | GND, 5V, PWM | Needs 5 V | Door lock with a code |
| Driver for 16 servos PCA9685 | GND, OE, SCL, SDA, VCC, V+, and PWM, V+, GND for each servo | I2C, address 0x40, or another one as a setting. VCC gets 3.3 V, and V+ gets 5 to 6 V from a power supply for the servos. It can also dim lights: each output has a resistor of 220 Ω. Its library is Adafruit PWM Servo Driver | Many servos, two pins |
| DC motor | A, B | For 3, 5, 6 or 12 V. With minus and plus swapped it turns the other way | Robot car |
| Motor driver L298N | ENA, IN1 to IN4, ENB, OUT1 to OUT4, 12V, GND, 5V | Loses about 1.5 V, as the real one | Robot car |
| Motor driver chip L293D | EN1, IN1, O1, GND, GND, O2, IN2, VS (legs 1 to 8), EN2, IN3, O3, GND, GND, O4, IN4, VCC (legs 9 to 16) | VCC needs 5 V for the chip, VS 4.5 to 36 V for the motors. O1 to O4 are the outputs. It loses about 2.6 V, so take 6 V or more for a 5 V motor. 0.6 A for each output | Motor with a chip |
| Motor driver L9110S (HG7881) | B-IA, B-IB, GND, VCC, A-IA, A-IB, and two screws for each motor | 2.5 to 12 V. Two pins for each motor: one gets the speed, the other one stays LOW. 0.8 A for each motor. On your board, the pins can be in another order | Small robot |
| Stepper motor 28BYJ-48 with driver | IN1 to IN4, −, + | 4096 half steps for one turn. Too fast, and it stands still | Stepper motors |
| Stepper motor with driver A4988 | EN, STEP, DIR, VDD, GND, VMOT | VMOT needs its own supply of 8 V or more | Stepper motors |

## Displays

| Part | Pins | Settings | Good to know | Example |
|---|---|---|---|---|
| OLED 128×64 or 128×32 | GND, VCC, SCL, SDA | Address, chip, color | I2C, SSD1306 or SH1106 | OLED display |
| LCD 16×2 or 20×4 with I2C | GND, VCC, SDA, SCL | Size, address, color | Needs 5 V | LCD with two wires |
| LCD 16×2, single wires | VSS, VDD, V0, RS, RW, E, D0 to D7, A, K | Color | V0 is the contrast. Connect RW with GND | LCD with many wires |
| TFT color display | VCC, GND, CS, RST, DC, MOSI, SCK, LED, MISO | ILI9341, ST7789 or ST7735 | SPI. Connect LED with 3V3, or it stays dark | Color display, joystick |
| Touch display (TFT, SPI) | as printed, 14 pins | How it lies on the table | ILI9341 with 240×320 points, and the touch chip XPT2046. Connect LED with 3V3, or it stays dark. [More below](#touch-display) | Dimmer on a touch display |
| Seven-segment display | a to g, dp, COM | One or four digits, common + or − | Each segment needs a resistor | Seven-segment counter |
| 4-digit display TM1637 | CLK, DIO, VCC, GND | Color | | Digital clock |
| LED matrix 8×8 MAX7219 | VCC, GND, DIN, CS, CLK, DOUT | 1, 2 or 4 modules | Needs 5 V | LED matrix |

### Touch display

Start the sketch, then press on the picture with the mouse and move it: this is your finger. With the keyboard, press Tab until the ring is on the display. Move it with the arrow keys, and hold the space bar to touch. With Shift, it moves only one point.

- **Two chips:** the display and the glass have their own pins for SPI. Both can use the same pins of the board: SCK with T_CLK, SDI with T_DIN, and SDO with T_DO. Only CS and T_CS must be different. T_IRQ is LOW while a finger is there.
- **Its position:** `setRotation()` turns the picture. So the display must lie on the table in the same way. If not, the page tells you which position to choose.
- **Its numbers:** the glass does not know the points of the picture. It measures numbers from about 200 to 3800, and every glass has others. So you must find the numbers of your own display. The example shows how.
- **With the library TFT_eSPI:** add `#define TFT_MISO 19` and `#define TOUCH_CS 22` to the file [`tft_setup.h`](USE.md#libraries). `tft.calibrateTouch()` finds the numbers, `tft.setTouch()` uses them, and `tft.getTouch()` tells you where the finger is.

### Two laser sensors

Every VL53L0X begins with the address 0x29, and two parts with the same address cannot work together. XSHUT helps: at LOW, the sensor sleeps and does not answer. So hold both XSHUT pins at LOW, wake the first sensor, and give it a new address with `begin(0x30)`. Then do the same with the second one and 0x31. The sensor forgets its new address when it sleeps or has no power, so do this at every start. The example **Count people at a door** shows it.

GPIO1 is LOW while a new measurement waits. With `setGpioConfig()` and `setInterruptThresholds()`, it can also wait until something is nearer or farther than your limit.

### Sound with I2S

A buzzer only beeps. With I2S, the sketch sends the sound itself, as thousands of numbers in a second. An amplifier makes it strong enough for a speaker. A microphone does the opposite: it sends numbers to the sketch.

Both parts need three pins of the board. One gives the clock (BCLK or SCK), one says left or right (LRC or WS), and one has the numbers (DIN or SD). The sketch names them: `I2S.setPins(26, 25, 22)` means clock, left or right, data out. A fourth number is the pin for data in. When a wire is at another pin than the sketch says, the page tells you.

**The amplifier MAX98357A** plays 8000, 16000, 32000, 44100 or 48000 numbers in a second. With another speed, for example 22050, the page warns you: the maker does not promise that it works. Two of its pins change how it plays:

| Wire | What you get |
|---|---|
| SD without a wire | Both sides together |
| SD at GND | It is off |
| SD at 3V3 | Only the left side |
| GAIN without a wire | Normal: 9 dB |
| GAIN at GND | Louder: 12 dB. With a resistor of 100 kΩ in this wire, the loudest: 15 dB |
| GAIN at VIN | Quieter: 6 dB. With a resistor of 100 kΩ in this wire, the quietest: 3 dB |

**The microphone INMP441** needs 3.3 V, never 5 V.

- L/R says on which side it speaks: at GND on the left one, at 3V3 on the right one. So two microphones can share the other wires.
- Take 32 bits: `I2S.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO)`.
- After the start it gives only zeros for about a quarter of a second, as the real one does.

**The microphone of the XIAO ESP32S3 Sense** is on the board: `I2S.setPinsPdmRx(42, 41)`. The middle of its numbers is not 0. So take the average away before you measure how loud it is.

**A speaker and a microphone together** can share the two wires for the clock and for left or right. Then use one object, and give it four pins: `I2S.setPins(26, 25, 22, 33)`. Both have the same speed and the same number of bits then. For different ones, use two objects, each with its own pins: `I2SClass speaker, mic;`.

**A tutorial with `#include "driver/i2s.h"`** uses the older way. It works here, too. But version 4.0 of the ESP32 package does not have it any more, so take `ESP_I2S.h` for a new sketch.

## Chips and modules

| Part | Pins | Good to know | Example |
|---|---|---|---|
| 74HC595 | as printed | Eight more outputs. OE needs GND, MR needs VCC | Seven-segment counter |
| 74HC165 | as printed | Eight more inputs. CE needs GND | More inputs with a chip |
| PCF8574 | VCC, GND, SDA, SCL, INT, P0 to P7 | I2C, eight more pins, for inputs and outputs. The address is 0x20 to 0x27, or 0x38 to 0x3F for the PCF8574A. Connect an LED between VCC and the pin: LOW turns it on. HIGH gives only 0.1 mA, so a button to GND works without a resistor. INT is LOW when an input has changed | Eight more pins |
| microSD card | VCC, GND, MISO, MOSI, SCK, CS | SPI. The files of the card are in the tab **Files** | Data logger |
| LoRa radio SX1278 | 3V3, GND, RST, DIO0, DIO1, NSS, SCK, MOSI, MISO | SPI, only 3.3 V. It talks to the LoRa radios of your other windows. The setting "Frequency" chooses the radio: 433 MHz, or 868 and 915 MHz. Which one you may use depends on your country, and also how long you may send. The slider says how far away the radio is. Click on the antenna to take it off. Its library is LoRa | Messages with LoRa |
| RFID card reader RC522 | SCK, MOSI, MISO, IRQ, GND, RST, 3.3V, SDA | SPI, only 3.3 V. Hold the card or the key ring to it with the mouse. Their numbers are settings | Door with a card |
| GPS receiver NEO-6M | VCC, RX, TX, GND | The place is a setting. Click **Open sky** to switch it to **No sky**: then it finds nothing | Where am I? |
| Infrared receiver with remote | OUT, GND, VCC | Click the buttons of the remote control | Remote control |
| Serial terminal | RX, TX, GND | A small window that stands for another device with a serial port | Two boards talk |
| RS485 module | RO, RE, DE, DI, VCC, B, A, GND | For long cables. With the chip MAX3485 it works with 3.3 V. The MAX485 needs 5 V, and then RO gives 5 V: too much for the ESP32, and it warns you. See [RS485](#rs485) | Soil probe with RS485 |
| CAN module SN65HVD230 | 3V3, GND, CTX, CRX, CANH, CANL | Only 3.3 V. CTX goes to the TX pin of the sketch, CRX to its RX pin: not crossed, as with a serial port. It counts the messages. See [CAN bus](#can-bus) | Two boards on a CAN bus |
| CAN cable to other boards | CANH, CANL | The cable goes to the boards in your other windows. Connect CANH with CANH, CANL with CANL | Two boards on a CAN bus |
| Car with an OBD-II socket | CANH, CANL | Its sliders are speed, engine speed, coolant and fuel. It answers the usual questions of a tester. Click **Ignition** to switch it off, and **No trouble code** to give it a fault. The speed of its bus is a setting | Ask a car (OBD-II) |

### CAN bus

CAN is the network inside of cars and machines. All boards share two wires, CANH and CANL. A message has an ID and up to 8 bytes. When two boards talk at the same moment, the lower ID goes first, and the other one tries again by itself.

The driver is in the ESP32 package, so you need no library: `#include "driver/twai.h"`. Espressif calls CAN "TWAI". Nearly every ESP32 has a controller for it, and the ESP32-C6 has two. But every board also needs a module, because the pins of the chip cannot be connected to CANH and CANL.

What surprises most people, here as on a real bus:

- **One board alone cannot send.** Another board must confirm every message. Without one, the controller tries again and again, and its error counter goes up to 128. For a test with one board, use `TWAI_MODE_NO_ACK`.
- **All boards need the same speed.** If not, they destroy each other's messages. After 32 errors, the board that sends has to leave the bus ("bus-off"). It comes back with `twai_initiate_recovery()` and then `twai_start()`.
- **Read often enough.** The driver keeps 5 messages. The next ones are lost.
- A board with `TWAI_MODE_LISTEN_ONLY` confirms nothing.

The page tells you which of these happened, and also when CTX and CRX or CANH and CANL are swapped.

**With a real car:** the OBD-II socket has CANH at pin 6, CANL at pin 14 and GND at pins 4 and 5. Pin 16 is the battery with 12 V or more: it breaks an ESP32. Only read, and never try your sketch while somebody drives. Many cars since about 2008 use 500 kbit/s and short IDs, as the car here. Others use 250 kbit/s, long IDs or no CAN at this socket.

The names of the pins are those of the usual small blue modules. Their order can be different on yours. We have not yet compared these three parts with real ones.

### RS485

RS485 is a serial line over two wires, A and B. All devices share these two wires, so only one can talk at a time. **DE** and **RE** choose the direction: HIGH is for talking, LOW is for listening.

The module does here what a real one does:

- **`flush()` before you listen.** `Serial2.write()` comes back before the bytes are gone. If DE goes LOW too early, the message is cut, and the page says so.
- **Listen in time.** If DE and RE are still HIGH when the answer comes, the answer is lost.
- **A to A, B to B.** If the two are swapped, nobody understands anything.
- With RE at GND, the board also hears what it says itself.

The soil probe has the registers of the **Seeed Studio S-Soil MT-02**, from its user manual V2.1. A sketch can read water and temperature, and can change the address, the speed and the delay of the answer. As with the real one, a new address counts only after the power was off and on. Here, that is **Stop** and **Start**. The settings stay until you change the address or the speed of the part, or open the project again.

Not the same as the real probe:

- It always answers after 30 ms, plus the delay that you set. The manual only says "less than 1 second".
- Parity, two stop bits, Modbus ASCII and sending without a question are not here. The probe refuses such settings.
- The manual does not say how it refuses something. Here it uses the error codes of the Modbus standard.
- The two extra wires of the real probe for a voltage output are not here.
- A resistor at the end of the cable changes nothing, and a cable is never too long.
- We have not yet compared it with a real probe.

## Basics

| Part | Pins | Good to know | Example |
|---|---|---|---|
| Resistor | two ends | 47 Ω to 1 MΩ | Blink |
| Power supply | +, − | 3 to 12 V. Connect its minus with GND of the board | Relay and fan |
| Transistor | B, C, E | NPN 2N2222, or MOSFET IRLZ44N. The base needs a resistor of about 1 kΩ | Gas alarm |
| Diode 1N4007 | two ends | Lets the current through in one direction. A motor needs one, or its voltage breaks the transistor | Gas alarm |

There is no breadboard and no capacitor. Draw a wire from pin to pin.

## The colors of the pins

While a sketch runs: red = HIGH, gray = LOW, orange = PWM or switched very fast, black with an orange ring = connected to nothing, so the value is random.

## The file circuit.json

```json
{
  "title": "Blink",
  "parts": [
    { "id": "board", "type": "board", "x": 320, "y": 40 },
    { "id": "led1", "type": "led", "x": 740, "y": 220, "props": { "color": "red" } }
  ],
  "wires": [
    { "from": "led1.cathode", "to": "board.GND.2", "color": "black", "via": [[600, 453]] }
  ]
}
```

`via` is optional. It gives the corner points of a wire.
