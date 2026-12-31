// Real hardware mode for the boards with an RP2040 (Raspberry Pi Pico) or an RP2350 (Pico 2): the emulated chip, and everything of the circuit that
// needs exact times. It does the same work as core.mjs does for the ESP32 chips, it speaks the same lines (runtime/src/sim.h), and it is a thread of
// its own, too. The chip is chip-pico.wasm: pico/build.mjs makes it. It calls the functions in "host" when something happens (pico/host.h), and they
// answer with entries in its inbox. "t" is the time of the chip in units of 1/240 microsecond since the power came on.
//
// The job:  chip      chip-pico.wasm
//           kind      'rp2040' or 'rp2350'
//           rom       for the RP2350: rom-rp2350.bin. The RP2040 needs none
//           pins      the GPIOs that the circuit can reach. Without it: all of them
//           firmware  the way to the .bin and .elf of the sketch, without the ending. upload: put it into the flash memory now
//           flash     the file with the flash memory of this board. megabytes: its size, 2 or 4
//           files     a folder for the memory cards. symbols: { name: { at } } for the names in WATCHED. addr2line: a program, or ''
//           wireless  it is a Pico W or a Pico 2 W: its light is the pin 64, and it has Wi-Fi (pico/wifi.mjs). number: of the board, for its address. inside: what the board itself connects, { pin: level or millivolts }
//           slower, log: only for tests
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, renameSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { basename } from 'node:path';
import { performance } from 'node:perf_hooks';
import { receiveMessageOnPort, workerData } from 'node:worker_threads';
import { Card } from './card.mjs';
import { WATCHED } from './pico/watched.mjs';
import { Wifi } from './pico/wifi.mjs';
import { Dht, MS, OneWire, Sonar, US } from './sensors.mjs';

const { job, port, bell } = workerData;        // bell counts the messages for this thread, so it can sleep until one comes
const RP2350 = job.kind === 'rp2350', FLASH = (job.megabytes || (RP2350 ? 4 : 2)) << 20;
const SLICE = 1.9 * MS, PICTURE = 25 * MS;     // PICTURE: the page cannot draw more often. A pin that switches faster is counted, and reported once in this time
const MANY = 40;                               // more changes than this in that time are not sent one by one
const NOBODY = 2, OUTPUT = 3, INPUT = 1, PULLUP = 4, PULLDOWN = 8, OPEN = 140;   // OPEN: millivolts that an open analog pin reads, about
const VOLTS = 100, BUTTON = 99;                // in the inbox: a voltage for pin n is 100 + n. 99 is the button BOOTSEL, which is no GPIO
const usual = [300, 1200, 2400, 4800, 9600, 19200, 31250, 38400, 57600, 74880, 115200, 230400, 250000, 460800, 500000, 921600, 1000000, 2000000];
const nearest = baud => usual.find(b => Math.abs(baud / b - 1) < 0.03) || baud;
const hex = data => Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString('hex'), unhex = s => Buffer.from(s || '', 'hex');

const newCount = t => ({ from: t, changes: 0, turns: 0, high: 0, time: 0, short: Infinity, long: 0 });
const pins = [];
for (const n of job.pins || Array.from({ length: 30 }, (_, i) => i)) pins[n] = { n, out: false, level: 0, low: false, mode: 0, wanted: NOBODY, told: NOBODY, mv: -1, toldMv: null,
  exact: false, sensor: null, quiet: 0, played: 0, up: 0, down: 0, last: 0, said: 0, fast: '', pwm: false, count: newCount(0) };
const all = pins.filter(Boolean);
for (const [n, v] of Object.entries(job.inside || (job.wireless ? { 29: 0 } : { 24: 1, 29: 1667 }))) if (pins[n]) { if (+n < 26) pins[n].wanted = v; else pins[n].mv = v; }   // on a Pico: 5 V from USB is there, and a third of it
const uarts = new Map(), answers = new Map(), cards = new Map(), models = new Map(), sonars = new Map(), forgotten = new Set(), later = [];
let now = 0, going = false, moved = true, fresh = false, silent = false, order = 0, answered = 0, questions = 0, spiAnswers = null, baud = 0, counted = 0, enabled = [0, 0], pulls = [0, 0, 0, 0], said = [], text = [], run = null, bus = null, waited = 0, exact = 0, button = 1, air = [];

