# The parts

There are 55 parts. Every part has an example that runs in the automatic test. The last column says which one.

Press **Add part** to choose one. Click a part to change its settings, for example the color of an LED. If something is wrong with a part, the page says it.

## The board

**ESP32 DevKit V1** with 30 pins, as printed on the board. Click **EN** to restart it. Hold **BOOT** to pull GPIO 0 to LOW.

## Lights and sound

| Part | Pins | Settings | Good to know | Example |
|---|---|---|---|---|
| LED | +, − | Color | Without a resistor it warns you. It also sees when the LED is the wrong way round | Blink |
| RGB LED | R, −, G, B | | Common minus. Each color needs its own resistor | RGB light |
| NeoPixel LEDs (WS2812) | GND, 5V, DIN, DOUT | Strip, ring, matrix or one LED | Connect DOUT with the next DIN for a longer chain | LED ring and rotary knob |
| Buzzer | +, − | Active or passive | You hear it when **Sound** is on. A passive one needs `tone()` | Motion alarm |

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

| Part | Pins | With the mouse | Good to know | Example |
|---|---|---|---|---|
| DHT22, DHT11 | +, OUT, − | Two sliders | The DHT11 measures only whole degrees | Temperature and humidity |
| DS18B20 | GND, DATA, VCC | Slider | DATA needs a resistor of 4.7 kΩ to VCC, or it warns you. Several sensors can share one pin | Two kinds of thermometers |
| Thermistor 10 kΩ (NTC) | two ends | Slider | Build a voltage divider with a resistor | Two kinds of thermometers |
| BME280, BMP280 | VCC, GND, SCL, SDA | Three sliders | I2C, address 0x76 or 0x77. The BMP280 has no humidity | Weather station |
| BH1750 light sensor | VCC, GND, SCL, SDA | Slider | I2C, address 0x23 or 0x5C | Weather station |
| MPU-6050 motion sensor | VCC, GND, SCL, SDA | Two sliders tip it | I2C, address 0x68 or 0x69 | Which way is up? |
| DS3231 clock | VCC, GND, SCL, SDA | | I2C. It keeps the time when the board is off | Digital clock |
| Distance sensor HC-SR04 | VCC, TRIG, ECHO, GND | Slider | The 5 V type gives 5 V at ECHO: too much for the ESP32, and it warns you. The type HC-SR04P works with 3.3 V | Parking sensor |
| Motion sensor (PIR) | VCC, OUT, GND | Click **Move** | Needs 5 V | Motion alarm |
| Soil moisture sensor | GND, VCC, AOUT | Slider | **Wet soil gives a low value**, as with the real capacitive sensor | Watering a plant |
| Soil probe with RS485 | A, B, V+, GND | Two sliders | It measures water and temperature, and speaks Modbus over two wires, see [RS485](#rs485). It needs 3.6 V or more. The address and the speed are settings | Soil probe with RS485 |
| Light resistor (LDR) | two ends | Slider | Build a voltage divider with a resistor | Street light |
| Light sensor board | VCC, GND, DO, AO | Slider | DO is HIGH when it is dark. The limit is a setting | Gas alarm |
| Gas and smoke sensor MQ-2 | VCC, GND, DO, AO | Slider | Needs 5 V. DO is LOW when there is gas | Gas alarm |
| Scale: load cell with HX711 | GND, DT, SCK, VCC | Slider | | Kitchen scale |

## Outputs and motors

| Part | Pins | Good to know | Example |
|---|---|---|---|
| Relay module 5 V | VCC, GND, IN, NO, COM, NC | Needs 5 V. It switches with HIGH or with LOW: a setting | Relay and fan |
| Fan 5 V, water pump 5 V | +, − | Too weak from a GPIO pin. Use a relay or a transistor, and a power supply | Watering a plant |
| Servo motor | GND, 5V, PWM | Needs 5 V | Door lock with a code |
| DC motor | A, B | For 3, 5, 6 or 12 V. With minus and plus swapped it turns the other way | Robot car |
| Motor driver L298N | ENA, IN1 to IN4, ENB, OUT1 to OUT4, 12V, GND, 5V | Loses about 1.5 V, as the real one | Robot car |
| Stepper motor 28BYJ-48 with driver | IN1 to IN4, −, + | 4096 half steps for one turn. Too fast, and it stands still | Stepper motors |
| Stepper motor with driver A4988 | EN, STEP, DIR, VDD, GND, VMOT | VMOT needs its own supply of 8 V or more | Stepper motors |

## Displays

| Part | Pins | Settings | Good to know | Example |
|---|---|---|---|---|
| OLED 128×64 or 128×32 | GND, VCC, SCL, SDA | Address, chip, color | I2C, SSD1306 or SH1106 | OLED display |
| LCD 16×2 or 20×4 with I2C | GND, VCC, SDA, SCL | Size, address, color | Needs 5 V | LCD with two wires |
| LCD 16×2, single wires | VSS, VDD, V0, RS, RW, E, D0 to D7, A, K | Color | V0 is the contrast. Connect RW with GND | LCD with many wires |
| TFT color display | VCC, GND, CS, RST, DC, MOSI, SCK, LED, MISO | ILI9341, ST7789 or ST7735 | SPI. Connect LED with 3V3, or it stays dark | Color display, joystick |
| Seven-segment display | a to g, dp, COM | One or four digits, common + or − | Each segment needs a resistor | Seven-segment counter |
| 4-digit display TM1637 | CLK, DIO, VCC, GND | Color | | Digital clock |
| LED matrix 8×8 MAX7219 | VCC, GND, DIN, CS, CLK, DOUT | 1, 2 or 4 modules | Needs 5 V | LED matrix |

## Chips and modules

| Part | Pins | Good to know | Example |
|---|---|---|---|
| 74HC595 | as printed | Eight more outputs. OE needs GND, MR needs VCC | Seven-segment counter |
| 74HC165 | as printed | Eight more inputs. CE needs GND | More inputs with a chip |
| microSD card | VCC, GND, MISO, MOSI, SCK, CS | SPI. The files of the card are in the tab **Files** | Data logger |
| RFID card reader RC522 | SCK, MOSI, MISO, IRQ, GND, RST, 3.3V, SDA | SPI, only 3.3 V. Hold the card or the key ring to it with the mouse. Their numbers are settings | Door with a card |
| GPS receiver NEO-6M | VCC, RX, TX, GND | The place is a setting. Click **Open sky** to switch it to **No sky**: then it finds nothing | Where am I? |
| Infrared receiver with remote | OUT, GND, VCC | Click the buttons of the remote control | Remote control |
| Serial terminal | RX, TX, GND | A small window that stands for another device with a serial port | Two boards talk |
| RS485 module | RO, RE, DE, DI, VCC, B, A, GND | For long cables. With the chip MAX3485 it works with 3.3 V. The MAX485 needs 5 V, and then RO gives 5 V: too much for the ESP32, and it warns you. See [RS485](#rs485) | Soil probe with RS485 |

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
