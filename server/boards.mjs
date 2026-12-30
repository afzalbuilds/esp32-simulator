// What the compiler must know about a board. The facts are in parts/boards. The runtime asks a table (runtime/src/board.h), so it is the
// same for all boards. The sketch and its libraries get the names and settings that the real build has, too.
import { range } from '../parts/boards/chips.mjs';
import { numberOf, numbersInWords, pinsInWords } from '../parts/boards/index.mjs';
import { filesOf } from '../parts/boards/schemes.mjs';

const mask = pins => `0x${(Array.isArray(pins) ? pins : range(pins)).filter(n => n >= 0).reduce((sum, n) => sum | 1n << BigInt(n), 0n).toString(16)}ULL`;
const list = (numbers, size) => `{${Array.from({ length: size }, (_, i) => numbers[i] ?? -1).join(', ')}}`;
const text = t => JSON.stringify(String(t));

/** The table for the runtime as C++. scheme: the Partition Scheme, if one is chosen. */
export function tableOf(board, scheme) {
  const files = filesOf(board, scheme), { chip, names, rgb, trio, numbers } = board, lights = trio ? [trio.red, trio.green, trio.blue] : [], { wake, slow = {}, spi } = chip, spiPins = [names.SCK, names.MISO, names.MOSI, names.SS];
  return `#include "board.h"
const sim::Board sim::board = {
  ${[board.name, chip.name, chip.model].map(text).join(', ')}, ${chip.revision}, ${chip.cores}, ${`{${[...chip.mhz, 0].join(', ')}}`}, ${chip.apb}, ${board.flash * 1024 * 1024}, {${chip.heap.join(', ')}}, {${(board.psramOn ? [1, 0.9997, 0.9996, 0.9843] : [0, 0, 0, 0]).map(share => Math.round(board.psram * share * 1024 * 1024) || 0).join(', ')}}, ${files.bytes}, ${files.program}, ${files.two}, ${!!board.slowFlash},
  ${[chip.gpio, chip.readOnly, chip.flash, board.usb ? chip.usb : '', trio?.ready ? '' : lights, trio?.ready ? lights : '', chip.open, chip.up].map(mask).join(', ')}, ${numbers?.length ?? 0}, ${list(numbers || [], 32)},
  ${[chip.adc1, chip.adc2?.pins, wake.ext0, wake.ext1, wake.gpio].map(mask).join(', ')},
  ${[chip.adc2?.why === 'never', chip.touchUp, wake.touch, wake.ext1Low === 'any', wake.ext1Each, board.usb, files.fat].map(Boolean).join(', ')},
  ${list(range(chip.touch), 16)}, ${list(range(chip.dac), 2)}, {${(chip.curve || [[0]]).map(c => `{${c.join(', ')}}`).join(', ')}}, ${chip.uart.length}, ${list(chip.uart.map(u => u[0]), 3)}, ${list(chip.uart.map(u => u[1]), 3)}, {${chip.baud.map(mhz => mhz * 1e6).join(', ')}},
  ${chip.i2c}, ${names.SDA ?? -1}, ${names.SCL ?? -1}, ${spi.count}, ${spi.number}, ${list(spiPins, 4)}, ${list(chip.cores === 1 ? spiPins : range(spi.other), 4)},
  ${[slow.uart, slow.i2c, slow.sda, slow.scl].map(n => n ?? -1).join(', ')}, ${chip.i2s}, ${chip.pdm}, ${chip.can[0]}, ${chip.can[1] * 1e6}, ${chip.can[2]}, ${chip.ledc[0]}, ${chip.ledc[1]}, ${chip.ledc[2] * 1e6}, ${chip.ledc[3]}, ${!!chip.fadeHangs}, ${chip.rmt}, ${chip.counters}, ${chip.timers}, {${chip.timerHz.join(', ')}},
  ${rgb ? [rgb.builtin, rgb.builtin + range(chip.gpio).at(-1) + 1, rgb.gpio].join(', ') : '-1, -1, -1'},
  ${[chip.adc1, chip.touch, wake.ext1, wake.gpio].map(pins => text(pinsInWords(pins, board))).join(', ')}, ${text(numbers ? numbersInWords(board) : '')},
  ${[board.macro, 'Espressif Systems', 0x303a, 0x1001].map((usual, i) => board.usbIs?.[i] ?? usual).map(v => typeof v === 'string' ? text(v) : v).join(', ')}
};
`;
}

