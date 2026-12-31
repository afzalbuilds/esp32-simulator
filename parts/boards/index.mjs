// The boards. One board is one small file of data in this folder. To add one, write its file and put it into the list below:
//
//   name               in the page, and in circuit.json as the setting "model" of the board
//   inShort            what makes this board special, in a few words: for the list of boards in the page
//   maker, from        who makes it, and the page with its pins. The page shows the boards of a maker together
//   chip               see chips.mjs. arduino: its name for the Arduino IDE (esp32:esp32:...). macro: ARDUINO_... for the sketch, if that is another word
//   flash, psram       megabytes. slowFlash: ESP.getFlashChipMode() says DIO, not QIO. psramOn: the Arduino IDE always switches the PSRAM of this board on. schemes: how the flash memory can be shared, see schemes.mjs. Without it: what all boards with 4 MB can do
//   left, right        the pins as printed on the board, from the top to the bottom: "D4=6" is the pin D4 with GPIO 6, and "4" is GPIO 4. Two pins with the same name get .1 and .2
//   sockets            for a board whose pins are not in two long rows: [{ side, x, y, gap, pins }], the place of the first pin. The others follow every 27 points, to the right or downward.
//                      gap: how far away the names are, when they do not fit into the socket
//   positions          for a board with a display: it can lie in four ways on the table, see "lying" in ../shared.mjs. It is drawn as for setRotation(1). above: room for things over the board that do not turn with it
//   prints             for pins with another text on the board than their name here: { GND: 'G' }
//   hidden             pins that lead only to something on the board: { name: { gpio, x, y } }. inside: GPIOs for things on the board that the simulator does not need
//   numbers            only for a board where a sketch writes other numbers than those of the GPIOs: the GPIO behind 0, 1, 2 and so on. With '44 43 5', digitalWrite(2, HIGH) switches GPIO 5
//   names              the names of pins that a sketch can use. defines: more words that the ESP32 package has for this board, as macros: { NAME: value }
//   uses               what else hangs on a GPIO, so that it is not free, or what a pin without a GPIO is for: { 21: 'the light of the display', SPEAK: 'for a speaker' }
//   pulls              resistors on the board, from a GPIO to 3.3 V: { 27: 10000 }
//   led                null, or the light on the board: { gpio, on: the level that switches it on, volts, ohms, colors: [off, on] }. transistor: it takes its current from somewhere else, and the pin only switches it
//   trio               three lights in one, each between 3.3 V and a pin, so it is on at LOW: { red, green, blue: the GPIOs, volts: [of red, green, blue], ohms }. ready: the ESP32 package has made the three pins outputs before setup()
//   rgb                a light with a chip inside (WS2812), for every color: { gpio }. builtin: the GPIO of RGB_BUILTIN in the ESP32 package, if that is another one
//   memory             more pins that the memory of this board needs: '35-37'. The flash pins of the chip are known, see chips.mjs
//   carries            parts that are soldered onto the board: [{ id, type, props, pins: { pin of the part: pin of the board } }]. circuit.json does not have them. at: its place in the picture of the board, or
//                      above: its place over the board, as in "transform". Without a place, it cannot be seen. resets: the pin RST of the board restarts it, too
//   better             pins that are better than the usual ones, because those have other work on this board: { SDA: 27, SCL: 22 }
//   interrupts         the pins for attachInterrupt(), when they are others than those in chips.mjs. matrix: { across, down }: lights on the board with data-id "m0", "m1" and so on, row by row
//   wireless           true: a board with a chip of another maker that has Wi-Fi and Bluetooth. wifi: its library, for example 'WiFi.h': the Wi-Fi works here, too. radio: true: both work
//   notes              what a beginner must know about this board, in short sentences: for the page and for AI agents
//   boot               the GPIO of the BOOT button, or null. usb: is Serial the USB socket? tinyUsb: the Arduino IDE takes TinyUSB for it. options: for real hardware mode, more choices in the menus of the Arduino IDE
//   usbIs              the name, the maker and the two numbers that a computer reads from the USB device. Without it: the usual ones of the ESP32 package
//   width, height, top, draw()     the picture. Below "top" there is a pin every 27 points. dark: the names of the pins are dark. draw() gets how often the board is turned to the right
import { lying, turned } from '../shared.mjs';
import nanoEsp from './arduino-nano-esp32.mjs';
import nanoR4 from './arduino-nano-r4.mjs';
import nano from './arduino-nano.mjs';
import uno from './arduino-uno-r3.mjs';
import unoMinima from './arduino-uno-r4-minima.mjs';
import unoWifi from './arduino-uno-r4-wifi.mjs';
import yellow from './cheap-yellow-display.mjs';
import { chips, range } from './chips.mjs';
import superMini from './esp32-c3-supermini.mjs';
import devkitC3 from './esp32-c3-devkitm-1.mjs';
import devkitC6 from './esp32-c6-devkitc-1.mjs';
import devkit from './esp32-devkit-v1.mjs';
import devkitC from './esp32-devkitc-v4.mjs';
import devkitS3v11 from './esp32-s3-devkitc-1-v1.1.mjs';
import devkitS3 from './esp32-s3-devkitc-1.mjs';
import pico2w from './raspberry-pi-pico-2-w.mjs';
import pico2 from './raspberry-pi-pico-2.mjs';
import picoW from './raspberry-pi-pico-w.mjs';
import pico from './raspberry-pi-pico.mjs';
import xiaoC3 from './xiao-esp32c3.mjs';
import xiaoC6 from './xiao-esp32c6.mjs';
import xiaoS3 from './xiao-esp32s3.mjs';
import xiaoSense from './xiao-esp32s3-sense.mjs';

