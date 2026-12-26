# The parts

Every part has an example that runs in the automatic test.

| Part | Pins | Use it with the mouse | It warns when |
|---|---|---|---|
| ESP32 board, 30 pins | as printed | **EN** restarts the board | |
| LED | + and − | | the resistor is missing, or it is the wrong way round |
| RGB LED (common minus) | R, −, G, B | | a resistor is missing |
| Buzzer, active or passive | + and − | You hear it, if **Sound** is on | a passive buzzer gets no `tone()` |
| Resistor | two ends | | |
| Power supply 5 V | + and − | | there is a short circuit |
| Push button | two pairs | Hold the mouse button down | |
| Slider (potentiometer) | GND, SIG, VCC | Drag the slider | |
| DHT22 | +, OUT, − | Two sliders | |
| Soil moisture sensor | GND, VCC, AOUT | Drag the slider. **Wet soil gives a low value**, as with the real capacitive sensor | |
| Motion sensor (PIR) | VCC, OUT, GND | Click **Move** | it does not get 5 V |
| Relay module 5 V | VCC, GND, IN, NO, COM, NC | | it does not get 5 V |
| Fan 5 V, water pump 5 V | + and − | | the voltage is too low, for example from a GPIO pin |

Colors of the pins while a sketch runs: red = HIGH, gray = LOW, orange = PWM or switched very fast, black with an orange ring = connected to nothing, so the value is random.

Not simulated yet: the **BOOT** button.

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
