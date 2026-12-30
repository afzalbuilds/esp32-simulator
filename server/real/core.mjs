// Real hardware mode: the emulated chip, and everything of the circuit that needs exact times. This is a thread of its own. It never
// goes back to the event loop of Node.js: it runs the chip for two milliseconds, hears the news, waits until the clock of this
// computer is there too, and runs again. chip.mjs does everything that has to do with the outside.
//
// Every chip is one WebAssembly file (docs/REAL-HARDWARE.md says where it comes from). It calls the functions in "host" in the moment
// when something happens. They answer with entries in its inbox: a pin gets a level, now or later, or a voltage, or it is touched.
// "t" is always the time of the chip: cycles of 240 MHz since the power came on, also for a chip with another speed.
import { closeSync, existsSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { receiveMessageOnPort, workerData } from 'node:worker_threads';
import { boardOf } from '../../parts/boards/index.mjs';
import { Bluetooth, PIN } from './bluetooth.mjs';
import { Card } from './card.mjs';
import { Dht, MS, OneWire, Sonar, US } from './sensors.mjs';
import { Radio } from './radio.mjs';
import { Usb } from './usb.mjs';

const { job, port, bell } = workerData;       // bell counts the messages for this thread, so it can sleep until one comes
const board = boardOf({ props: { model: job.model } });
const PINS = Object.values(board.gpio).filter(n => n !== null && (board.usb || !board.chip.uart[0].includes(n)));   // the pins that the circuit can reach. Where the Serial Monitor is a serial port, its two pins belong to it
const SLICE = 1.9 * MS, PICTURE = 25 * MS;    // SLICE does not fit to the tick of FreeRTOS, so two in a row do not end in the same work of it. PICTURE: the page cannot draw more often. A pin that switches faster is counted, and reported once in this time
const MANY = 40;                              // more changes than this in that time are not sent one by one
const NOBODY = 2, OUTPUT = 3, INPUT = 1, PULLUP = 4, PULLDOWN = 8, OPEN = 140;   // OPEN: millivolts that an open analog pin reads, about
const VOLTS = 100, TOUCH = 200;               // in the inbox: a voltage for pin n is 100 + n, a touch 200 + n
const FLASH = board.flash << 20;
const usual = [300, 1200, 2400, 4800, 9600, 19200, 31250, 38400, 57600, 74880, 115200, 230400, 250000, 460800, 500000, 921600, 1000000, 2000000];
const nearest = baud => usual.find(b => Math.abs(baud / b - 1) < 0.03) || baud;
const hex = data => Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('hex'), unhex = s => Buffer.from(s || '', 'hex');

const newCount = t => ({ from: t, changes: 0, turns: 0, high: 0, time: 0, short: Infinity, long: 0 });
const pins = Array.from({ length: 64 }, (_, n) => PINS.includes(n) ? { n, out: false, level: 0, low: false, mode: 0, wanted: NOBODY, told: NOBODY, mv: -1, toldMv: null, touch: false, toldTouch: false,
  exact: false, sensor: null, quiet: 0, played: 0, up: 0, down: 0, last: 0, said: 0, fast: '', pwm: false, count: newCount(0) } : null);
const all = pins.filter(Boolean);
const uarts = new Map(), answers = new Map(), cards = new Map(), models = new Map(), sonars = new Map(), later = [];
let now = 0, going = false, moved = true, fresh = false, silent = false, order = 0, answered = 0, questions = 0, spiAnswers = null, baud = 0, counted = 0, enabled = [0, 0], pulls = [0, 0, 0, 0], said = [], text = [], run = null, bus = null, log = [], waited = 0, asleep = false, dipped = false, exact = 0, kept = 0;

// ---------- messages ----------
const hinted = new Set();
/** Something to know for the person at the page. Every text comes once. */
function hint(words) { if (hinted.has(words)) return; hinted.add(words); say(`H ${words}`); }
/** One line for the server. Everything goes out together, after the slice or before a question. */
function say(line) { if (run) { said.push(`${run.head} ${run.data.join('')}`); run = null; } said.push(line); }
function flush() {
  if (run) say('') , said.pop();
  if (said.length) { port.postMessage(`${said.join('\n')}\n`); said = []; }
  if (text.length) { port.postMessage({ text: Buffer.concat(text) }); text = []; }
}
/** The crash text of a RISC-V core has only the first kilobyte of the stack, and over USB the restart can cut that, too. The line of the sketch is often further up. So the other thread gets more of the stack, before the line with the stack pointer. */
let seen = '';
function crashed() {
  seen += Buffer.concat(text).toString('latin1');
  const sp = /MEPC .* SP +: 0x(\w{8}) /.exec(seen)?.[1];
  seen = sp ? '' : seen.slice(-100);   // the line can come in two pieces
  if (sp) { const at = parseInt(sp, 16); port.postMessage({ stack: { at, words: Uint32Array.from({ length: 4096 }, (_, i) => x.chip_peek(at + 4 * i)) } }); }
}
/** Hears everything that has come. Returns false when there was nothing. */
function take() {
  let any = false;
  for (let m; (m = receiveMessageOnPort(port)); any = true) {
    if (m.message.lines === undefined) later.push(m.message);
    else for (const l of m.message.lines.split('\n')) heard(l);
  }
  return any;
}
/** The time of the chip stands still until this is true. */
function until(ready, limit = 5000) {
  const from = performance.now();
  let good = false;
  for (;;) {
    const n = Atomics.load(bell, 0);
    take();
    if ((good = ready()) || performance.now() - from > limit) break;
    Atomics.wait(bell, 0, n, limit);
  }
  waited += performance.now() - from;
  return good;
}
function ask(question) { const id = ++questions; say(`Q ${id} ${question}`); flush(); until(() => answers.has(id)); const a = answers.get(id) || []; answers.delete(id); return a; }
/** Now the circuit knows every change, and its answers are here. */
function settle() { fresh = false; say(`k ${++order}`); flush(); until(() => answered >= order); }

/** A line of the server. They are explained in runtime/src/sim.h. */
function heard(line) {
  const [kind, a, b, c, d, e] = line.split(' '), p = pins[a];
  if (kind === 'D' && p) { p.wanted = +b; moved = true; }
  else if (kind === 'A' && p) { p.mv = +b; moved = true; }
  else if (kind === 'C' && p) { p.touch = +b >= 0 && +b < 30; moved = true; }
  else if (kind === 'K') answered = +a;
  else if (kind === 'h') { if (usb) usb.lights = +a; }
  else if (kind === 'J') answers.set(+a, line.split(' ').slice(2));
  else if (kind === 'E' && p) { p.exact = b === '1'; if (p.exact && p.out && p.level !== p.said) tell(p); }
  else if (kind === 'Y') spiAnswers = a === '1' ? line.split(' ').slice(2).map(Number).filter(n => pins[n]) : null;
  else if (kind === 'T' && p) { if (p.sensor instanceof Dht) p.sensor.set(+b, +c, d === '11'); else p.sensor = new Dht(p, wave, +b, +c, d === '11'); }
  else if (kind === 'U' && p) { if (p.sensor instanceof Dht) p.sensor = null; }
  else if (kind === 'O' && p) { const list = line.split(' ').slice(2).filter(w => w.includes(':')); if (!list.length) p.sensor = null; else { if (!(p.sensor instanceof OneWire)) p.sensor = new OneWire(p, wave); p.sensor.set(list.map(w => w.split(':'))); } }
  else if (kind === 'Q' && p) { if (+b < 0) sonars.delete(p); else if (sonars.has(p)) Object.assign(sonars.get(p), { echo: pins[b], cm: +c }); else sonars.set(p, new Sonar(wave, pins[b], +c, t => say(t))); }
  else if (kind === 'I' || kind === 'i') pulses(line.slice(2).split(';').map(row => row.split(' ').map(Number)).filter(([n]) => pins[n]), kind === 'i' ? 1 : 0);
  else if (kind === 's') insert(line.split(' ').slice(1).filter(Boolean).map(w => w.split(',')));
  else if (kind === 'V') later.push({ uart: +a, data: unhex(b) });
  else if (kind === 'N') later.push({ router: { on: +a, internet: +b, rssi: +c, ssid: unhex(d.slice(1)), psk: unhex(e.slice(1)) } });
  else if (kind === 'c') later.push({ visit: { port: +a, id: b } });
  else if (kind === 'n') radio.board(line);
  else if (kind === 'j') later.push({ join: true });
  else if (kind === 'g') later.push({ ask: unhex(a) });
  else if (kind === 'v') later.push({ dip: true });
  else if (kind === 'b') bluetooth?.line(line.slice(2));
  else if (kind === 't') later.push({ can: line.slice(2).split(' ') });
  else if (kind === 'M') later.push({ microphone: line.split(' ').slice(1).map(Number) });
  else if (kind === 'G') going = true;
}
/** The memory cards that are connected now. A card that is taken out keeps its files, and starts from the beginning when it comes back. */
function insert(list) {
  cards.clear();
  for (const [cs, sck, mosi, miso, id, gb] of list) { if (!models.has(id)) models.set(id, new Card(`${job.files}/sd-${id}`, +gb, hint)); cards.set(+cs, { sck: +sck, mosi: +mosi, miso: +miso, model: models.get(id) }); }
  for (const [id, model] of models) if (!list.some(([, , , , other]) => other === id)) { model.on = false; if (model.save(now)) models.delete(id); }
}
/** Pulses that a part makes, for example an infrared receiver: for every pin a delay, then the times LOW, HIGH, LOW ... in microseconds. first = 1: HIGH, LOW, HIGH ...
 *  All pins of a line start together. They wait until the pulses before are over, with a pause of 12 ms. */
function pulses(rows, first) {
  const start = Math.max(now + 300 * US, ...rows.map(([n, delay]) => pins[n].played ? pins[n].played + 12 * MS - delay * US : 0));
  for (const [n, delay, ...times] of rows) {
    let t = start + delay * US, level = first;
    for (const us of times) { wave(pins[n], t, level); level ^= 1; t += us * US; }
    wave(pins[n], pins[n].played = t, 1 - first);
  }
}

// ---------- the inbox of the chip ----------
let entries = 0, f64, u32, u8, inbox, reply;
function put(t, what, value) { if (entries >= 4096) return; f64[inbox / 8 + 2 * entries] = t; u32[inbox / 4 + 4 * entries + 2] = what; u32[inbox / 4 + 4 * entries + 3] = value; entries++; }
const taken = () => { const n = entries; entries = 0; return n; };
/** A part changes a line at an exact time. Until then the circuit does not touch this pin. */
function wave(p, t, level) { put(t, p.n, level); p.told = level; p.quiet = Math.max(p.quiet, t); }
/** Everything that is different from what the chip knows. */
function news() {
  if (moved) {
    moved = false;
    for (const p of all) {
      const wanted = p.out ? NOBODY : p.wanted;   // while the chip drives a pin itself, nobody else does
      if (wanted !== p.told) { if (now <= p.quiet) moved = true; else put(now, p.n, p.told = wanted); }   // nobody disturbs the answer of a sensor
      const mv = p.mv < 0 ? OPEN : p.mv;
      if (mv !== p.toldMv) put(now, VOLTS + p.n, p.toldMv = mv);
      if (p.touch !== p.toldTouch) put(now, TOUCH + p.n, +(p.toldTouch = p.touch));
    }
  }
  return taken();
}

// ---------- the outputs of the chip ----------
const bit = ([low, high], n) => (n < 32 ? low >>> n : high >>> (n - 32)) & 1;
/** Seen from outside: does the pin drive, and does it have a pull resistor? */
function modes(t) {
  for (const p of all) {
    const out = !!bit(enabled, p.n), mode = (out ? OUTPUT : INPUT) | (bit(pulls, p.n) ? PULLUP : 0) | (bit([pulls[2], pulls[3]], p.n) ? PULLDOWN : 0);
    if (out !== p.out) {
      p.out = out; moved = true;
      if (out && p.told !== NOBODY && t > p.quiet) put(t, p.n, p.told = NOBODY);   // at once: until the next news, interrupts and counters would not see what the sketch writes
      lines(p, t);
      if (out && p.level !== p.said) silent = true;
    }
    if (mode !== p.mode) { p.mode = mode; if (!(p.sensor instanceof OneWire)) { say(`M ${p.n} ${mode} ${Math.round(t / US)}`); fresh = true; } }
  }
}
/** Sensors on one line see only if the chip pulls it LOW. */
function lines(p, t) { const low = p.out && !p.level; if (low === p.low) return; p.low = low; if (p.sensor) { p.sensor.line(t, low); exact = t + 30 * MS; } }
/** The server hears the level of an output. */
function tell(p) { say(`W ${p.n} ${p.said = p.level}`); fresh = true; }
/** An output can start with a level that it had already as an input. Then nothing changes, and the server does not know it yet. */
function first() { silent = false; for (const p of all) if (p.out && p.level !== p.said && !p.exact && !p.fast && !p.pwm && !(p.sensor instanceof OneWire)) tell(p); }
/** Slow changes go to the server at once, fast ones are counted. One turn is the time from one rise to the next one. */
function changed(p, t) {
  const c = p.count;
  p.last = t;
  if (p.level) {
    if (p.down > p.up && p.up) { const time = t - p.up; c.turns++; c.time += time; c.high += p.down - p.up; c.short = Math.min(c.short, time); c.long = Math.max(c.long, time); }
    p.up = t;
  } else p.down = t;
  if (++c.changes < MANY && !p.fast && !p.pwm) tell(p);
}
/** Once per picture. A steady rhythm is PWM (P), other fast changes have a share of HIGH (F). */
function report(p, t) {
  const c = p.count, hertz = c.turns * 1000 * MS / c.time, share = (c.high / c.time).toFixed(4);
  if (c.turns > 2 && hertz > 30) {
    const steady = c.long - c.short <= Math.max(2 * US, c.short * 0.02), next = steady ? `P ${p.n} ${share} ${Math.round(hertz)}` : `F ${p.n} ${share} ${hertz.toFixed(1)}`;
    if (p.fast && p.fast[0] !== next[0]) { if (p.fast[0] === 'P') tell(p); else say(`F ${p.n}`); }
    if (next !== p.fast) say(p.fast = next);
  } else if (p.fast) {
    if (t - p.last < 2 * PICTURE) return;   // slow PWM: wait for more turns
    if (p.fast[0] === 'F') say(`F ${p.n}`);
    tell(p);
    p.fast = ''; p.up = 0;
  } else if (c.changes >= MANY) tell(p);
  else if (c.turns && t - c.from < 4 * PICTURE) return;
  p.count = newCount(t);
}
/** PWM made by the hardware of the chip: only the frequency and the share of HIGH, not every pulse. */
function pwm(p, share, hz) {
  if (!p) return;
  p.pwm = hz > 0; p.count = newCount(p.last); p.fast = '';
  if (p.pwm) say(`P ${p.n} ${(share / 65535).toFixed(4)} ${Math.round(hz)}`); else tell(p);
  fresh = true;
}
const pinOr = n => n === 255 ? -1 : n;
/** [clocks, data]: the pins of an SPI bus when one of these signals has more than one. It comes right before the transfer. */
let shared = null;
let empty = 0;   // transfers without a byte, one after the other
/** Bytes on an SPI bus. Returns what comes back. */
function spi(route, count, low, data) {
  empty = count || data.length ? 0 : empty + 1;
  if (empty === 2) hint('The SPI bus is stopped, so nothing was sent. This happens when one of two SPIClass objects on the same bus calls end(), or when begin() or pinMode() wants a pin that the bus still has. Use one SPIClass for all parts with the same pins, and do not call pinMode() for them.');
  const miso = pinOr(route >>> 8 & 255), [clocks, sent] = shared || [route, route >>> 16].map(n => [pinOr(n & 255)]), sck = clocks.join('+') || '-1', mosi = sent.join('+') || '-1';
  shared = null;
  for (const [cs, card] of cards) if (bit(low, cs) && clocks.includes(card.sck) && sent.includes(card.mosi)) {
    const back = card.model.transfer(data, count);
    if (card.miso === miso) return back;
    if (count && !card.unheard) { card.unheard = true; ask(`sd ${sck} ${miso} ${mosi} ${cs}`); }   // the chip does not listen to this card: the simulator says why
  }
  if (data.length === 6 && data[0] === 0x40 && data[5] === 0x95) {   // the first command for a memory card, but there is none: the simulator says why
    const cs = all.filter(p => bit(low, p.n) && ![...clocks, miso, ...sent].includes(p.n)).sort((a, b) => b.down - a.down)[0];
    if (cs) ask(`sd ${sck} ${miso} ${mosi} ${cs.n}`);
  }
  if (!count || !spiAnswers || spiAnswers.length && !spiAnswers.some(n => pins[n].out ? bit(low, n) : pins[n].wanted === 0)) {   // no chip is there that answers now
    const head = `S ${sck} ${miso} ${mosi} 0`;
    fresh = true;
    if (run?.head !== head || run.data.length > 200) { if (run) { said.push(`${run.head} ${run.data.join('')}`); } run = { head, data: [] }; }   // many short messages become one
    run.data.push(hex(data));
    return null;
  }
  return unhex(ask(`spi ${sck} ${miso} ${mosi} 1000000 ${hex(data).padEnd(2 * count, 'f')}`)[0]).subarray(0, count);
}
/** One message on an I2C bus. Returns the status, and the bytes in the reply. */
function i2c(t, route, address, count, data) {
  const sda = pinOr(route & 255), scl = pinOr(route >>> 8 & 255), key = `${route} ${address}`;
  if (data) { if (data.length === 2) bus = null;   // it may be a new address for the chip
    say(`Q ${++questions} i2c ${sda} ${scl} 100000 ${address} ${hex(data)} 0 ${Math.round(t / US)}`); forget.add(questions); fresh = true; return 0; }   // nobody waits for this answer
  if (!count && bus?.key === key && t < bus.until) return 0;
  const [status, bytes] = ask(`i2c ${sda} ${scl} 100000 ${address} - ${count} ${Math.round(t / US)}`);
  if (!count && status === '0') bus = { key, until: t + 20 * MS };
  const back = unhex(bytes);
  u8.set(back, reply);
  return +(status || 2) | back.length << 8;
}
const RESET = 2, BOOT = 1;   // the chip starts: the addresses of the old program still count, or its start program works. 0: the firmware runs
let starting = BOOT;
const forget = { add: id => later.push({ forget: id }) };
/** Serial ports. On a board without a USB port of its own the first one is the Serial Monitor. */
function uart(t, number, speed, rx, tx, data) {
  if (number || board.usb) {
    const u = { rx: pinOr(rx), tx: pinOr(tx), baud: nearest(speed) }, old = uarts.get(number);
    if (old?.baud !== u.baud || old?.rx !== u.rx || old?.tx !== u.tx) { uarts.set(number, u); say(`U ${number} ${u.rx} ${u.tx} ${u.baud}`); }
    if (data.length) say(`u ${number} ${hex(data)} ${Math.round(t / US)}${starting ? ' start' : ''}`);   // the chip tells this at the end of a slice, so the time can be too late by the length of one, and pins that changed after the bytes can come before them
    return;
  }
  // The built-in program of the chip always starts with 115200. While the start changes the clocks, the number has no meaning.
  if (!data.length) return;
  const known = !starting && usual.find(b => Math.abs(speed / b - 1) < 0.03) || baud || 115200;
  if (known !== baud) say(`B ${baud = known}`);
  text.push(Buffer.from(data));
}
/** Text out of the USB socket. It has no speed. */
function socket(data) { if (baud !== 'usb') say(`B ${baud = 'usb'}`); text.push(Buffer.from(data)); }
const nap = new Int32Array(new SharedArrayBuffer(4)), float = new Float32Array(1), bits = new Uint32Array(float.buffer);
const event = {
  1: (t, pin, share, hz) => { bits[0] = hz; pwm(pins[pin], share, float[0]); },
  2: (t, pin, mv) => { say(mv === 0xffffffff ? `V ${pin}` : `V ${pin} ${mv}`); fresh = true; },
  3: (t, pin, count, c, d, data) => say(`Z ${pin} ${hex(data)}`),
  4: (t, number, speed, rx, tx, data) => uart(t, number, speed, rx, tx, data),
  5: (t, route, count, low, high, data) => { const back = spi(route, count, [low, high], data); if (back) u8.set(back, reply); return back ? back.length : 0; },
  6: (t, route, address, count, some, data) => i2c(t, route, address, count, some ? data : null),
  7: (t, state) => radio.station(state),
  8: (t, cause, low, high) => { starting = RESET; kept = 0; pulls = [0, 0, 0, 0]; if (dipped) lost(); off([low, high]); uarts.clear(); if (asleep) say('z 0'); asleep = false; },
  9: (t, ticks, low, high) => { off([low, high]); asleep = true; kept = 0; say(`z 1 ${ticks === 0xffffffff ? '-' : (ticks / 150000).toFixed(3)}`); },   // deep sleep. The pull resistors go on working
  10: (t, a, b, c, d, frame) => radio.air(t, frame),
  11: (t, id, a, b, c, data) => { if (id === KEPT) { if (a && b) kept ||= t; } else if (id === SECRET) bluetooth.secret(a, b); else radio.called(t, id, a, data); },
  12: (t, a, b, c, d, packet) => bluetooth?.packet(Buffer.from(packet)),
  13: (t, a, b, c, d, data) => { kept = 0; socket(data); },
  14: (t, a, b, c, d) => { shared = [[a, b], [c, d]].map(mask => all.map(p => p.n).filter(n => bit(mask, n))); },
  15: (t, route, pads, rate, steps, data) => sound(route, pads, rate, steps, data),
  16: (t, a, b, c, d, data) => can(a & 255, a >>> 8, b, c, d, data)
};
/** The CAN controllers. The bus is in the server, and the lines are those of a sketch in the usual way: see server/can.mjs. */
const cans = new Set();
function can(id, what, b, c, d, data) {
  if (what === 0) { if (b) { cans.add(id); say(`t ${id} + ${pinOr(d & 255)} ${pinOr(d >>> 8 & 255)} ${b} ${String.fromCharCode(c & 255)} ${c >>> 8 & 255} ${c >>> 16 & 255}`); } else if (cans.delete(id)) say(`t ${id} -`); fresh = true; }
  else say(`t ${id} ${what === 1 ? `> ${b & 255} ${c >>> 0} ${b >>> 8 & 255} ${hex(data)}`.trim() : what === 2 ? 'X' : 'r'}`);
}
/** News from the bus. */
function heardCan([id, what, tec, rec, a, b, c, d]) {
  const n = 'DFNGOR'.indexOf(what), data = unhex(d || '');
  if (n < 0) return;
  const flags = n === 1 ? ['ack', 'bit', 'form', 'lost'].indexOf(a) : +a || 0;
  give(data, (at, length) => x.chip_can(+id, n, +tec || 0, +rec || 0, flags, +b || 0, +c || 0, at, length));
}
/** Sound at an I2S port: where it is, and what goes out. The lines are those of a sketch in the usual way, see runtime/src/sim.h. */
const sounds = new Map();
function sound(route, pads, rate, steps, data) {
  const id = route & 255, odd = route >>> 28, way = ['out', 'in', 'pdm-out', 'pdm-in'][route >>> 8 & 255], shape = ['i2s', 'left', 'cut', 'pulse'][route >>> 16 & 255];
  const next = pads >>> 24 < 255 && !odd ? ` ${way} ${[0, 8, 16].map(at => pinOr(pads >>> at & 255)).join(' ')} ${rate} ${pads >>> 24} ${route >>> 24 & 3} ${shape}` : '';   // rate 0: it is on, but has no clock
  if (next !== (sounds.get(id) ?? '')) { say(`i ${id}${next}`); sounds.set(id, next); fresh = true; }
  if (odd) hint(odd === 1 ? 'The sketch sets I2S so that another device makes the clock (slave). No part of the simulator does that, so there is no sound. Use the role master.' : 'The sketch reads or writes the single bits of PDM. The simulator only has the numbers that the chip makes out of them, so there is no sound.');
  if (!steps) return;
  say(`a ${id} ${steps}${data.length ? ` ${hex(data)}` : ''}`);
  if (data.length && pads << 8 >>> 24 === 255) hint('The sketch sends sound, but I2S has no pin for the data.');
  else if (data.length && route >>> 26 & 1) hint('On the first ESP32, 16 bit numbers for one side go out in the wrong order: 2, 1, 4, 3 and so on. The sound gets a noise from it, also on a real board. Use I2S_SLOT_MODE_STEREO (in driver/i2s.h: I2S_CHANNEL_FMT_RIGHT_LEFT), and write every number twice.');
}
/** The voltage was too low, and the chip starts again because of that. The parts have no memory of the time before, so the server says everything again. */
function lost() { dipped = false; say('v 1'); insert([]); sonars.clear(); for (const p of all) { p.sensor = null; p.mode = 0; p.said = 0; } }
/** The outputs and the radio are off. */
/** held: outputs that the sketch keeps through a sleep or a restart, with gpio_hold_en(). */
function off(held = [0, 0]) { for (const p of all) { p.pwm = false; p.fast = ''; p.count = newCount(now); p.up = 0; } enabled = held; modes(now); say('L 254'); for (const [id, route] of sounds) if (route) say(`i ${id}`); sounds.clear(); for (const id of cans) say(`t ${id} -`); cans.clear(); radio.reset(); bluetooth?.stop(); }
const refresh = () => { const b = x.memory.buffer; if (u8?.buffer === b) return; u8 = new Uint8Array(b); u32 = new Uint32Array(b); f64 = new Float64Array(b); };
const host = {
  host_log: (ptr, len) => { refresh(); log.push(Buffer.from(u8.subarray(ptr, ptr + len)).toString()); if (log.length > 50) log.shift(); if (job.log) writeSync(2, `${log.at(-1)}\n`); },
  host_pin: (t, n, level) => {
    refresh(); now = t;
    const p = pins[n];
    if (!p || p.level === level) return 0;
    p.level = level;
    lines(p, t); if (sonars.has(p)) { sonars.get(p).trigger(t, level); exact = t + 30 * MS; }
    if (!level) { p.down = t; cards.get(n)?.model.select(); }
    bus = null;   // a pin can put a chip on the I2C bus to sleep
    if (p.exact) { say(`w ${n} ${p.said = level} ${Math.round(t / US)}`); fresh = true; } else if (p.out && !(p.sensor instanceof OneWire)) changed(p, t);   // a pin that the chip lets go has a new level, too, but that is no pulse
    return taken();
  },
  host_modes: (t, outLow, outHigh, ...pull) => { refresh(); now = t; enabled = [outLow, outHigh]; pulls = pull; modes(t); return taken(); },
  host_sync: t => { refresh(); now = t; if (silent) first(); if (fresh) settle(); return news(); },
  host_event: (kind, t, a, b, c, d, ptr, len) => { refresh(); now = t; const back = event[kind]?.(t, a >>> 0, b >>> 0, c >>> 0, d >>> 0, u8.slice(ptr, ptr + len)); return kind === 5 || kind === 6 || kind === 10 ? back || 0 : taken(); },
  host_jit_compile: () => -1, host_jit_release: () => {}
};

// ---------- the chip ----------
const x = (await WebAssembly.instantiate(readFileSync(job.chip), { env: host })).instance.exports;
/** Bytes for a function of the chip. */
function give(data, f) { const n = data.length, at = n ? x.chip_alloc(n) : 0; refresh(); if (n) u8.set(data, at); const r = f(at, n); if (n) x.chip_free(at, n); refresh(); return r; }
const load = (kind, file) => { if (give(readFileSync(file), (at, n) => x.chip_load(kind, at, n))) throw new Error(`${file}: ${log.at(-1)}`); };
x.chip_new(FLASH >> 20, 0x025a, 0x5e000000 + job.number);
if (board.psramOn) x.chip_psram(board.psram);
refresh();
inbox = x.chip_inbox(); reply = x.chip_reply();
load(0, job.rom);
const old = existsSync(job.flash) ? readFileSync(job.flash) : null, known = old?.length === FLASH;
if (known) load(5, job.flash);
if (job.firmware && !job.port && (!known || job.upload)) {   // as an upload does it: a new program, and the start from the first place. Everything else stays
  give(Buffer.alloc(0x2000, 0xff), (at, n) => x.chip_write_flash(0xe000, at, n));
  load(1, `${job.firmware}.bootloader.bin`); load(2, `${job.firmware}.partitions.bin`); load(3, `${job.firmware}.bin`);
}
for (const { offset, file } of job.images) give(readFileSync(file), (at, n) => x.chip_write_flash(offset, at, n));
refresh();
const flashAt = x.chip_flash(), memory = u8.subarray(flashAt, flashAt + FLASH);
/** The new file takes the place of the old one in one moment. So nobody finds half of it, also when somebody presses Stop just now. On Windows a virus scanner can hold the old one for a moment. */
function replace(path, data) {
  const fresh = `${path}.new`;
  try { writeFileSync(fresh, data); for (let n = 0; ; n++) try { return renameSync(fresh, path); } catch (e) { if (n > 30 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; Atomics.wait(nap, 0, 0, 100); } }
  catch (e) { rmSync(fresh, { force: true }); throw e; }
}
if (!known || !old.equals(memory)) replace(job.flash, memory);
for (const { note } of job.images) replace(note.file, note.text);   // now it is true: see flashfs.mjs
say('f'); flush();
const file = openSync(job.flash, 'r+');
/** What the sketch writes into the flash memory is in the file at once. So nothing is lost when somebody presses Stop. */
function save() {
  const from = x.chip_flash_news(), to = x.chip_flash_end();
  if (!to) return;
  refresh();
  writeSync(file, u8, flashAt + from, to - from, from);
  port.postMessage({ flash: [from, to] });
}
x.chip_flash_news();
const radio = new Radio({ x, give, say, hint, flush, until, later, post: m => port.postMessage(m), peek: at => x.chip_peek(at) >>> 0, buffer: () => { refresh(); return u8; }, flash: () => u8.subarray(flashAt, flashAt + FLASH) });

const usb = job.cable ? new Usb({ x, give, say, text: socket, ms: MS, read: n => { refresh(); const at = x.chip_text(); return Buffer.from(u8.slice(at, at + n)); } }) : null;
const SECRET = 100, KEPT = 101, bluetooth = job.bluetooth ? new Bluetooth({ x, give, say, hint, own: `02:5a:5e:00:00:${(job.number + 2).toString(16).padStart(2, '0')}`, log: words => { if (job.log) writeSync(2, `${words}\n`); } }) : null;

// ---------- whose program runs? ----------
// After an update over Wi-Fi, or an upload through the port, it can be another firmware than the one that the simulator has built. Its functions are
// at other places, and to stop at the old places would destroy it. Every firmware has the checksum of its .elf file inside, so it is easy to know.
const own = job.firmware ? readFileSync(`${job.firmware}.bin`).subarray(0xb0, 0xd0) : null;
let ours = true;
function look() {
  if (starting === RESET) { x.chip_forget(); starting = BOOT; }
  const at = x.chip_app();
  if (at < 0) return;
  starting = 0;
  const same = !!own?.equals(u8.subarray(flashAt + at + 0x90, flashAt + at + 0xb0));
  if (same !== ours) port.postMessage({ ours: ours = same });
  radio.firmware(ours ? job.symbols : {});
  if (!ours) return hint('The board runs another firmware now: the one that it got over Wi-Fi or through its port. The simulator knows the functions of the firmware that Start has built, and not of this one. So Bluetooth does not work in it, and a crash has no line numbers. Press Start to bring the sketch of this window back.');
  if (job.keepsText) x.chip_watch(job.keepsText, KEPT);
  if (!bluetooth) return;
  if (give(Buffer.from(job.bluetooth), (at_, n) => x.chip_bluetooth(at_, n))) hint(`Bluetooth does not work here: ${log.at(-1)}`);
  if (job.symbols[PIN]) x.chip_watch(job.symbols[PIN], SECRET);
}

// ---------- the time ----------
until(() => going);
for (const m of later.filter(m => m.router).slice(-1)) radio.start(m.router);
if (job.port) x.chip_strap(0x03);   // GPIO 0 is LOW during this start, so the built-in program of the chip waits for an upload. It reads this again later, so only the next restart changes it
x.chip_boot();
// A computer that is too slow gets a chip that needs more cycles for one instruction, so its clock stays right. need: what this computer
// needs. cpi: what the chip has now. It gets less while a sensor with exact times is asked or while the interrupts are off: a slow chip would
// read wrong values then, or its watchdog would bite. For this moment, the clock may be late. It also gets late on a computer that needs more than
// SLOWEST. The calculation for a Wi-Fi with a password has 24 million instructions. With 64 cycles for each, the watchdog restarted the board.
// The time in which the chip waits for the answer of a part counts, too: a sketch that asks an SPI chip again and again would make the clock very late. The SPI library
// switches the interrupts off for each byte, and that is no reason to go faster (asked): the chip stands still at every question anyway.
// While the chip waits for an upload, only the clock may be late: a slow chip would lose bytes of the new program. When it joins a Wi-Fi, too: radio.mjs, "hurry".
const masked = Array(board.chip.cores).fill(0), SLOWEST = 32;
let began = performance.now(), need = 1, cpi = 1, work = 0, time = 0, code = 0;
while (!code) {
  take();
  for (const m of later.splice(0)) {
    if (m.uart !== undefined) give(m.data, (at, n) => m.uart === 'usb' ? usb?.type(m.data) || x.chip_usb(at, n) : x.chip_uart(m.uart, at, n));
    else if (m.router) radio.router(m.router);
    else if (m.can) heardCan(m.can);
    else if (m.microphone) { const [pin, side, clk = 255, ws = -1, pdm = 0, db = 0, hz = 0, offset = 0, claps = 0] = m.microphone; x.chip_microphone(pin, side, clk, ws < 0 ? 255 : ws, pdm, db, hz, offset, claps); }
    else if (m.dip) { if (x.chip_brownout()) dipped = true; else say('v 0'); }
    else if (m.forget) { if (!answers.delete(m.forget)) later.push(m); }
    else radio.message(m);
  }
  const some = news();
  if (some) x.chip_news(some);
  const use = job.port ? 1 : now < radio.hurry ? Math.min(need, 2) : now < exact || Math.max(...masked) >= 4 ? Math.min(need, 4) : need, slice = usb?.hid || sonars.size || all.some(p => p.sensor) ? SLICE / 4 : SLICE;
  if (use !== cpi) x.chip_speed(cpi = use, 64);
  const from = performance.now(), asked = questions;
  waited = 0;
  code = x.chip_run(slice, Date.now());
  if (job.slower > 1) for (const end = performance.now() + (performance.now() - from - waited) * (job.slower - 1); performance.now() < end;);   // only for tests: like a slower computer. No sleep, because then the processor saves power and is much slower than it should be
  const to = performance.now();
  refresh();
  now = x.chip_time();
  if (now - counted > PICTURE) { counted = now; for (const p of all) if (!p.pwm && (p.count.changes || p.fast)) report(p, now); }
  if (silent) first();
  radio.after(now); bluetooth?.after(now); usb?.after(now);
  // The official package looks for the USB cable in every tick. When interrupts come back, it does all missed ticks at once, and none of them sees a sign of the computer. The first text of a sketch also waits, but not for long.
  if (kept && usb?.there) { kept = 0; hint('USB.begin() has taken the USB socket away from Serial, as on the real board. So the Serial Monitor hears nothing any more. Click the board, open "Tools", and choose the USB Mode "USB-OTG (TinyUSB)". Then both work.'); }
  if (kept && now - kept > 100 * MS) { kept = 0; hint('The USB port did not send a text of the sketch, so it waits for the next one. After interrupts were off for a few milliseconds, the official ESP32 package thinks for a moment that the USB cable is gone. The DHT library switches them off while it reads its sensor. Write delay(2); before Serial.print(). A real board runs the same program, so it should do the same.'); }
  if (entries) x.chip_news(taken());
  if (starting) look();
  for (const m of models.values()) m.tick(now);
  if (text.length && board.chip.arch === 'riscv') crashed();
  save(); flush();
  for (const core of masked.keys()) { const level = asked === questions ? x.chip_level(core) : 0; masked[core] = level > 2 && level < 15 ? masked[core] + 2 : level && level < 15 ? masked[core] + 1 : 0; }
  if (cpi === need) { work += to - from; time += slice / MS; }
  if (time >= 40) {
    const next = Math.min(Math.max(Math.ceil(need * work / time / 0.8 - 0.1), Math.floor(need / 2), 1), need * 2 + 1, SLOWEST);
    if (next < need || work / time > 0.92) need = next;
    if (job.log) writeSync(2, `t ${(now / MS).toFixed(0)} ms, load ${(work / time).toFixed(2)}, cycles per instruction ${need}, at ${masked.map((_, core) => (x.chip_pc(core) >>> 0).toString(16)).join(' and ')}\n`);
    work = time = 0;
  }
  let ahead = now / MS - (performance.now() - began);
  if (ahead < -250) { began -= ahead + 250; continue; }
  for (; ahead > 1; ahead = now / MS - (performance.now() - began)) { const n = Atomics.load(bell, 0); take(); Atomics.wait(bell, 0, n, ahead); }
}
say(`H The emulated chip stopped: ${log.slice(-3).join(' ').slice(0, 400) || code}`);
flush();
closeSync(file);
port.postMessage({ end: 1 });