const step = 27;
/** "3V3 4 D5=7" → [['3V3', null], ['4', 4], ['D5', 7]]. A list and not an object, because an object puts names like "4" first. */
const pairs = text => (text || '').split(/\s+/).filter(Boolean).map(t => { const [name, gpio = /^\d+$/.test(t) ? t : null] = t.split('='); return [name, gpio === null ? null : +gpio]; });
/** What a pin without a GPIO is: "ground", "3.3 V", "5 V", "reset" for EN, RST and RUN, or "nothing". */
const kindOf = name => /^GND/.test(name) ? 'ground' : /^3V3/.test(name) ? '3.3 V' : /^(VIN|5V|VBUS|VSYS|IOREF)/.test(name) ? '5 V' : /^(EN|RST|RUN)(\.\d)?$/.test(name) ? 'reset' : 'nothing';

/** Everything that can be known from the data of a board. */
export function complete(b) {
  const chip = b.interrupts ? { ...chips[b.chip], interrupts: b.interrupts } : chips[b.chip], numbers = b.numbers ? b.numbers.split(' ').map(Number) : null, names = Object.fromEntries(pairs(b.names)), pins = {}, gpio = {}, printed = new Map(), analog = new Set([...range(chip.adc1), ...(chip.adc2?.why === 'wifi' ? range(chip.adc2.pins) : [])]);
  /** The memory needs these pins. Some boards have them on their edge anyway. */
  const flash = range(chip.flash), psram = range(b.memory), taken = n => flash.includes(n) || psram.includes(n);
  /** Does the board have the numbers of the GPIOs printed? Then D4 is GPIO 4. */
  const rows = [...(b.left ? [{ side: 'left', x: 12, y: b.top, pins: b.left }] : []), ...(b.right ? [{ side: 'right', x: b.width - 12, y: b.top, pins: b.right }] : []), ...(b.sockets || [])];
  const numbered = rows.flatMap(r => pairs(r.pins)).every(([name, n]) => n === null || taken(n) || !/^(D|IO|G|GPIO)?\d+$/.test(name) || +name.replace(/\D/g, '') === n);
  /** What the page says about a pin next to its name: "GPIO 6, SDA". */
  const about = (name, n) => {
    if (b === devkit || n === null) return b.uses?.[name.split('.')[0]] ?? (b !== devkit && kindOf(name) === 'nothing' ? 'it leads to nothing' : '');
    const own = numbers?.indexOf(n) ?? -1, words = numbered && /\d/.test(name) && +name.split('.')[0].replace(/\D/g, '') === n ? [] : [...(own >= 0 && !(/^D\d+$/.test(name) && name === `D${own}`) ? [`${own} in the sketch`] : []), chip.word ? `${n} in the sketch` : `GPIO ${n}`], also = Object.keys(names).filter(k => names[k] === n && k !== name && /^(SDA|SCL|SCK|MISO|MOSI|TX|RX|A\d+)$/.test(k));
    if (taken(n)) return [...words, `it belongs to the ${flash.includes(n) ? 'flash memory' : 'PSRAM'}, do not use it`].join(', ');
    return [...words, ...also, ...(analog.has(n) && !also.some(k => /^A/.test(k)) ? [range(chip.onlyAnalog).includes(n) ? 'only analogRead' : 'analog'] : []), ...(b.led?.gpio === n ? ['the light'] : []), ...(b.rgb?.gpio === n ? ['the RGB light'] : []), ...['red', 'green', 'blue'].filter(color => b.trio?.[color] === n).map(color => `${color} of the RGB light`), ...(b.boot === n ? ['the button BOOT'] : []), ...(b.uses?.[n] ? [b.uses[n]] : []), ...(b.pulls?.[n] ? ['the board has a resistor to 3.3 V there'] : [])].join(', ');
  };
  const twins = [];   // two pins with the same GPIO: a wire inside of the board joins them
  for (const { side, x, y, gap, pins: list } of rows) pairs(list).forEach(([name, n], i) => {
    const [first] = name.split('.'), across = side === 'top' || side === 'bottom';
    pins[name] = { x: across ? x + i * step : x, y: across ? y : y + i * step, side, label: b.prints?.[first] ?? first, kind: n === null ? kindOf(name) : taken(n) ? 'memory' : 'gpio', about: about(name, n), ...(gap ? { gap } : {}) };
    gpio[name] = n;
    if (n !== null) { const first_ = printed.get(n), again = /^(SDA|SCL)$/.test(first_); if (first_) twins.push(again ? [name, first_] : [first_, name]); if (!first_ || again) printed.set(n, name); }   // the Uno has A4 and A5 a second time, with the names SDA and SCL
  });
  for (const [name, { gpio: n, x, y }] of Object.entries(b.hidden || {})) { pins[name] = { x, y, side: 'right', label: name, hidden: true, kind: 'gpio' }; gpio[name] = n; if (!printed.has(n)) printed.set(n, name); }
  const all = kind => Object.keys(pins).filter(name => pins[name].kind === kind), grounds = all('ground'), plus3 = all('3.3 V'), plus5 = all('5 V').sort((a, b) => /^(VIN|VSYS|IOREF)/.test(a) - /^(VIN|VSYS|IOREF)/.test(b)), [reset] = all('reset');
  const light = b.rgb && { id: 'rgb', type: 'neopixel', props: { shape: 'one LED' }, pins: { din: printed.get(b.rgb.gpio), vcc: plus3[0], gnd: grounds[0] } };
  const board = { macro: b.arduino, options: '', usb: false, schemes: chip.core ? '' : 'default default_ffat min_spiffs no_ota huge_app', ...b, ...(light ? { carries: [...(b.carries || []), light], rgb: { builtin: b.rgb.gpio, ...b.rgb } } : {}),
    chip, chipId: b.chip, numbered, numbers, names, pins, gpio, printed, twins, grounds, plus3, plus5, reset, size: [b.width, b.height],
    own: new Set([b.boot, ...(b.led && !b.led.on ? [b.led.gpio] : []), ...(b.trio ? [b.trio.red, b.trio.green, b.trio.blue] : []), ...Object.keys(b.pulls || {}).map(Number)]) };   // GPIOs with a level from the board itself: the button BOOT, lights at 3.3 V, and resistors
  return b.positions ? { ...lie(board, 0), lying: Object.fromEntries(Object.entries(lying).map(([name, quarters]) => [name, lie(board, quarters)])) } : b.above ? lie(board, 0) : board;
}
/** The same board, turned to the right. Only its picture and the places of its pins are others. */
function lie(b, quarters) {
  const { size: [w, h], transform, pins } = turned(quarters, b.width, b.height, b.pins), { above = 0 } = b;
  return { ...b, quarters, transform: `translate(0 ${above}) ${transform}`, size: [w, h + above], pins: Object.fromEntries(Object.entries(pins).map(([name, q]) => [name, { ...q, y: q.y + above }])) };
}