// ---------- messages ----------
const hinted = new Set();
/** Something to know for the person at the page. Every text comes once. */
function hint(words) { if (hinted.has(words)) return; hinted.add(words); say(`H ${words}`); }
/** One line for the server. Everything goes out together, after the slice or before a question. */
function say(line) { if (run) { said.push(`${run.head} ${run.data.join('')}`); run = null; } said.push(line); }
function flush() {
  if (run) say(''), said.pop();
  if (said.length) { port.postMessage(`${said.join('\n')}\n`); said = []; }
  if (text.length) { port.postMessage({ text: Buffer.concat(text) }); text = []; }
  if (air.length) { port.postMessage({ air }); air = []; }
}
/** Hears everything that has come. */
function take() {
  for (let m; (m = receiveMessageOnPort(port));) {
    if (m.message.lines === undefined) later.push(m.message);
    else for (const l of m.message.lines.split('\n')) heard(l);
  }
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

/** A line of the server. They are explained in runtime/src/sim.h. Those for Bluetooth, CAN, sound and touch are not for these chips, and router.mjs has the others for Wi-Fi. */
function heard(line) {
  const [kind, a, b, c, d] = line.split(' '), p = pins[a];
  if (kind === 'D' && +a === BUTTON) { button = +b === 0 ? 0 : 1; moved = true; }
  else if (kind === 'D' && p) { p.wanted = +b; moved = true; }
  else if (kind === 'A' && p) { p.mv = +b; moved = true; }
  else if (kind === 'K') answered = +a;
  else if (kind === 'J') { if (!forgotten.delete(+a)) answers.set(+a, line.split(' ').slice(2)); }
  else if (kind === 'E' && p) { p.exact = b === '1'; x.all_changes(p.n, +p.exact); if (p.exact && p.out && p.level !== p.said) tell(p); }
  else if (kind === 'Y') spiAnswers = a === '1' ? line.split(' ').slice(2).map(Number).filter(n => pins[n]) : null;
  else if (kind === 'T' && p) { if (p.sensor instanceof Dht) p.sensor.set(+b, +c, d === '11'); else p.sensor = new Dht(p, wave, +b, +c, d === '11'); }
  else if (kind === 'U' && p) { if (p.sensor instanceof Dht) p.sensor = null; }
  else if (kind === 'O' && p) { const list = line.split(' ').slice(2).filter(w => w.includes(':')); if (!list.length) p.sensor = null; else { if (!(p.sensor instanceof OneWire)) p.sensor = new OneWire(p, wave); p.sensor.set(list.map(w => w.split(':'))); } }
  else if (kind === 'Q' && p) { if (+b < 0) sonars.delete(p); else if (sonars.has(p)) Object.assign(sonars.get(p), { echo: pins[b], cm: +c }); else sonars.set(p, new Sonar(wave, pins[b], +c, t => say(t))); }
  else if (kind === 'I' || kind === 'i') pulses(line.slice(2).split(';').map(row => row.split(' ').map(Number)).filter(([n]) => pins[n]), kind === 'i' ? 1 : 0);
  else if (kind === 's') insert(line.split(' ').slice(1).filter(Boolean).map(w => w.split(',')));
  else if (kind === 'V') later.push({ uart: +a, data: unhex(b) });
  else if (kind === 'v') later.push({ dip: true });
  else if (kind === 'N' && wifi) wifi.route({ on: a === '1', ssid: unhex(d?.slice(1)), password: unhex(line.split(' ')[5]?.slice(1)), rssi: +c });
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
let entries = 0, f64, u32, u8, inbox, reply, mail;
function put(t, what, value) { if (entries >= 4096) return; f64[inbox / 8 + 2 * entries] = t; u32[inbox / 4 + 4 * entries + 2] = what; u32[inbox / 4 + 4 * entries + 3] = value; entries++; }
const taken = () => { const n = entries; entries = 0; return n; };
/** A part changes a line at an exact time. Until then the circuit does not touch this pin. */
function wave(p, t, level) { put(t, p.n, level); p.told = level; p.quiet = Math.max(p.quiet, t); }
/** Everything that is different from what the chip knows. */
let toldButton = 1;
function news() {
  if (moved) {
    moved = false;
    if (button !== toldButton) put(now, BUTTON, toldButton = button);
    for (const p of all) {
      const wanted = p.out ? NOBODY : p.wanted;   // while the chip drives a pin itself, nobody else does
      if (wanted !== p.told) { if (now <= p.quiet) moved = true; else put(now, p.n, p.told = wanted); }   // nobody disturbs the answer of a sensor
      const mv = p.mv < 0 ? OPEN : p.mv;
      if (mv !== p.toldMv) put(now, VOLTS + p.n, p.toldMv = mv);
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
      if (out && p.told !== NOBODY && t > p.quiet) put(t, p.n, p.told = NOBODY);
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
/** Once per picture. A steady rhythm is PWM (P), for example a servo or tone(). Other fast changes have a share of HIGH (F). */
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
  if (p.pwm) say(`P ${p.n} ${(share / 65535).toFixed(4)} ${Math.round(hz)}`); else if (p.out) tell(p);
  fresh = true;
}
const pinOr = n => n === 255 ? -1 : n;
/** Bytes on an SPI bus. Returns what comes back. */
function spi(route, count, low, data) {
  const sck = pinOr(route & 255), miso = pinOr(route >>> 8 & 255), mosi = pinOr(route >>> 16 & 255);
  for (const [cs, card] of cards) if (bit(low, cs) && sck === card.sck && mosi === card.mosi) {
    const back = card.model.transfer(data, count);
    if (card.miso === miso) return back;
    if (count && !card.unheard) { card.unheard = true; ask(`sd ${sck} ${miso} ${mosi} ${cs}`); }   // the chip does not listen to this card: the simulator says why
  }
  if (data.length === 6 && data[0] === 0x40 && data[5] === 0x95) {   // the first command for a memory card, but there is none: the simulator says why
    const cs = all.filter(p => bit(low, p.n) && ![sck, miso, mosi].includes(p.n)).sort((a, b) => b.down - a.down)[0];
    if (cs) ask(`sd ${sck} ${miso} ${mosi} ${cs.n}`);
  }
  if (!count || !spiAnswers || spiAnswers.length && !spiAnswers.some(n => pins[n].out ? bit(low, n) : pins[n].wanted === 0)) {   // no chip is there that answers now
    if (!data.length) return null;
    const head = `S ${sck} ${miso} ${mosi} 0`;
    fresh = true;
    if (run?.head !== head || run.data.length > 200) { if (run) said.push(`${run.head} ${run.data.join('')}`); run = { head, data: [] }; }   // many short messages become one
    run.data.push(hex(data));
    return null;
  }
  return unhex(ask(`spi ${sck} ${miso} ${mosi} 1000000 ${hex(data).padEnd(2 * count, 'f')}`)[0]).subarray(0, count);
}
/** One message on an I2C bus. Returns the status, and the bytes in the reply. */
function i2c(t, route, address, count, data) {
  const sda = pinOr(route & 255), scl = pinOr(route >>> 8 & 255), key = `${route} ${address}`;
  if (data) { if (data.length === 2) bus = null;   // it may be a new address for the chip
    say(`Q ${++questions} i2c ${sda} ${scl} 100000 ${address} ${hex(data)} 0 ${Math.round(t / US)}`); forgotten.add(questions); fresh = true; return 0; }   // nobody waits for this answer
  if (!count && bus?.key === key && t < bus.until) return 0;
  const [status, bytes] = ask(`i2c ${sda} ${scl} 100000 ${address} - ${count} ${Math.round(t / US)}`);
  if (!count && status === '0') bus = { key, until: t + 20 * MS };
  const back = unhex(bytes);
  u8.set(back, reply);
  return +(status || 2) | back.length << 8;
}
/** The serial ports at pins: 0 is Serial1 of the sketch, 1 is Serial2. Serial is the USB socket. */
function uart(t, number, speed, rx, tx, data) {
  const u = { rx: pinOr(rx), tx: pinOr(tx), baud: nearest(speed) }, old = uarts.get(number);
  if (old?.baud !== u.baud || old?.rx !== u.rx || old?.tx !== u.tx) { uarts.set(number, u); say(`U ${number} ${u.rx} ${u.tx} ${u.baud}`); }
  if (data.length) say(`u ${number} ${hex(data)} ${Math.round(t / US)}`);
}
/** Text out of the USB socket. It has no speed. */
function socket(data) { if (baud !== 'usb') say(`B ${baud = 'usb'}`); text.push(Buffer.from(data)); }
const nap = new Int32Array(new SharedArrayBuffer(4)), float = new Float32Array(1), bits = new Uint32Array(float.buffer);
let crash = null, lamp = 0;
const event = {
  1: (t, pin, share, hz) => { bits[0] = hz; pwm(pins[pin], share, float[0]); },
  3: (t, pin, b, c, d, data) => { if (pins[pin]) say(`Z ${pin} ${hex(data)}`); },
  4: (t, number, speed, rx, tx, data) => uart(t, number, speed, rx, tx, data),
  5: (t, route, count, low, high, data) => { const back = spi(route, count, [low, high], data); if (back) u8.set(back, reply); return back ? back.length : 0; },
  6: (t, route, address, count, some, data) => i2c(t, route, address, count, some ? data : null),
  8: () => { uarts.clear(); off(); wifi?.reset(); if (air.length) flush(); if (renewed()) { swapped = true; throw new Error('a new program'); } },
  13: (t, a, b, c, d, data) => socket(data),
  18: (t, empty) => hint(empty ? 'The flash memory of the board is empty. Press Start to upload the sketch.' : 'The sketch has started the boot loader (BOOTSEL), so the board waits for a new program, as a real one does. Press Start to run the sketch again.'),
  21: (t, pin, level) => { if (!pin) shine(t, level); },
  22: (t, what, core, c, d, data, at) => wifi.call(driver[what], new Uint32Array(x.memory.buffer, at, 16)),   // a function of the driver of the wireless chip. The answer is the place where the program goes on
  20: () => hint('The sketch wrote to Serial before the USB port was open, so this text is lost. The same happens on the real board. Write while (!Serial) delay(10); after Serial.begin(), then the sketch waits for the Serial Monitor.'),
  19: (t, core, pc, address, lr, data) => { crash = { core, pc, address, lr, registers: new Uint32Array(data.buffer.slice(data.byteOffset, data.byteOffset + 64)) }; }
};
/** The light of a Pico W. */
function shine(t, level) { if (!lamp) say(`M 64 3 ${Math.round(t / US)}`); if (lamp !== level + 1) say(`W 64 ${level}`); lamp = level + 1; fresh = true; }
/** The outputs are off. */
function off() { if (lamp) { say('W 64 0'); lamp = 1; }  for (const p of all) { p.pwm = false; p.fast = ''; p.count = newCount(now); p.up = 0; } enabled = [0, 0]; pulls = [0, 0, 0, 0]; modes(now); }
const refresh = () => { const b = x.memory.buffer; if (u8?.buffer === b) return; u8 = new Uint8Array(b); u32 = new Uint32Array(b); f64 = new Float64Array(b); };
const host = {
  host_pin: (t, n, level) => {
    refresh(); now = Math.max(now, t);
    const p = pins[n];
    if (!p || p.level === level) return 0;
    p.level = level;
    lines(p, t); if (sonars.has(p)) { sonars.get(p).trigger(t, level); exact = t + 30 * MS; }
    if (!level) { p.down = t; cards.get(n)?.model.select(); }
    bus = null;   // a pin can put a chip on the I2C bus to sleep
    if (p.exact) { say(`w ${n} ${p.said = level} ${Math.round(t / US)}`); fresh = true; } else if (p.out && !(p.sensor instanceof OneWire)) changed(p, t);   // a pin that the chip lets go has a new level, too, but that is no pulse
    return taken();
  },
  host_modes: (t, outLow, outHigh, ...pull) => { refresh(); now = Math.max(now, t); enabled = [outLow, outHigh]; pulls = pull; modes(t); return taken(); },
  host_sync: t => { refresh(); now = t; if (silent) first(); if (fresh) settle(); return news(); },
  host_event: (kind, t, a, b, c, d, ptr, len) => { refresh(); now = Math.max(now, t); const back = event[kind]?.(t, a >>> 0, b >>> 0, c >>> 0, d >>> 0, u8.slice(ptr, ptr + len), ptr); return kind === 5 || kind === 6 || kind === 22 ? back || 0 : taken(); },
  host_math: (what, a, b) => [Math.sin, Math.cos, Math.tan, Math.exp, Math.log, Math.atan2][what](a, b)
};

// ---------- the chip ----------
const x = (await WebAssembly.instantiate(readFileSync(job.chip), { env: host })).instance.exports;
x.create(+RP2350);
refresh();
inbox = x.inbox_at(); reply = x.reply_at(); mail = x.mail_at();
if (RP2350) u8.set(readFileSync(job.rom), x.rom_at());
const flashAt = x.flash_at(), memory = u8.subarray(flashAt, flashAt + FLASH), old = existsSync(job.flash) ? readFileSync(job.flash) : null, known = old?.length === FLASH;
if (known) memory.set(old); else memory.fill(0xff);
if (job.firmware && (!known || job.upload)) {   // as an upload does it: only the blocks of the program are new. EEPROM and the files stay
  const program = readFileSync(`${job.firmware}.bin`);
  if (program.length > FLASH) throw new Error('The sketch is larger than the flash memory of this board.');
  memory.fill(0xff, 0, Math.min(Math.ceil(program.length / 4096) * 4096, FLASH)); memory.set(program);
}
for (const { offset, file } of job.images || []) memory.set(readFileSync(file), offset);
/** The new file takes the place of the old one in one moment. So nobody finds half of it. On Windows a virus scanner can hold the old one for a moment. */
function replace(path, data) {
  const other = `${path}.new`;
  try { writeFileSync(other, data); for (let n = 0; ; n++) try { return renameSync(other, path); } catch (e) { if (n > 30 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; Atomics.wait(nap, 0, 0, 100); } }
  catch (e) { rmSync(other, { force: true }); throw e; }
}
if (!known || !old.equals(memory)) replace(job.flash, memory);
for (const { note } of job.images || []) if (note) replace(note.file, note.text);
say('f'); flush();
const file = openSync(job.flash, 'r+');
/** What the sketch writes into the flash memory is in the file at once. So nothing is lost when somebody presses Stop. */
function save() {
  const from = x.flash_news() >>> 0, to = Math.min(x.flash_end() >>> 0, FLASH);
  if (to <= from) return;
  refresh();
  writeSync(file, u8, flashAt + from, to - from, from);
  port.postMessage({ flash: [from, to] });
}
// The program in the flash memory can be another one than that of this window. Its functions are at other places.
const own = job.firmware ? readFileSync(`${job.firmware}.bin`) : null, ours = !!own && own.equals(memory.subarray(0, own.length));
if (ours) for (const [name, what] of Object.entries(WATCHED)) if (what && job.symbols?.[name] && (what < 32 || job.wireless)) x.watch(job.symbols[name].at, what);
// A sketch can get a new program over Wi-Fi: it writes a file, and a small program at the start of the flash memory copies this file and restarts the
// chip. Now the functions are at other places. So this program ends, and the server starts it again with what it knows about the new sketch.
let swapped = false;
const shown = ours ? own : Buffer.from(memory.subarray(0, 256 * 1024)), renewed = () => { refresh(); return !shown.equals(u8.subarray(flashAt, flashAt + shown.length)); };
// The Wi-Fi of a Pico W. Its frames go to the other thread, where router.mjs is.
const driver = Object.fromEntries(Object.entries(WATCHED).map(([name, what]) => [what, name])), ram = x.memory_at(), RAM = RP2350 ? 520 * 1024 : 264 * 1024;
/** A place in the memory of the chip as a place in ours, or -1. */
const inside = (at, n) => { const from = at & 0xffffff; return at >>> 28 === 2 && from + n <= RAM ? ram + from : at >>> 28 === 1 && from + n <= FLASH ? flashAt + from : -1; };
const wifi = ours && job.wireless && job.symbols?.cyw43_ll_bus_init ? new Wifi({
  at: Object.fromEntries(Object.entries(job.symbols).map(([name, { at }]) => [name, at & ~1])), number: job.number || 1, say, hint, send: m => air.push(m),
  read: (at, n) => { refresh(); const from = inside(at, n); return from < 0 ? Buffer.alloc(n) : Buffer.from(u8.slice(from, from + n)); },
  write: (at, data) => { refresh(); if (at >>> 28 === 2 && inside(at, data.length) >= 0) u8.set(data, inside(at, data.length)); },
  lamp: level => { if (level === undefined) return lamp === 2; shine(now, level); },
  pin: level => { const p = pins[24]; if (p.wanted === level) return; p.wanted = level; if (p.out) moved = true; else put(now, 24, p.told = level); }
}) : null;
/** Which addresses does the sketch have, and which ports does it listen on? Its network code has a list of both: lwIP, struct netif and tcp_pcb_listen. With IPv6, the addresses in them are longer. */
let ports = new Set(), looked = 0;
function servers() {
  const nets = [], ip6 = !!job.symbols.ip6_input, flags = ip6 ? 257 : 83;   // struct netif: next, ip_addr, ... flags (1: on, 4: connected)
  for (let at = job.symbols.netif_list ? wifi.read(job.symbols.netif_list.at, 4).readUInt32LE() : 0, i = 0; at && i < 5; i++) { const b = wifi.read(at, flags + 1); if ((b[flags] & 5) === 5 && b.readUInt32LE(4)) nets.push([...b.subarray(4, 8)].join('.')); at = b.readUInt32LE(0); }
  wifi.has(nets);
  const list = job.symbols.tcp_listen_pcbs?.at, more = ip6 ? 40 : 0, now_ = new Set();
  for (let at = list && wifi.read(list, 4).readUInt32LE(), i = 0; at && i < 20; i++) { const b = wifi.read(at, 72); if (b[20 + more] !== 1) return; now_.add(b.readUInt16LE(22 + more)); at = b.readUInt32LE(12 + more); }   // next, state (1: listens), local_port
  for (const p of now_) if (!ports.has(p)) say(`O ${p}`);
  for (const p of ports) if (!now_.has(p)) say(`o ${p}`);
  ports = now_;
}

/** The program has crashed. A real board is silent then, and its light stops. The simulator says where it was. */
function crashed() {
  const { core, address, registers } = crash, word = at => at >>> 28 === 2 ? new DataView(x.memory.buffer).getUint32(x.memory_at() + (at & 0xffffff), true) : 0;
  let { pc, lr } = crash, own_ = '';
  if (core >> 8) {   // BKPT: the end of panic() and abort(), or of an exception. Then the place of the crash is on the stack
    const sp = registers[13], from = word(sp + 24), code = at => at >>> 24 === 0x10 || at >>> 24 === 0x20;
    if (x.exception(core & 1) && code(from)) { pc = from; lr = word(sp + 20); } else own_ = 'panic';
  }
  let places = [];
  if (ours && job.addr2line) try {
    const lines_ = execFileSync(job.addr2line, ['-fCe', `${job.firmware}.elf`, ...[pc, lr - 3].map(a => (a >>> 0 & ~1).toString(16))], { encoding: 'utf8', timeout: 5000 }).split('\n');
    for (let i = 0; i + 1 < lines_.length; i += 2) if (lines_[i] !== '??') places.push(`${lines_[i].replace(/\(.*/, '()')}${/\.(ino|cpp|h):\d+/.test(lines_[i + 1]) ? `, ${basename(lines_[i + 1]).replace(/:(\d+).*/, ' line $1').replace('.ino.cpp', '.ino')}` : ''}`);
  } catch { places = []; }
  const where = places.length ? `in ${[...new Set(places)].join(', called from ')}` : `at the address 0x${pc.toString(16)}`;
  say(`H The sketch has crashed ${where}. ${own_ ? 'It stopped itself with panic() or abort().' : `The last special address that it used was 0x${address.toString(16)}. Often a pointer is wrong, or an array is too short.`} A real board stops here too, and does nothing until the next reset.`);
}

// ---------- the time ----------
until(() => going);
x.start();
// A computer that is too slow gets a chip that waits after each piece of work, so its clock stays right. need: how many times longer an instruction has to take
// for this computer. slow: what the chip has now. It is less while a sensor with exact times is asked or while the interrupts are off: a slow chip would read
// wrong values then. For this moment, the clock may be late. It also gets late on a computer that needs more than SLOWEST.
const SLOWEST = 32;
let began = performance.now(), need = 1, slow = 1, work = 0, time = 0, masked = 0;
const wait = ms => { const n = Atomics.load(bell, 0); take(); Atomics.wait(bell, 0, n, ms); };
for (;;) {
  take();
  for (const m of later.splice(0)) {
    if (m.uart !== undefined) for (let i = 0; i < m.data.length; i += 4096) { const some = m.data.subarray(i, i + 4096); refresh(); u8.set(some, mail); if (m.uart === 'usb') x.usb_in(some.length); else x.serial_in(m.uart, some.length); }
    else if (m.air) { if (wifi) servers(); for (const { own, data } of m.air) wifi?.frame(own, data); }   // servers(): a new web server is known before the answer to this frame
    else if (m.guests) { if (wifi) wifi.guests = m.guests; }
    else if (m.dip) { x.reset(); say('v 1'); insert([]); sonars.clear(); for (const p of all) { p.sensor = null; p.mode = 0; p.said = 0; } }   // the voltage was too low for a moment. The parts have no memory of the time before, so the server says everything again
  }
  wifi?.tick(now);
  const some = news();
  if (some) x.change(some);
  const use = now < exact || masked >= 4 ? Math.min(need, 4) : need, slice = sonars.size || all.some(p => p.sensor) ? SLICE / 4 : SLICE;
  if (use !== slow) x.slow_down(slow = use);
  const from = performance.now();
  waited = 0;
  try { now = x.run(now + slice); } catch (e) { if (!crash && !swapped) throw e; }
  if (job.slower > 1) for (const end = performance.now() + (performance.now() - from - waited) * (job.slower - 1); performance.now() < end;);   // only for tests: like a slower computer
  const to = performance.now();
  refresh();
  if (now - counted > PICTURE) { counted = now; for (const p of all) if (!p.pwm && (p.count.changes || p.fast)) report(p, now); }
  if (silent) first();
  if (wifi && now - looked > 100 * MS) { looked = now; servers(); }
  if (entries) x.change(taken());
  for (const m of models.values()) m.tick(now);
  save(); flush();
  if (swapped) { say('X update'); flush(); closeSync(file); port.postMessage({ end: true }); for (;;) wait(1000); }
  if (crash) break;
  masked = x.is_masked(0) || x.is_masked(1) ? masked + 1 : 0;
  if (slow === need) { work += to - from - waited; time += slice / MS; }
  if (time >= 40) {
    const next = Math.min(Math.max(Math.ceil(need * work / time / 0.8 - 0.1), Math.floor(need / 2), 1), need * 2 + 1, SLOWEST);
    if (next < need || work / time > 0.92) need = next;
    if (job.log) writeSync(2, `t ${(now / MS).toFixed(0)} ms, load ${(work / time).toFixed(2)}, slower ${need}, at ${[0, 1].map(core => x.is_asleep(core) ? 'sleep' : (x.program_at(core) >>> 0).toString(16)).join(' and ')}\n`);
    work = time = 0;
  }
  let ahead = now / MS - (performance.now() - began);
  if (ahead < -250) { began -= ahead + 250; continue; }
  for (; ahead > 1; ahead = now / MS - (performance.now() - began)) wait(ahead);
}
crashed();
flush();
closeSync(file);
for (;;) wait(1000);   // the board does nothing any more, until somebody presses EN or Stop
