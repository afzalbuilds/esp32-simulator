# The page

It is recorded at 1920x1080 and often watched on a phone or in a small window. Readable beats dense.

## Layout
- Code left, board and parts right, Serial Monitor below the board. Start and Stop are always in the same place.
- Nothing is wider than the window, at every width from 1280 to 1920. The header is the tightest place: try it with the button **Port** and the state "Building… 100 s". It must still work at 1024. Other systems have other fonts, so leave some room.
- The parts, the boards and the code take turns on the left, so the circuit stays visible. The settings of a part are beside the circuit, and below 1400 they lie over the code. They open when the mouse lets go, because the circuit gets another size then.
- Nothing moves when a text changes while a sketch runs.
- Code and Serial text at least 18 px at 1920x1080. No text under 14 px.

## Look
- The look is the one of the website tuts.cc: a dark header and a dark lower area (`#0B1210`), Geist for text and titles, JetBrains Mono for code, buttons and fields with round corners (12px), states as pills. The green `#2BD97C` is for the main action (Start) with dark text on it, never for text on a light ground. The icons are `<symbol>`s in `web/index.html`, drawn for this page.
- The drawing of the circuit keeps the font Barlow and its own colors: the parts are drawn for its letter widths, and the pictures of the website are made from `web/drawing.css`.
- `web/drawing.css` has the look of the circuit, `web/style.css` the rest. The small pictures come from `server/pictures.mjs`, which uses only `drawing.css`.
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
