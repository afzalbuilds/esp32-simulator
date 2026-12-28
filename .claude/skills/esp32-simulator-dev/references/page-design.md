# The page

It is recorded at 1920x1080 and often watched on a phone or in a small window. Readable beats dense.

## Layout
- Code left, board and parts right, Serial Monitor below the board. Start and Stop are always in the same place.
- Nothing is wider than the window, at every width from 1280 to 1920. The row above the circuit is the tightest place: try it with the longest Wi-Fi state ("network not found") and with the settings of the soil sensor. Other systems have other fonts, so leave some room.
- Nothing moves when a text changes while a sketch runs.
- Code and Serial text at least 18 px at 1920x1080. No text under 14 px.

## Look
- Own look: do not imitate another simulator. No logos of Arduino or Espressif.
- One accent color for "running". Red only for errors. Color is never the only signal: an LED also shows "on" in its label.
- Wires: red for 3V3, VIN and 5V, black for GND, other colors for signals. A wire must not hide a pin label.
- No motion that does not carry meaning. Respect `prefers-reduced-motion`.

## Behaviour
- Show progress while compiling, and the first compiler error in plain words with its line.
- Values of the secrets file are never sent to the browser. The tab shows dots, so that a recording cannot leak a key.
- Two windows are two independent boards.
- Every control works with mouse and keyboard, has a visible focus and an `aria-label`.

## Check
Take a screenshot at 1920x1080, 1512x787 (a MacBook) and 1280x720 and look at all three: overlapping labels, cut text, wires on the wrong pin, contrast.
