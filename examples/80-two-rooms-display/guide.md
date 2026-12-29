# Two rooms: display

This board shows all rooms that send values, and it can call a room. The board with the sensor is the project **Two rooms: sensor**.

## Try it

1. Click **Start** here. The display waits for the rooms.
2. Open the simulator in a **second window**. Choose **Two rooms: sensor** there, and click **Start**.
3. Look at the display: the kitchen comes by itself.
4. Touch **Call** with the mouse. The buzzer in the other window beeps.
5. Stop the other board. After 10 seconds its room gets gray, and the display says "No news".

## What the colors say

| Color | Text on the display | Meaning |
|---|---|---|
| Blue | Window closed | Everything is fine |
| Red | Window open | Somebody opened the window |
| Gray | No news | The board of this room is silent |

## How it works

- The radio puts each message into a **mailbox** (a queue of FreeRTOS). `loop()` takes it out and draws. So the radio never waits for the slow display.
- The display does not know the rooms before. It learns the address of each board from its first message.
- Old values are dangerous: they look right, but nobody measured them. So the display says when a room is silent.
- The display and the touch panel have an SPI bus each. The Cheap Yellow Display is built like this.

## If something does not work

- **Touch works at the wrong place:** every panel has other numbers. The file `touch.h` tells you how to measure yours.
- **Only three rooms:** there is no space for more. Change `MOST` and `HIGH_OF_ROOM`.

## Make it your own

- Let the light at the back of the board get red when a window is open.
- Save the values on a memory card. This board has a slot for it.

## Short examples about its parts

| Topic | Example |
|---|---|
| ESP-NOW | 42-esp-now |
| This board | 67-yellow-display |
| Two jobs at the same time | 45-tasks |
