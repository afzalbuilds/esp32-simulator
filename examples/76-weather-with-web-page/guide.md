# Weather station with a web page

This project joins five short examples. The station measures the weather, shows it, saves it on a memory card, and draws a curve in your browser.

## Try it

1. Click **Start**. The display shows the temperature.
2. Click **Open web page** above the drawing. You see the values and a curve.
3. Click the sensor and move the temperature. After 5 seconds the display, the table and the curve have the new value.
4. Press the button. The display shows the address of the page.
5. Open the tab **Files**. The file `weather.csv` opens in a table program.

## Parts and pins

| Part | Pins of the board | Why |
|---|---|---|
| Sensor BME280 | D21 (SDA), D22 (SCL) | I2C, address 0x76 |
| Display | D21 (SDA), D22 (SCL) | The same two wires, address 0x3C |
| Memory card | D5, D18, D19, D23 | SPI. This module needs 5 V from VIN |
| Button | D4 | Changes what the display shows |

## How it works

- `loop()` never waits long. It looks at the clock with `millis()`, so the button and the web page always get an answer.
- `measure()` first asks if the sensor is there. Without this question, a loose wire gives wrong values such as 184 °C.
- The last 60 values stay in the memory of the board, for the curve. All values go to the card.
- The curve is one line of SVG. The sketch only writes the points, the browser draws them.

## If something does not work

- **No sensor:** some modules have the address 0x77. Change `bme.begin(0x76)`.
- **No page:** the board and your phone must be in the same Wi-Fi.
- **No card:** the station works, but it saves nothing. Look at the wire CS and at the 5 V.

## Make it your own

- Save one value in 10 minutes: change `EVERY` to 600000.
- Add the time to the table. The example **Clock from the internet** shows how.
- Give the page a name such as `weather.local`. The example **A name for the board** shows how.

## Short examples about its parts

| Topic | Example |
|---|---|
| Sensor on I2C | 25-weather-station |
| Display | 15-oled-display |
| Memory card | 36-data-logger |
| Web page | 40-web-server |