/** The menu "Pin Numbering" of the Arduino IDE. Only boards with "numbers" have it. The first one is what it takes without a choice. */
export const numberings = ['By Arduino pin (default)', 'By GPIO number (legacy)'];
export const boards = new Map([devkit, superMini, yellow, uno, nano, unoWifi, unoMinima, nanoR4, pico, picoW, pico2, pico2w, nanoEsp, devkitC, devkitS3, devkitS3v11, devkitC3, devkitC6, xiaoC3, xiaoS3, xiaoSense, xiaoC6].map(b => [b.name, { ...complete(b), ...(b.numbers ? { withGpios: { ...complete({ ...b, numbers: undefined, options: [b.options, 'PinNumbers=byGPIONumber'].filter(Boolean).join(',') }), byGpio: true } } : {}) }]));
export const usual = devkit.name;
/** maker → the names of its boards, for the lists in the page */
export const makers = new Map([...Map.groupBy(boards.values(), b => b.maker)].map(([maker, all]) => [maker, all.map(b => b.name)]));
/** The menu "USB Mode" of the Arduino IDE, for chips with a USB port that can be more than a serial port. */
export const usbModes = ['Hardware CDC and JTAG', 'USB-OTG (TinyUSB)'];
/** The usual USB Mode of a board, or undefined when it has no such menu. */
export const usbModeOf = b => b.chip.otg ? usbModes[+!!b.tinyUsb] : undefined;
const switched = new Map(), usbOption = (b, tiny) => [...(b.options || '').split(',').filter(o => o && !o.startsWith('USBMode=')), `USBMode=${tiny ? 'default' : 'hwcdc'}`].join(',');
/** The same board with the other USB Mode. */
function otherUsb(b) { if (!switched.has(b)) switched.set(b, { ...b, tinyUsb: !b.tinyUsb, usualUsb: b, options: usbOption(b, !b.tinyUsb) }); return switched.get(b); }
/** The board of a circuit: the data for its setting "model" and for the other settings. */
export const boardOf = part => {
  const m = boards.get(part?.props?.model) || boards.get(usual), b = m.withGpios && part.props.numbering === numberings[1] ? m.withGpios : m.lying?.[part.props.position] || m, usb = part?.props?.usb;
  return usb && b.chip.otg && usbModes.includes(usb) && usb !== usbModeOf(b) ? otherUsb(b) : b;
};
/** Does a program for the one board run on the other one, too? A board that only lies in another way is the same one. */
export const sameBoard = (a, b) => a.name === b.name && !a.byGpio === !b.byGpio && !a.tinyUsb === !b.tinyUsb;
/** The same for a whole circuit. */
export const boardIn = circuit => boardOf(circuit?.parts?.find?.(p => p?.type === 'board'));
/** The number of the GPIO behind a printed name, or null: "D4" → 6 */
export const gpioOf = (name, board) => board.gpio[name] ?? null;
/** What a sketch writes for a GPIO: the same number, or on a board with numbers of its own that one: 8 → 5. -1: it has none. */
export const numberOf = (gpio, board) => board.numbers ? board.numbers.indexOf(gpio) : gpio;
/** The word for a pin in a sketch, when somebody moves a circuit to another board: 4, D4 or A0. */
export const wordFor = (name, board) => board.chip.word ? /^A\d/.test(name) ? name : String(board.gpio[name]) : board.numbered ? String(board.gpio[name]) : name;
/** The other way: the GPIO behind a number in the sketch, or -1. */
export const behind = (number, board) => board.numbers ? board.numbers[number] ?? -1 : number;
/** From a GPIO to its pin: 6 → "D4", or undefined when no pin of the board has this GPIO. */
export const pinOf = (gpio, board) => { const name = board.printed.get(gpio); return board.pins[name]?.hidden ? undefined : name; };
/** The name of a light in the sketch: LED_RED, or LED_BUILTIN when its pin leads to nothing else. */
const lightAt = (gpio, board) => { const color = ['red', 'green', 'blue'].find(c => board.trio?.[c] === gpio); return color ? `LED_${color.toUpperCase()}` : board.led?.gpio === gpio && !pinOf(gpio, board) ? 'LED_BUILTIN' : undefined; };
/** For chips where nobody says "GPIO": "GPIO 9 has" becomes "Pin 9 has", and "GPIO 14" becomes "A0". */
const inOwnWords = (text, board) => text.replace(/([.!?] )?\bGPIO (\d+)\b/g, (all, before = '', n, at) => { const name = pinOf(+n, board) || lightAt(+n, board), { word } = board.chip, first = before || !at; return `${before}${name && !/^\d+$/.test(name) ? name : `${first ? word[0].toUpperCase() + word.slice(1) : word} ${n}`}`; });
/** A message for a board without the numbers of the GPIOs has both names in it: "GPIO 6" becomes "D4 (GPIO 6)", and "SDA (GPIO 6)" becomes "SDA (D4, GPIO 6)".
    What the sketch must write gets its name, too: "pinMode(6, OUTPUT)" becomes "pinMode(D4, OUTPUT)". */
