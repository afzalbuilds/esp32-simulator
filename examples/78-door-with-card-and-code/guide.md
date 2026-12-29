# Door with card and code

A door for a workshop or a club. It opens with a card or with a code, learns new cards, waits after three mistakes, and writes down who came.

## Try it

1. Click **Start**. Type `1234` and `#` on the keypad. The bolt opens for 3 seconds.
2. Hold the card to the reader. The door does not know it yet.
3. Teach the card: type `1234` and `A`, and hold the card to the reader. Three short beeps say that it worked.
4. Hold the card to the reader again. Now the door opens.
5. Type a wrong code three times. The door waits 10 seconds and takes nothing.
6. Type `log` in the Serial Monitor. You see all visits with date and time.

## The keys

| Keys | What they do |
|---|---|
| Code and # | Open the door |
| Code and A | Teach a new card |
| Code and B | Delete all cards |
| * | Begin again |

## Parts and pins

| Part | Pins of the board | Why |
|---|---|---|
| Keypad | 4 to 7, 15 to 18 | Four rows and four columns |
| Card reader | 38 to 42 | SPI. It needs 3.3 V, never 5 V |
| Display and clock | 1 (SDA), 2 (SCL) | I2C, two addresses on the same wires |
| Servo motor | 21 | Moves the bolt. It needs 5 V |
| Buzzer | 47 | One beep: yes. Two beeps: no |

## How it works

- The door always is in one **state**: it waits, it is open, it is blocked, or it learns. `go()` is the only place that changes the state. This keeps a big sketch simple.
- The cards are in `Preferences`, and the log is a file in the flash memory. Both stay when the power is off.
- The clock chip has its own battery. So the log has the right time without Wi-Fi.

## If something does not work

- **The reader finds no card:** look at SDA and SCK. The pin SDA of this reader is its CS pin, not I2C.
- **The board starts again when the servo moves:** the servo needs more current than USB gives. Use a 5 V supply of its own, and connect GND.
- **Before you build it:** the small board on the back of the display pulls SDA and SCL up to 5 V, but the pins of the ESP32-S3 are made for 3.3 V. The safe way is a level converter between them.
- **The time is wrong:** the example **Digital clock** shows how to set it.

## Is this safe?

It is good for learning, but not for the door of your home. Cheap cards can be copied, and everybody who reaches the wires can open the door. Change the code before you use it.

## Make it your own

- Give every card a name, and write the name into the log.
- Show the log on a web page. The example **A web page on the board** is a good start.

## Short examples about its parts

| Topic | Example |
|---|---|
| Keypad and servo | 23-door-lock |
| Cards | 34-card-reader |
| Clock | 21-clock |
| Files | 47-files |
| Values that stay | 12-settings |
