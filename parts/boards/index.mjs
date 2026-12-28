// The boards. One board is one small file of data in this folder. To add one, write its file and put it into the list below:
//
//   name               in the page, and in circuit.json as the setting "model" of the board
//   maker, from        who makes it, and the page with its pins
//   chip               see chips.mjs. arduino: its name for the Arduino IDE (esp32:esp32:...). macro: ARDUINO_... for the sketch, if that is another word
//   flash, psram       megabytes. schemes: how the flash memory can be shared, see schemes.mjs. Without it: what all boards with 4 MB can do
//   left, right        the pins as printed on the board, from the top to the bottom: "D4=6" is the pin D4 with GPIO 6. Two pins with the same name get .1 and .2
//   hidden             pins that lead only to something on the board: { name: { gpio, x, y } }. inside: GPIOs for things on the board that the simulator does not need
//   names              the names of pins that a sketch can use
//   led                null, or the light on the board: { gpio, on: the level that switches it on, volts, ohms, colors: [off, on] }
//   carries            parts that are soldered onto the board: [{ id, type, props, pins: { pin of the part: pin of the board } }]. circuit.json does not have them
//   notes              what a beginner must know about this board, in short sentences: for the page and for AI agents
//   boot               the GPIO of the BOOT button. usb: is Serial the USB socket?
//   width, height, top, draw()     the picture. Below "top" there is a pin every 27 points
import { chips, range } from './chips.mjs';
import devkit from './esp32-devkit-v1.mjs';
import xiaoC3 from './xiao-esp32c3.mjs';
import xiaoC6 from './xiao-esp32c6.mjs';
import xiaoS3 from './xiao-esp32s3.mjs';
import xiaoSense from './xiao-esp32s3-sense.mjs';

const step = 27, pairs = list => Object.fromEntries((list || '').split(/\s+/).filter(Boolean).map(t => { const [name, gpio] = t.split('='); return [name, gpio === undefined ? null : +gpio]; }));
/** What a pin is: "ground", "3.3 V", "5 V", "gpio", or "" for EN and others. */
export const kindOf = (name, gpio) => gpio !== null && gpio !== undefined ? 'gpio' : /^GND/.test(name) ? 'ground' : /^3V3/.test(name) ? '3.3 V' : /^(VIN|5V|VBUS)/.test(name) ? '5 V' : '';

/** Everything that can be known from the data of a board. */
function complete(b) {
  const chip = chips[b.chip], names = pairs(b.names), pins = {}, gpio = {}, printed = new Map(), analog = new Set([...range(chip.adc1), ...(chip.adc2?.why === 'wifi' ? range(chip.adc2.pins) : [])]);
  /** Does the board have the numbers of the GPIOs printed? Then D4 is GPIO 4. */
  const numbered = Object.entries({ ...pairs(b.left), ...pairs(b.right) }).every(([name, n]) => n === null || !/^(D|IO|G|GPIO)?\d+$/.test(name) || +name.replace(/\D/g, '') === n);
  /** What the page says about a pin next to its name: "GPIO 6, SDA". */
  const about = (name, n) => n === null || b === devkit ? '' : [...(numbered ? [] : [`GPIO ${n}`]), ...Object.keys(names).filter(k => names[k] === n && k !== name && /^(SDA|SCL|SCK|MISO|MOSI|TX|RX|A\d+)$/.test(k)), ...(analog.has(n) && !Object.keys(names).some(k => /^A\d/.test(k) && names[k] === n) ? ['analog'] : [])].join(', ');
  for (const side of ['left', 'right']) Object.entries(pairs(b[side])).forEach(([name, n], i) => {
    pins[name] = { x: side === 'left' ? 12 : b.width - 12, y: b.top + i * step, side, label: name.split('.')[0], kind: kindOf(name, n), about: about(name, n) };
    gpio[name] = n;
    if (n !== null) printed.set(n, name);
  });
  for (const [name, { gpio: n, x, y }] of Object.entries(b.hidden || {})) { pins[name] = { x, y, side: 'right', label: name, hidden: true, kind: 'gpio' }; gpio[name] = n; if (!printed.has(n)) printed.set(n, name); }
  const all = kind => Object.keys(pins).filter(name => pins[name].kind === kind);
  return { macro: b.arduino, usb: false, schemes: 'default default_ffat min_spiffs no_ota huge_app', ...b, chip, chipId: b.chip, numbered, names, pins, gpio, printed, grounds: all('ground'), plus3: all('3.3 V'), plus5: all('5 V'), size: [b.width, b.height] };
}

export const boards = new Map([devkit, xiaoC3, xiaoS3, xiaoSense, xiaoC6].map(b => [b.name, complete(b)]));
export const usual = devkit.name;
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
  const { chip, led, names } = board, serial = [names.SDA, names.SCL].every(n => n !== undefined) ? `I2C: SDA is ${place(names.SDA, board)}, SCL is ${place(names.SCL, board)}.` : '';
  return [
    `Chip ${chip.name}: ${chip.cores === 1 ? 'one core' : 'two cores'}, ${chip.mhz[0]} MHz, ${board.flash} MB flash${board.psram ? `, ${board.psram} MB PSRAM (off in the usual settings)` : ''}. ${chip.classic ? 'Wi-Fi, Bluetooth LE and Bluetooth Classic' : 'Wi-Fi and Bluetooth LE, no Bluetooth Classic'}.`,
    `analogRead: ${pinsInWords(chip.adc1, board)}.`, ...(range(chip.touch).length ? [`touchRead: ${pinsInWords(chip.touch, board)}.`] : ['It has no touch pins.']), ...(chip.dac ? [] : ['It has no dacWrite().']),
    serial, led ? `LED_BUILTIN is GPIO ${led.gpio}. It is on at ${led.on ? 'HIGH' : 'LOW'}.` : 'It has no LED for the sketch, and the name LED_BUILTIN does not exist.',
    ...(board.usb ? [`Serial is the USB socket. ${chip.uart.length > 2 && !chip.slow ? 'Serial1 and Serial2 are' : 'Serial1 is'} free for other devices: name the pins in begin().`] : []), ...(board.notes || [])
  ].filter(Boolean);
}
/** Why real hardware mode cannot run this board, or ''. */
export const notReal = board => board.chip.real ? '' : `Real hardware mode does not have the chip of the ${board.name} yet: the ${board.chip.name}.`;
const place = (gpio, board) => pinOf(gpio, board) ? board.numbered ? pinOf(gpio, board) : `${pinOf(gpio, board)} (GPIO ${gpio})` : `GPIO ${gpio}`;
