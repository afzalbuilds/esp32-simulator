# Two rooms: sensor

Two boards talk by radio, without a router and without the internet. This board stands in the kitchen. The other one shows the kitchen on its display.

## Try it

1. Click **Start** here.
2. Open the simulator in a **second window**. Choose **Two rooms: display** there, and click **Start**.
3. Move the temperature here. Three seconds later the display has the new value.
4. Click **Door closed** next to the magnet. The switch opens, and the display gets red at once.
5. Touch **Call** on the display. The buzzer here beeps two times.

## Parts and pins

| Part | Pins of the board | Why |
|---|---|---|
| Sensor DHT22 | D2 | One wire for temperature and humidity |
| Window contact | D3 | A magnet closes it. The pull-up in the chip makes HIGH when it is open |
| Buzzer | D10 | The display can call this room |

## How it works

- **ESP-NOW** sends up to 250 bytes from board to board. The board does not log in anywhere, so a message needs only a few milliseconds.
- The report is a `struct`. Both projects have the same file `messages.h`, so both know what each byte means.
- Every report has a number. When a number is missing, the display knows that a message was lost.
- The function `onReceive()` runs in the job of the radio. It only writes down what to do. `loop()` does the work.

## One more room

Take one more board, and change `ROOM` to another name, for example `"Bedroom"`. The display finds the new room by itself. It has space for three rooms.

## If something does not work

- **The display shows nothing:** both boards must run, and both need the same `messages.h`.
- **Real boards do not hear each other:** they must be on the same Wi-Fi channel. Without a router, that is channel 1 on both.
- **"no sensor" on the display:** look at the three wires of the DHT22.

## Make it your own

- Let the board sleep between two reports. The example **Deep sleep** shows how. Then it cannot hear a call.
- Send the light or the movement in the room, too. Change `messages.h` in both projects.

## Short examples about its parts

| Topic | Example |
|---|---|
| ESP-NOW | 42-esp-now |
| Temperature | 06-temperature |
| Window contact | 60-door-alarm |
| The board | 52-xiao-esp32c3 |
