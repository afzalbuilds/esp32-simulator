// The boards. One board is one small file of data in this folder. To add one, write its file and put it into the list below:
//
//   name               in the page, and in circuit.json as the setting "model" of the board
//   maker, from        who makes it, and the page with its pins. The page shows the boards of a maker together
//   chip               see chips.mjs. arduino: its name for the Arduino IDE (esp32:esp32:...). macro: ARDUINO_... for the sketch, if that is another word
//   flash, psram       megabytes. schemes: how the flash memory can be shared, see schemes.mjs. Without it: what all boards with 4 MB can do
//   left, right        the pins as printed on the board, from the top to the bottom: "D4=6" is the pin D4 with GPIO 6, and "4" is GPIO 4. Two pins with the same name get .1 and .2
//   prints             for pins with another text on the board than their name here: { GND: 'G' }
//   hidden             pins that lead only to something on the board: { name: { gpio, x, y } }. inside: GPIOs for things on the board that the simulator does not need
//   names              the names of pins that a sketch can use
//   led                null, or the light on the board: { gpio, on: the level that switches it on, volts, ohms, colors: [off, on] }
//   rgb                a light with a chip inside (WS2812), for every color: { gpio }. builtin: the GPIO of RGB_BUILTIN in the ESP32 package, if that is another one
//   memory             more pins that the memory of this board needs: '35-37'. The flash pins of the chip are known, see chips.mjs
//   carries            parts that are soldered onto the board: [{ id, type, props, pins: { pin of the part: pin of the board } }]. circuit.json does not have them
//   notes              what a beginner must know about this board, in short sentences: for the page and for AI agents
//   boot               the GPIO of the BOOT button. usb: is Serial the USB socket?
//   width, height, top, draw()     the picture. Below "top" there is a pin every 27 points
import { chips, range } from './chips.mjs';
import superMini from './esp32-c3-supermini.mjs';
import devkitC3 from './esp32-c3-devkitm-1.mjs';
import devkitC6 from './esp32-c6-devkitc-1.mjs';
import devkit from './esp32-devkit-v1.mjs';
import devkitC from './esp32-devkitc-v4.mjs';
import devkitS3v11 from './esp32-s3-devkitc-1-v1.1.mjs';
import devkitS3 from './esp32-s3-devkitc-1.mjs';
import xiaoC3 from './xiao-esp32c3.mjs';
import xiaoC6 from './xiao-esp32c6.mjs';
import xiaoS3 from './xiao-esp32s3.mjs';
import xiaoSense from './xiao-esp32s3-sense.mjs';

const step = 27;
/** "3V3 4 D5=7" → [['3V3', null], ['4', 4], ['D5', 7]]. A list and not an object, because an object puts names like "4" first. */
const pairs = text => (text || '').split(/\s+/).filter(Boolean).map(t => { const [name, gpio = /^\d+$/.test(t) ? t : null] = t.split('='); return [name, gpio === null ? null : +gpio]; });
/** What a pin without a GPIO is: "ground", "3.3 V", "5 V", "reset" for EN and RST, or "nothing". */
const kindOf = name => /^GND/.test(name) ? 'ground' : /^3V3/.test(name) ? '3.3 V' : /^(VIN|5V|VBUS)/.test(name) ? '5 V' : /^(EN|RST)$/.test(name) ? 'reset' : 'nothing';

