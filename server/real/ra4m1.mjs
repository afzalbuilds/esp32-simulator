// Real hardware mode: the thread of an Arduino with a Renesas RA4M1 (Uno R4 WiFi, Uno R4 Minima, Nano R4). It runs the real program of the
// sketch on an emulated chip (chip-ra4m1.wasm, made by ra4m1/build.mjs), and connects it with the circuit (wires.mjs).
//
// The job:  chip      chip-ra4m1.wasm
//           kind      'unor4wifi', 'minima' or 'nanor4'
//           firmware  the way to the .bin and .elf of the sketch, without the ending
//           flash     the file with the EEPROM of this board (8 KB). A new upload does not change it, as on the real board
//           files     a folder for the memory cards. symbols: { name: { at } } for the names in ra4m1/watched.mjs. addr2line: a program, or ''
//           slower    only for tests
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { basename } from 'node:path';
import { workerData } from 'node:worker_threads';
import { BOARDS } from './ra4m1/pins.mjs';
import { WATCHED } from './ra4m1/watched.mjs';
import { makeWires, MS } from './wires.mjs';

const { job, port, bell } = workerData, board = BOARDS[job.kind];
const AREF = -2, FLASH = 0x40000, PROGRAM = 0x4000, EEPROM = 0x2000, LIGHTS = 96;
const LOOK = 28.8 * MS;                        // how often the page hears about the matrix: three rounds of its library, so a light does not seem to flicker
const [AT_FLASH, AT_EEPROM, AT_LETTER, AT_RAM] = [0, 1, 2, 3];
const FAULTS = ['', 'an address that does not exist', 'a place without a program', 'a place without a program', 'the calculator before it was on', 'an address that does not fit', 'a division by zero', 'a stop'];
const number = new Map(board.reach.map(n => [board.pins[n], n]));     // from the pin of the chip to the number of Arduino

// A line that a sensor holds LOW stays LOW when the chip lets it go. wires.mjs says HIGH in this moment, so the DS18B20 could never send a 0.
let part = '';                                 // who changes an input now: 'chip' (its own pin is different) or 'sensor' (its planned pulse)
const held = new Set();
function input(n, level) {
  if (part === 'chip' && held.has(n)) return;
  if (part === 'sensor') { if (level) held.delete(n); else held.add(n); }
  x.input(board.pins[n], level);
}
const wires = makeWires({ job, port, bell, numbers: board.reach, input, alarm: t => x.alarm(t) });
const num = pin => number.get(pin) ?? -1;
let u8, socket = [], usbTold = false, modem = null;
const bytes = () => { if (u8?.buffer !== x.memory.buffer) u8 = new Uint8Array(x.memory.buffer); return u8; };
const letter = count => { const at = x.place(AT_LETTER); return bytes().slice(at, at + count); };
const host = {
  pin: (t, pin, out, level, pull) => { const n = num(pin); if (n < 0) return; part = 'chip'; wires.pin(t, n, !!out, level, !!pull); part = ''; },
  before: t => wires.before(t),
  volts: (t, pin) => { if (pin === AREF || !number.has(pin)) return -1; wires.before(t); return Math.round(wires.millivolts(num(pin))); },
  spi: (t, sck, miso, mosi, byte) => wires.spi(t, num(sck), num(miso), num(mosi), byte),
  find: (t, sda, scl, hertz, address) => +wires.i2cFind(t, num(sda), num(scl), hertz, address),
  write: (t, sda, scl, hertz, address, count) => wires.i2cWrite(t, num(sda), num(scl), hertz, address, letter(count)),
  read(t, sda, scl, hertz, address, count) { const data = wires.i2cRead(t, num(sda), num(scl), hertz, address, count); bytes().set(data, x.place(AT_LETTER)); return data.length; },
  serial(t, unit, baud, byte) {
    if (unit === board.monitor) wires.monitor(baud, byte);
    else if (unit === board.modem) modem?.hear(t, byte);
    else if (unit === 2) wires.serial(t, 1, 0, 1, baud, [byte]);
  },
  analog(t, pin, millivolts) { const n = num(pin); if (n >= 0) wires.say(millivolts < 0 ? `V ${n}` : `V ${n} ${millivolts}`); },
  usb(t, byte) { if (!usbTold) { usbTold = true; wires.say('B usb'); } socket.push(byte); },
  due: t => { part = 'sensor'; wires.due(t); part = ''; },
  watched: () => 0,
  unknown() {}
};