/** The functions that get a pin, with the number of their arguments. The pin is always the first one. "more": the others can be left out. */
export const withPin = {
  1: 'digitalRead detachInterrupt noTone analogRead analogReadMilliVolts dacDisable touchRead touchInterruptGetLastStatus touchDetachInterrupt ledcRead ledcReadFreq ledcDetach rmtDeinit rmtTransmitCompleted rmtReceiveCompleted sigmaDeltaDetach',
  2: 'pinMode digitalWrite analogWrite analogWriteFrequency analogWriteResolution analogSetPinAttenuation dacWrite touchSleepWakeUpEnable ledcWrite ledcWriteTone ledcOutputInvert rmtSetEOT rmtSetRxMaxThreshold rmtSetRxMinThreshold sigmaDeltaAttach sigmaDeltaWrite',
  3: 'attachInterrupt touchAttachInterrupt ledcAttach ledcWriteNote ledcChangeFrequency rmtWriteAsync rmtWriteLooping rmtReadAsync',
  4: 'attachInterruptArg touchAttachInterruptArg ledcAttachChannel ledcFade rgbLedWrite rmtInit rmtWrite rmtRead',
  5: 'ledcFadeWithInterrupt rmtSetCarrier',
  6: 'ledcFadeWithInterruptArg',
  more: 'tone pulseIn pulseInLong'
};
/**
 * For a board where a sketch writes the numbers of the pins and not of the GPIOs. The ESP32 package changes the numbers with macros, only for the sketch
 * and its libraries. So do we, because then the same surprises happen here: a library with a method "digitalWrite" of its own does not compile for such a board.
 */
export function macrosOf() {
  const others = count => count === 'more' ? ['...'] : Array.from({ length: count - 1 }, (_, i) => 'abcde'[i]), use = o => o === '...' ? '__VA_ARGS__' : o;
  return `#pragma once\n${Object.entries(withPin).flatMap(([count, names]) => names.split(' ').map(name => `#define ${name}(${['n', ...others(count)].join(', ')}) ${name}(${['digitalPinToGPIONumber(n)', ...others(count).map(use)].join(', ')})`)).join('\n')}\n`;
}

/** The words that the compiler gets for the sketch and its libraries, as in the real build. macros: the file with macrosOf(), for a board that needs it. */
export function definesOf(board, macros) {
  return [`-DARDUINO_${board.macro}`, `-DARDUINO_BOARD="${board.macro}"`, ...(board.chipId === 'esp32' ? [] : [`-DCONFIG_IDF_TARGET_${board.chipId.toUpperCase()}=1`, `-DARDUINO_USB_MODE=${+!board.tinyUsb}`, `-DARDUINO_USB_CDC_ON_BOOT=${+board.usb}`]), ...(board.psramOn ? ['-DBOARD_HAS_PSRAM'] : []), ...(board.numbers ? [`-DSIM_NUMBERS="${macros}"`] : []),
    `-DSIM_PIN_NAMES=${[...Object.entries(board.names).map(([name, n]) => [name, numberOf(n, board)]), ['BOOT_PIN', board.chip.boot]].map(([name, n]) => `${name}=${n}`).join(',')}`, ...(board.led && !('LED_BUILTIN' in board.names) ? [`-DSIM_LED=${numberOf(board.led.gpio, board)}`] : []), ...(board.rgb ? [`-DSIM_RGB=${board.rgb.builtin}`] : []), ...Object.entries(board.defines || {}).map(([name, value]) => `-D${name}=${value}`)];
}