/** Everything that can be known from the data of a board. */
function complete(b) {
  const chip = chips[b.chip], names = Object.fromEntries(pairs(b.names)), pins = {}, gpio = {}, printed = new Map(), analog = new Set([...range(chip.adc1), ...(chip.adc2?.why === 'wifi' ? range(chip.adc2.pins) : [])]);
  /** The memory needs these pins. Some boards have them on their edge anyway. */
  const flash = range(chip.flash), psram = range(b.memory), taken = n => flash.includes(n) || psram.includes(n);
  /** Does the board have the numbers of the GPIOs printed? Then D4 is GPIO 4. */
  const numbered = [...pairs(b.left), ...pairs(b.right)].every(([name, n]) => n === null || taken(n) || !/^(D|IO|G|GPIO)?\d+$/.test(name) || +name.replace(/\D/g, '') === n);
  /** What the page says about a pin next to its name: "GPIO 6, SDA". */
  const about = (name, n) => {
    if (b === devkit || n === null) return b !== devkit && kindOf(name) === 'nothing' ? 'it leads to nothing' : '';
    const words = numbered && /\d/.test(name) && +name.replace(/\D/g, '') === n ? [] : [`GPIO ${n}`], also = Object.keys(names).filter(k => names[k] === n && k !== name && /^(SDA|SCL|SCK|MISO|MOSI|TX|RX|A\d+)$/.test(k));
    if (taken(n)) return [...words, `it belongs to the ${flash.includes(n) ? 'flash memory' : 'PSRAM'}, do not use it`].join(', ');
    return [...words, ...also, ...(analog.has(n) && !also.some(k => /^A/.test(k)) ? ['analog'] : []), ...(b.led?.gpio === n ? ['the light'] : []), ...(b.rgb?.gpio === n ? ['the RGB light'] : []), ...(b.boot === n ? ['the button BOOT'] : [])].join(', ');
  };
  for (const side of ['left', 'right']) pairs(b[side]).forEach(([name, n], i) => {
    const [first] = name.split('.');
    pins[name] = { x: side === 'left' ? 12 : b.width - 12, y: b.top + i * step, side, label: b.prints?.[first] ?? first, kind: n === null ? kindOf(name) : taken(n) ? 'memory' : 'gpio', about: about(name, n) };
    gpio[name] = n;
    if (n !== null) printed.set(n, name);
  });
  for (const [name, { gpio: n, x, y }] of Object.entries(b.hidden || {})) { pins[name] = { x, y, side: 'right', label: name, hidden: true, kind: 'gpio' }; gpio[name] = n; if (!printed.has(n)) printed.set(n, name); }
  const all = kind => Object.keys(pins).filter(name => pins[name].kind === kind), grounds = all('ground'), plus3 = all('3.3 V'), plus5 = all('5 V'), [reset] = all('reset');
  const light = b.rgb && { id: 'rgb', type: 'neopixel', props: { shape: 'one LED' }, pins: { din: printed.get(b.rgb.gpio), vcc: plus3[0], gnd: grounds[0] } };
  return { macro: b.arduino, usb: false, schemes: 'default default_ffat min_spiffs no_ota huge_app', ...b, ...(light ? { carries: [...(b.carries || []), light], rgb: { builtin: b.rgb.gpio, ...b.rgb } } : {}),
    chip, chipId: b.chip, numbered, names, pins, gpio, printed, grounds, plus3, plus5, reset, size: [b.width, b.height] };
}