export const named = (text, board) => board.chip.word ? inOwnWords(text, board) : board.numbered ? text : text.replace(/(\S+ )?(\()?\bGPIO (\d+)\b/g, (all, before = '', open = '', n) => {
  const name = pinOf(+n, board), light = lightAt(+n, board);
  if (light && !open && before !== `${light} `) return `${before}${light} (${name ? `${name}, ` : ''}GPIO ${n})`;
  return !name || (open && before === `${name} `) ? all : open ? `${before}(${name}, GPIO ${n}` : `${before}${name} (GPIO ${n})`;
}).replace(/\bpinMode\((\d+)(?=, )/g, (all, n) => { const gpio = behind(+n, board), name = pinOf(gpio, board), word = lightAt(gpio, board) || (board.names[name] === gpio ? name : undefined); return word ? `pinMode(${word}` : all; });

/** Pins for a message: "GPIO 0, 2, 4, 12 to 15 or 32 to 39", or on a board without these numbers "D0, D1 or D2". */
export function pinsInWords(pins, board) {
  const numbers = range(pins).filter(n => n >= 0), names = board.numbered && !board.chip.word ? numbers.map(String) : numbers.map(n => pinOf(n, board)).filter(Boolean).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const next = (a, b) => a.replace(/\d+$/, '') === b.replace(/\d+$/, '') && +b.match(/\d+$/)?.[0] === +a.match(/\d+$/)?.[0] + 1, groups = [];
  for (const name of names) { const group = groups.at(-1); if (group && next(group.at(-1), name)) group.push(name); else groups.push([name]); }
  const words = groups.flatMap(g => g.length > 2 ? [`${g[0]} to ${g.at(-1)}`] : g);
  return words.length ? `${board.chip.word ? /^\d/.test(words[0]) ? `${board.chip.word} ` : '' : board.numbered ? 'GPIO ' : ''}${words.slice(0, -1).join(', ')}${words.length > 1 ? ' or ' : ''}${words.at(-1)}` : 'another pin';
}

/** For a board with numbers of its own: "D0 to D13 are 0 to 13, LED_RED, LED_GREEN and LED_BLUE are 14 to 16, A0 to A7 are 17 to 24". */
export function numbersInWords(board) {
  const kind = name => name.replace(/(\d+|_[A-Z]+)$/, ''), groups = [];
  board.numbers.forEach((gpio, number) => {
    const name = Object.keys(board.names).find(k => board.names[k] === gpio && /^([DA]\d|LED_)/.test(k)), last = groups.at(-1);
    if (last && kind(last.names[0]) === kind(name)) last.names.push(name); else groups.push({ names: [name], first: number });
  });
  return groups.map(({ names, first }) => `${/\d$/.test(names[0]) ? `${names[0]} to ${names.at(-1)}` : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`} are ${first} to ${first + names.length - 1}`).join(', ');
}

/** What a number in the sketch means, for a board that can have it in two ways, or ''. */
export const numberingOf = board => board.numbers ? `A sketch writes the number of the pin on the board, and not the GPIO: 5 is D5, and A0 to A7 are ${numberOf(board.names.A0, board)} to ${numberOf(board.names.A7, board)}.`
  : board.byGpio ? `A number in the sketch is a GPIO now: 5 is ${pinOf(5, board)}, and D5 is ${board.names.D5}.` : '';

/** For a chip of another maker whose flash memory is outside of it. */
const flashOf = board => board.chip.arch === 'rp2' ? `, ${board.flash} MB flash` : '';
/** The chip and the memory of a board in one line, for the list of boards. */
export const chipInWords = board => board.chip.about ? `${board.chip.name}, ${board.chip.about}${flashOf(board)}` : `${board.chip.name}, ${board.chip.cores === 1 ? 'one core' : 'two cores'}, ${board.flash} MB flash`;
/** What is special about a board, in short sentences: for the settings in the page, and for AI agents. */
export function factsOf(board) {
  const { chip, led, rgb, trio, names } = board, there = pins => board.sockets ? range(pins).filter(n => pinOf(n, board)).join(' ') : pins;   // a board with a few sockets: only the pins that somebody can reach
  const serial = board.better?.SDA !== undefined ? '' : [names.SDA, names.SCL].every(n => n !== undefined) ? `I2C: SDA is ${place(names.SDA, board)}, SCL is ${place(names.SCL, board)}.` : '';
  return [
    chip.about ? `Chip ${chip.name}: ${chip.about}${flashOf(board)}.${board.wifi ? ` Wi-Fi works with #include <${board.wifi}>. The simulator does not have the Bluetooth of this board yet.` : board.wireless ? ' The simulator does not have the Wi-Fi and Bluetooth of this board yet.' : ''}${chip.volts ? ` HIGH is ${chip.volts} V.` : ''}` : `Chip ${chip.name}: ${chip.cores === 1 ? 'one core' : 'two cores'}, ${chip.mhz[0]} MHz, ${board.flash} MB flash${board.psram ? `, ${board.psram} MB PSRAM${board.psramOn ? '' : ' (off in the usual settings)'}` : ''}. ${chip.classic ? 'Wi-Fi, Bluetooth LE and Bluetooth Classic' : 'Wi-Fi and Bluetooth LE, no Bluetooth Classic'}.`,
    numberingOf(board),
    `analogRead: ${pinsInWords(there(chip.adc1), board)}.${(!board.numbered || board.sockets) && chip.adc2?.why === 'wifi' && range(chip.adc2.pins).some(n => pinOf(n, board)) ? ` Without Wi-Fi also ${pinsInWords(there(chip.adc2.pins), board)}.` : ''}`, ...(range(chip.touch).length ? [`touchRead: ${pinsInWords(there(chip.touch), board)}.`] : chip.core ? [] : ['It has no touch pins.']), ...(chip.dac || chip.core ? [] : ['It has no dacWrite().']), ...(chip.pwm ? [`analogWrite: ${pinsInWords(there(chip.pwm), board)}.${chip.core && chip.dac ? ` At ${place(+chip.dac, board)} it gives a real voltage (DAC), from 0 to ${chip.volts} V.` : ''}`] : []),
    serial, led ? `LED_BUILTIN is ${place(led.gpio, board)}. It is on at ${led.on ? 'HIGH' : 'LOW'}.` : rgb ? `Its light has every color: rgbLedWrite(${rgb.builtin === rgb.gpio ? 'RGB_BUILTIN' : rgb.gpio}, red, green, blue), each from 0 to 255. It is at GPIO ${rgb.gpio}.` : trio ? 'The name LED_BUILTIN does not exist.' : 'It has no LED for the sketch, and the name LED_BUILTIN does not exist.',
    ...(chip.interrupts ? [`attachInterrupt: ${pinsInWords(chip.interrupts, board)}.`] : []), ...(chip.arch === 'avr' && 'D2' in board.pins ? ['A sketch writes only the number of a pin: 4 for D4. The names A0 to A7 stay.'] : []),
    ...(chip.arch === 'ra4m1' ? ['analogRead() gives 0 to 1023. After analogReadResolution(14) it gives 0 to 16383.'] : []),
    ...(chip.arch === 'rp2' ? ['analogRead() gives 0 to 1023. After analogReadResolution(12) it gives 0 to 4095.', `Serial is the USB socket. ${chip.uart.map(([rx, tx], i) => `Serial${i + 1} is at ${place(tx, board)} (TX) and ${place(rx, board)} (RX)`).join(', ')}.`] : board.usb && !chip.core ? [`Serial is the USB socket. ${chip.uart.length > 2 && !chip.slow ? 'Serial1 and Serial2 are' : 'Serial1 is'} free for other devices: name the pins in begin().`] : []), ...(board.notes || [])
  ].filter(Boolean);
}
/** The board for arduino-cli, together with its choices in the menus. */
export const fqbnOf = board => `${board.chip.core ?? 'esp32:esp32'}:${board.arduino}${board.options ? `:${board.options}` : ''}`;
/** The board as real hardware mode builds it. TinyUSB loses the first texts of a sketch, as on a real board. So a board that has it without a choice gets it only for a sketch that needs it. */
export const builtAs = (board, usb, code) => board.tinyUsb && (usb || /^\s*#\s*include\s*[<"]USB\w*\.h[>"]/m.test(code)) ? { ...board, options: usbOption(board, true) } : board;
/** Boards with a chip of another family have no usual way: their numbers and their memory are too different from those of a computer. The real program always runs on the emulated chip. */
export const onlyReal = board => !!board.chip.core;
/** Has this board Wi-Fi and Bluetooth? Every ESP32 here has both. A board with another chip says it with "radio". */
export const hasRadio = board => !board.chip.core || !!board.radio;
/** Does Wi-Fi work with this board here? */
export const hasWifi = board => hasRadio(board) || !!board.wifi;
/** Why real hardware mode cannot run this board, or ''. */
export const notReal = board => board.chip.real || onlyReal(board) ? '' : `Real hardware mode does not have the chip of the ${board.name} yet: the ${board.chip.name}.`;
/** Why this board has no port for upload programs, or ''. An ESP32 takes an upload with the program that is built into its chip, and that was made to work only for the first ESP32. The boards with a chip of another family get the whole program, see port.mjs. */
export const noPort = board => board.name === usual || onlyReal(board) ? '' : `The port works with the ${usual} and with the Arduino and Raspberry Pi Pico boards, but not with the ${board.name}.`;
/** The name of a board with a port in the board package for the Arduino IDE: "uno-r3", "pico-2-w". */
export const portName = board => board.name === usual ? 'devkit-v1' : board.name.replace(/^(Arduino|Raspberry Pi) /, '').toLowerCase().replaceAll(' ', '-');
const place = (gpio, board) => { const name = pinOf(gpio, board); if (board.chip.word) return !name || /^\d/.test(name) ? `${board.chip.word} ${gpio}` : name; return !name || board.numbered && +name === gpio ? `GPIO ${gpio}` : board.numbered ? name.split('.')[0] : `${name} (GPIO ${gpio})`; };