const x = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(job.chip)), { env: host }).exports;
const program = readFileSync(`${job.firmware}.bin`);
if (program.length > FLASH - PROGRAM) throw new Error('The sketch is larger than the flash memory of this board.');
bytes().fill(0xff, x.place(AT_FLASH), x.place(AT_FLASH) + FLASH);
u8.set(program, x.place(AT_FLASH) + PROGRAM);
for (const [name, what] of Object.entries(WATCHED)) if (job.symbols?.[name]) x.watch(job.symbols[name].at, what);

// What the sketch writes into the EEPROM is in the file at once.
const eeprom = () => bytes().subarray(x.place(AT_EEPROM), x.place(AT_EEPROM) + EEPROM);
eeprom().fill(0xff);
if (existsSync(job.flash)) eeprom().set(readFileSync(job.flash).subarray(0, EEPROM)); else writeFileSync(job.flash, eeprom());
const file = openSync(job.flash, 'r+');
process.on('exit', () => closeSync(file));

/** The matrix of the Uno R4 WiFi: only one light is on at a time, so its share of the time is its brightness. */
const matrix = board.matrix ? { at: x.matrix(1), since: 0, old: new Float64Array(LIGHTS), told: '' } : null;
function lights(t) {
  const now = new Float64Array(x.memory.buffer, matrix.at, LIGHTS).slice(), cycles = (t - matrix.since) / 5;
  const next = Buffer.from(now.map((v, i) => 17 * Math.round(15 * Math.min(1, (v - matrix.old[i]) * LIGHTS / cycles)))).toString('hex');
  matrix.old = now; matrix.since = t;
  if (next !== matrix.told) wires.say(`l ${matrix.told = next}`);
}

/** The program made a mistake that the chip does not forgive. The simulator says where. Then the board does what its own program wants. */
let crashes = 0;
function crashed() {
  const [pc, address, lr, what] = [1, 2, 3, 4].map(k => x.state(k) >>> 0), places = [];
  if (job.addr2line) try {
    const lines = execFileSync(job.addr2line, ['-fCe', `${job.firmware}.elf`, ...[pc, lr - 3].map(a => (a >>> 0 & ~1).toString(16))], { encoding: 'utf8', timeout: 5000 }).split('\n');
    for (let i = 0; i + 1 < lines.length; i += 2) if (lines[i] !== '??') places.push(`${lines[i].replace(/\(.*/, '()')}${/\.(ino|cpp|h):\d+/.test(lines[i + 1]) ? `, ${basename(lines[i + 1]).replace(/:(\d+).*/, ' line $1').replace('.ino.cpp', '.ino')}` : ''}`);
  } catch { /* the hint has only the address then */ }
  const where = places.length ? `in ${[...new Set(places)].join(', called from ')}` : `at the address 0x${pc.toString(16)}`;
  wires.hint(`The sketch has crashed ${where}. It used ${FAULTS[what] || 'something that does not exist'}${what === 1 || what === 5 ? ` (0x${address.toString(16)})` : ''}. Often a pointer is wrong, or an array is too short. A real board stops here too.`);
}

const typed = [];      // text for the serial ports that the chip has no space for yet
function type() {
  while (typed.length) {
    const { unit, data } = typed[0];
    let i = 0;
    while (i < data.length && (unit === 'usb' ? x.hear_usb(data[i]) : x.hear(unit, data[i]))) i++;
    if (i < data.length) { typed[0].data = data.subarray(i); return; }
    typed.shift();
  }
}

x.restart(0);
wires.restart(0);
wires.run({
  hear(number, data) { typed.push({ unit: number === 1 ? 2 : board.usb ? 'usb' : board.monitor, data }); },
  dip() { held.clear(); x.restart(0); wires.restart(x.now(), true); },
  run(until) {
    if (typed.length) type();
    let t = x.run(until);
    if (t < 0) { t = -t; held.clear(); wires.restart(t); x.restart(1); usbTold = false; modem?.restart(); }
    if (x.state(0) !== crashes) { if (!crashes) crashed(); crashes = x.state(0); }
    if (x.state(6)) writeSync(file, eeprom(), 0, EEPROM, 0);
    if (socket.length) { port.postMessage({ text: Buffer.from(socket) }); socket = []; }
    if (matrix && t - matrix.since >= LOOK) lights(t);
    return t;
  }
});