export const boards = new Map([devkit, superMini, devkitC, devkitS3, devkitS3v11, devkitC3, devkitC6, xiaoC3, xiaoS3, xiaoSense, xiaoC6].map(b => [b.name, complete(b)]));
export const usual = devkit.name;
/** maker → the names of its boards, for the lists in the page */
export const makers = new Map([...Map.groupBy(boards.values(), b => b.maker)].map(([maker, all]) => [maker, all.map(b => b.name)]));
/** The board of a circuit: the data for its setting "model". */
export const boardOf = part => boards.get(part?.props?.model) || boards.get(usual);
/** The same for a whole circuit. */
export const boardIn = circuit => boardOf(circuit?.parts?.find?.(p => p?.type === 'board'));
/** The number of the GPIO behind a printed name, or null: "D4" → 6 */
export const gpioOf = (name, board) => board.gpio[name] ?? null;
/** The other way: 6 → "D4", or undefined when no pin of the board has this GPIO. */
export const pinOf = (gpio, board) => { const name = board.printed.get(gpio); return board.pins[name]?.hidden ? undefined : name; };
/** A message for a board without the numbers of the GPIOs has both names in it: "GPIO 6" becomes "D4 (GPIO 6)", and "SDA (GPIO 6)" becomes "SDA (D4, GPIO 6)". */
export const named = (text, board) => board.numbered ? text : text.replace(/(\S+ )?(\()?\bGPIO (\d+)\b/g, (all, before = '', open = '', n) => {
  const name = pinOf(+n, board);
  return !name || (open && before === `${name} `) ? all : open ? `${before}(${name}, GPIO ${n}` : `${before}${name} (GPIO ${n})`;
});

/** Pins for a message: "GPIO 0, 2, 4, 12 to 15 or 32 to 39", or on a board without these numbers "D0, D1 or D2". */
export function pinsInWords(pins, board) {
  const numbers = range(pins).filter(n => n >= 0), names = board.numbered ? numbers.map(String) : numbers.map(n => pinOf(n, board)).filter(Boolean).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const next = (a, b) => a.replace(/\d+$/, '') === b.replace(/\d+$/, '') && +b.match(/\d+$/)?.[0] === +a.match(/\d+$/)?.[0] + 1, groups = [];
  for (const name of names) { const group = groups.at(-1); if (group && next(group.at(-1), name)) group.push(name); else groups.push([name]); }
  const words = groups.flatMap(g => g.length > 2 ? [`${g[0]} to ${g.at(-1)}`] : g);
  return words.length ? `${board.numbered ? 'GPIO ' : ''}${words.slice(0, -1).join(', ')}${words.length > 1 ? ' or ' : ''}${words.at(-1)}` : 'another pin';
}

/** What is special about a board, in short sentences: for the settings in the page, and for AI agents. */
export function factsOf(board) {
  const { chip, led, rgb, names } = board, serial = [names.SDA, names.SCL].every(n => n !== undefined) ? `I2C: SDA is ${place(names.SDA, board)}, SCL is ${place(names.SCL, board)}.` : '';
  return [
    `Chip ${chip.name}: ${chip.cores === 1 ? 'one core' : 'two cores'}, ${chip.mhz[0]} MHz, ${board.flash} MB flash${board.psram ? `, ${board.psram} MB PSRAM (off in the usual settings)` : ''}. ${chip.classic ? 'Wi-Fi, Bluetooth LE and Bluetooth Classic' : 'Wi-Fi and Bluetooth LE, no Bluetooth Classic'}.`,
    `analogRead: ${pinsInWords(chip.adc1, board)}.`, ...(range(chip.touch).length ? [`touchRead: ${pinsInWords(chip.touch, board)}.`] : ['It has no touch pins.']), ...(chip.dac ? [] : ['It has no dacWrite().']),
    serial, led ? `LED_BUILTIN is GPIO ${led.gpio}. It is on at ${led.on ? 'HIGH' : 'LOW'}.` : rgb ? `Its light has every color: rgbLedWrite(${rgb.builtin === rgb.gpio ? 'RGB_BUILTIN' : rgb.gpio}, red, green, blue), each from 0 to 255. It is at GPIO ${rgb.gpio}.` : 'It has no LED for the sketch, and the name LED_BUILTIN does not exist.',
    ...(board.usb ? [`Serial is the USB socket. ${chip.uart.length > 2 && !chip.slow ? 'Serial1 and Serial2 are' : 'Serial1 is'} free for other devices: name the pins in begin().`] : []), ...(board.notes || [])
  ].filter(Boolean);
}
/** Why real hardware mode cannot run this board, or ''. */
export const notReal = board => board.chip.real ? '' : `Real hardware mode does not have the chip of the ${board.name} yet: the ${board.chip.name}.`;
const place = (gpio, board) => { const name = pinOf(gpio, board); return !name || board.numbered && +name === gpio ? `GPIO ${gpio}` : board.numbered ? name : `${name} (GPIO ${gpio})`; };
