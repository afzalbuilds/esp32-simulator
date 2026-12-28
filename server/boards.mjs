// What the compiler must know about a board. The facts are in parts/boards. The runtime asks a table (runtime/src/board.h), so it is the
// same for all boards. The sketch and its libraries get the names and settings that the real build has, too.
import { range } from '../parts/boards/chips.mjs';
import { pinsInWords } from '../parts/boards/index.mjs';

const mask = pins => `0x${(Array.isArray(pins) ? pins : range(pins)).filter(n => n >= 0).reduce((sum, n) => sum | 1n << BigInt(n), 0n).toString(16)}ULL`;
const list = (numbers, size) => `{${Array.from({ length: size }, (_, i) => numbers[i] ?? -1).join(', ')}}`;
const text = t => JSON.stringify(String(t));

/** The table for the runtime as C++. */
export function tableOf(board) {
  const { chip, names, rgb } = board, { wake, slow = {}, spi } = chip, spiPins = [names.SCK, names.MISO, names.MOSI, names.SS];
  return `#include "board.h"
const sim::Board sim::board = {
  ${[board.name, chip.name, chip.model].map(text).join(', ')}, ${chip.revision}, ${chip.cores}, ${`{${[...chip.mhz, 0].join(', ')}}`}, ${board.flash * 1024 * 1024}, {${chip.heap.join(', ')}},
  ${[chip.gpio, chip.readOnly, chip.flash, board.usb ? chip.usb : ''].map(mask).join(', ')},
  ${[chip.adc1, chip.adc2?.pins, wake.ext0, wake.ext1, wake.gpio].map(mask).join(', ')},
  ${[chip.adc2?.why === 'never', chip.touchUp, wake.touch, wake.ext1Low === 'any', wake.ext1Each, board.usb].map(Boolean).join(', ')},
  ${list(range(chip.touch), 16)}, ${list(range(chip.dac), 2)}, ${chip.uart.length}, ${list(chip.uart.map(u => u[0]), 3)}, ${list(chip.uart.map(u => u[1]), 3)},
  ${chip.i2c}, ${names.SDA ?? -1}, ${names.SCL ?? -1}, ${spi.count}, ${spi.number}, ${list(spiPins, 4)}, ${list(chip.cores === 1 ? spiPins : range(spi.other), 4)},
  ${[slow.uart, slow.i2c, slow.sda, slow.scl].map(n => n ?? -1).join(', ')}, ${chip.ledc[0]}, ${chip.ledc[1]}, ${chip.ledc[2] * 1e6}, ${chip.rmt}, ${chip.counters}, ${chip.timers},
  ${rgb ? [rgb.builtin, rgb.builtin + range(chip.gpio).at(-1) + 1, rgb.gpio].join(', ') : '-1, -1, -1'},
  ${[chip.adc1, chip.touch, wake.ext1, wake.gpio].map(pins => text(pinsInWords(pins, board))).join(', ')}
};
`;
}

/** The words that the compiler gets for the sketch and its libraries, as in the real build. */
export function definesOf(board) {
  return [`-DARDUINO_${board.macro}`, `-DARDUINO_BOARD="${board.macro}"`, ...(board.chipId === 'esp32' ? [] : [`-DCONFIG_IDF_TARGET_${board.chipId.toUpperCase()}=1`, '-DARDUINO_USB_MODE=1', `-DARDUINO_USB_CDC_ON_BOOT=${+board.usb}`]),
    `-DSIM_PIN_NAMES=${Object.entries({ ...board.names, BOOT_PIN: board.chip.boot }).map(([name, n]) => `${name}=${n}`).join(',')}`, ...(board.led ? [`-DSIM_LED=${board.led.gpio}`] : []), ...(board.rgb ? [`-DSIM_RGB=${board.rgb.builtin}`] : [])];
}
