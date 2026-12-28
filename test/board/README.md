# Compare the simulator with a real ESP32

The same small sketches ("probes") run on a real board, on the emulated chip of real hardware mode, and in the usual way. Each prints lines like `=pwm.duty 128`. Then the answers are compared. This is how we find out what a real board does, without looking into the code of somebody else.

**This replaces the program and the settings on the board.** Save them first, with the `esptool` of the Arduino IDE: `esptool --port <port> read-flash 0 0x400000 my-board.bin`. The way back: `esptool --port <port> write-flash 0 my-board.bin`. Such a file has your Wi-Fi password in it, so do not share it.

Take everything off the pins, only the USB cable stays.

| Command | What it does |
|---|---|
| `node test/board/compare.mjs --usual --chip` | Runs the probes in both ways of the simulator |
| `node test/board/compare.mjs --board --port <port>` | Runs them on the board. About 13 seconds for each probe |
| `node test/board/compare.mjs --board --port <port> --wifi <file> home` | The same with your own Wi-Fi. The file is your `arduino_secrets.h` with `SECRET_SSID` and `SECRET_OPTIONAL_PASS`. About three minutes |
| `node test/board/compare.mjs --show` | Compares. `--all` also shows what is the same |
| `node test/board/examples.mjs --chip`, then `--board --port <port>`, then `--show` | The examples of the simulator, with nothing connected. Are the texts of the Serial Monitor the same? |

Names of probes or examples as further words run only these. The answers are in `.cache/board`.

- `probes/` has the sketches, `probe.h` their common part, and `serial.py` starts the board and reads its text (Mac and Linux, only Python).
- `probes/home` joins your Wi-Fi, once with a wrong password. Without `--wifi`, it is left out on the board. Only the compiler gets the file. The built program is removed afterwards, and names, passwords and addresses are covered in the saved answers. **But the program with your password stays on the board**, until you write another one.
- `rules.json` says which differences are allowed. `near` is a share of the value, `within` a number. `show` is for a difference that we know and leave as it is, and `why` tells the reason. A difference without a rule is printed.
- `test/sketches/like-the-board` and `test/sketches/wifi-status` have the most important answers of the board as normal tests, so `node test/run.mjs` finds it when they change.
- Times need a quiet computer. Run nothing else next to them.
