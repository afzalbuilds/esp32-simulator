// Real hardware mode: the thread of an Arduino with an AVR chip (Uno R3, Nano). It runs the real program of the sketch on an emulated chip
// (atmega.mjs), and connects it with the circuit (wires.mjs). core.mjs does the same for the ESP32 family, and chip.mjs takes the right one.
import { closeSync, existsSync, openSync, readFileSync, writeFileSync, writeSync } from 'node:fs';
import { workerData } from 'node:worker_threads';
import { boardOf } from '../../parts/boards/index.mjs';
import { EEPROM, HERTZ, RAM, makeAtmega, readHex } from './atmega.mjs';
import { makeWires, MS, US } from './wires.mjs';

const { job, port, bell } = workerData, { chip: about } = boardOf({ props: { model: job.model } });
const STEP = 1000 * MS / HERTZ, TX = 1, RX = 0, SDA = 18, SCL = 19, SCK = 13, MISO = 12, MOSI = 11;   // STEP: one cycle of this chip, in the time of the lines
const at = name => job.symbols?.[name] ? job.symbols[name].at & 0xffff : 0;   // a variable of the program. The compiler adds 0x800000 to the addresses of the memory
const received = at('twi_masterBufferLength'), heap = at('__brkval'), last = at('__bss_end');

// What the sketch writes into the EEPROM is in the file at once. A new upload does not change it, as on the real board.
const eeprom = new Uint8Array(EEPROM).fill(0xff);
if (existsSync(job.flash)) eeprom.set(readFileSync(job.flash).subarray(0, EEPROM)); else writeFileSync(job.flash, eeprom);
const file = openSync(job.flash, 'r+'), saved = address => writeSync(file, eeprom, address, 1, address);
process.on('exit', () => closeSync(file));

let began = 0, chip;   // began: the time when the chip started last
const time = () => began + chip.cpu.cycles * STEP;
const wires = makeWires({ job, port, bell, numbers: [...Array(22).keys()], input: (n, level) => chip.input(n, level), alarm });
/** There is at most one event for the changes that sensors planned. */
let planned = Infinity;
function due() { planned = Infinity; wires.due(time() + STEP); }
function alarm(t) { if (t >= planned) return; if (planned < Infinity) chip.cpu.clearClockEvent(due); planned = t; chip.cpu.addClockEvent(due, Math.round((t - time()) / STEP)); }

const on = {
  pin: (n, out, level, pull) => wires.pin(time(), n, out, level, pull),
  before: () => wires.before(time()),
  volts(channel) {
    wires.before(time());
    const mV = wires.millivolts(14 + channel);
    return mV < 0 ? 1.2 + Math.random() * 0.4 : mV / 1000;   // nothing is connected: the value jumps, and many sketches use this for randomSeed()
  },
  spi: byte => wires.spi(time(), SCK, MISO, MOSI, byte),
  i2c: {
    find: (hertz, address) => wires.i2cFind(time(), SDA, SCL, Math.round(hertz), address),
    write: (hertz, address, data) => wires.i2cWrite(time(), SDA, SCL, Math.round(hertz), address, data),
    read: (hertz, address, count) => wires.i2cRead(time(), SDA, SCL, Math.round(hertz), address, count),
    count: memory => received ? memory[received] + 1 : 32   // the library Wire knows how many bytes it wants. The bus itself does not tell it
  },
  sent(byte, speed) { wires.monitor(speed, byte); wires.serial(time(), 0, RX, TX, speed, [byte]); },
  hint: wires.hint
};
function start(ram) { planned = Infinity; chip = makeAtmega({ program, eeprom, saved, ram, on }); }
const program = readHex(readFileSync(`${job.firmware}.hex`, 'latin1'));
start();
wires.restart(0);

wires.run({
  hear: (number, data) => chip.hear(data),
  dip() { began = time(); start(); wires.restart(began, true); },
  run(until) {
    chip.run(Math.ceil((until - began) / STEP));
    const { cpu } = chip, top = heap && cpu.data[heap] | cpu.data[heap + 1] << 8 || last;
    if (cpu.SP < top) wires.hint(`The memory of the board is full: this chip has only ${RAM / 1024} KB. The sketch writes over its own variables now, so it can do anything, and a real board does the same. Use fewer or smaller variables, and write texts as F("text").`);
    if (chip.over) {
      if (chip.over === 'lost') wires.hint('The sketch ran into a place without a program, and the board started again. A real board does the same. Often the memory is full, or the sketch writes behind the end of an array.');
      began = time(); start(cpu.data.slice(0x100)); wires.restart(began);
    }
    return time();
  }
});
