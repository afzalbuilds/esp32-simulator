# Plant that waters itself

This board looks at the soil, gives water, sends its values, and sleeps. In deep sleep the chip needs very little current, so a battery lasts much longer.

## Try it

1. Click **Start**. The board looks at the soil and sends the value.
2. Make the soil dry with the slider. At its next look, the board starts the pump.
3. Make the soil wet. The pump stops at once.
4. Leave the soil dry. The pump stops after 4 seconds, so the room stays dry when the sensor is broken.
5. Press **Wi-Fi** above the circuit and switch the **Router** off. The plant still gets its water.

## Parts and pins

| Part | Pins of the board | Why |
|---|---|---|
| Soil sensor | D0 | This pin can read a voltage |
| Transistor and 1 kΩ | D10 | A pin is too weak for a pump. The transistor switches it |
| Diode | No pin | The motor makes a high voltage when it stops. The diode takes it away |
| 5 V supply | GND | The pump has its own supply. Its minus must be connected with GND |

## How it works

- After deep sleep, `setup()` runs from the beginning. So `loop()` is empty.
- Variables with `RTC_DATA_ATTR` keep their values in the sleep. After a new start with the button they begin at 0.
- `analogReadMilliVolts()` gives volts, not steps. The same numbers fit on every ESP32 board.
- MQTT is like a notice board. The board writes its value there, and your phone reads it later.
- The broker keeps the newest message. So your new limit waits until the board is awake.

## Watch the values

Install an MQTT app on your phone. Connect it with `broker.hivemq.com`, port 1883, and subscribe to `tuts/my-plant-1/#`. Write a number to `tuts/my-plant-1/limit`, and switch **retain** on.

**Everybody can read and write on this free broker.** Choose your own name for the topic, and send nothing private.

## If something does not work

- **The soil value is wrong:** measure your sensor in dry air and in a glass of water. Write the two numbers in `DRY` and `WET`.
- **The pump does not turn:** look at the GND wire between the supply and the board.
- **The upload does not start:** a sleeping board has no USB. Hold BOOT, press RESET, and let BOOT go.

## Make it your own

- Look at the soil once per hour: change `SLEEP` to 3600.
- Send a message when the water tank is empty. The example **Rain and water tank** has a sensor for it.

## Short examples about its parts

| Topic | Example |
|---|---|
| Soil and pump | 09-watering |
| Transistor | 27-street-light |
| Deep sleep | 46-deep-sleep |
| The board | 55-xiao-esp32c6 |
