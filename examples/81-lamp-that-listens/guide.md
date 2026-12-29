# Lamp that listens

This lamp has no button. It hears your hands, answers with a melody from a real speaker, and dances to music.

## Try it

1. Click **Start**. Switch **Sound** on, to hear the answers.
2. Click **Clap** once. The lamp goes on, and the melody goes up.
3. Click **Clap** two times, quickly. The lamp gets another color.
4. Click **Clap** three times, quickly. Now the lamp dances: move the loudness, and look at the light.
5. Click **Clap** once. The lamp goes off, and the melody goes down.

## Parts and pins

| Part | Pins of the board | Why |
|---|---|---|
| Microphone | 41, 42 | It is on the board, so it needs no wires |
| Ring with 16 LEDs | D0 | One wire for all colors |
| Amplifier and speaker | D1, D2, D3 | I2S: two clocks and the sound |

## How it works

- `loudness()` reads 16 milliseconds of sound and calculates decibels. This also gives the lamp its speed: 60 looks per second.
- A clap is a sound that is **suddenly** loud. Loud music is loud before, too, so it does not count.
- After a clap the lamp waits 0.6 seconds. Maybe there comes one more.
- The lamp must not hear itself. `forget()` throws the sound of its own melody away.
- The chip has two I2S units. One hears, the other one speaks. The microphone needs the first one, so it starts first.

## If something does not work

- **The lamp does not hear you:** make `CLAP` smaller, for example 75. Print `now` to see how loud your room is.
- **The lamp switches by itself:** make `CLAP` bigger. Put the speaker away from the board.
- **The colors are wrong or jump:** some rings need 5 V for the data, too. A 74AHCT125 between D0 and the ring helps.
- **The board starts again:** 16 LEDs need up to 1 A at full light. Keep `setBrightness(80)`, or use a supply of its own for the ring.

## Make it your own

- Add your own color to `scenes`. The lamp counts them by itself.
- Play a sound file from the memory card. The board has a slot for it.

## Short examples about its parts

| Topic | Example |
|---|---|
| Clap | 69-clap-switch |
| Speaker | 68-speaker-melody |
| Ring | 19-led-strip |
| Microphone on the board | 70-voice-recorder |
