// Real hardware mode, for a chip whose emulator is plain JavaScript: everything between the pins of the chip and the circuit. avr.mjs uses
// it, and another chip can use it too. core.mjs has the same work inside for the ESP32 family, whose emulator is a WebAssembly file.
//
// It runs in the thread of the chip. This thread never goes back to the event loop of Node.js. The lines to and from the server are
// explained in runtime/src/sim.h. "t" is always the time of the chip in cycles of 240 MHz since the power came on, also for a chip with
// another speed: sensors.mjs and card.mjs count in it.
import { performance } from 'node:perf_hooks';
import { receiveMessageOnPort } from 'node:worker_threads';
import { Card } from './card.mjs';
import { Dht, MS, OneWire, Sonar, US } from './sensors.mjs';

export { MS, US };
export const NOBODY = 2;
const OUTPUT = 3, INPUT = 1, PULLUP = 4;
const SLICE = 2 * MS, PICTURE = 25 * MS;      // SLICE: so long the chip runs before it hears the news. PICTURE: the page cannot draw more often. A pin that switches faster is counted, and reported once in this time
const MANY = 40;                              // more changes than this in that time are not sent one by one
const SHORT = 1.3 * US, ONE = 0.55 * US, LATCH = 50 * US;   // the signal of NeoPixels: no HIGH is longer than SHORT, a 1 is longer than ONE, and after LATCH they show the colors
const usual = [300, 1200, 2400, 4800, 9600, 19200, 31250, 38400, 57600, 74880, 115200, 230400, 250000, 460800, 500000, 921600, 1000000, 2000000];
const nearest = baud => usual.find(b => Math.abs(baud / b - 1) < 0.04) || Math.round(baud);
const hex = data => Buffer.from(data).toString('hex'), unhex = s => Buffer.from(s || '', 'hex');
const newCount = t => ({ from: t, changes: 0, turns: 0, high: 0, time: 0, short: Infinity, long: 0 });

/**
 * numbers: the pins that the circuit can reach. input(n, level): a pin gets a level from outside. alarm(t): the chip calls due(t) at this time.
 * What comes back is for the chip: it tells what its pins and its buses do.
 */
export function makeWires({ job, port, bell, numbers, input, alarm }) {
  const pins = [];
  for (const n of numbers) pins[n] = { n, out: false, level: 0, low: false, mode: 0, pull: false, wanted: NOBODY, told: NOBODY, input: 0, mv: -1, exact: false, sensor: null, quiet: 0, played: 0, rise: 0, fall: 0, last: 0, said: 0, fast: '', bits: [], count: newCount(0) };
  const all = pins.filter(Boolean), answers = new Map(), cards = new Map(), models = new Map(), sonars = new Map(), uarts = new Map(), later = [], plan = [], hinted = new Set();
  let now = 0, going = false, moved = true, fresh = false, order = 0, answered = 0, questions = 0, spiAnswers = null, baud = 0, said = [], text = [], together = null, bus = null, waited = 0;

  // ---------- messages ----------
  /** Something to know for the person at the page. Every text comes once. */
  function hint(words) { if (hinted.has(words)) return; hinted.add(words); say(`H ${words}`); }
  /** One line for the server. Everything goes out together, after the slice or before a question. */
  function say(line) { if (together) { said.push(`${together.head} ${together.data.join('')}`); together = null; } said.push(line); }
  function flush() {
    if (together) { said.push(`${together.head} ${together.data.join('')}`); together = null; }
    if (said.length) { port.postMessage(`${said.join('\n')}\n`); said = []; }
    if (text.length) { port.postMessage({ text: Buffer.from(text) }); text = []; }
  }
  function take() { for (let m; (m = receiveMessageOnPort(port));) if (m.message.lines === undefined) later.push(m.message); else for (const l of m.message.lines.split('\n')) heard(l); }
  /** The time of the chip stands still until this is true. */
  function until(ready, limit = 5000) {
    const from = performance.now();
    for (;;) {
      const n = Atomics.load(bell, 0);
      take();
      if (ready() || performance.now() - from > limit) break;
      Atomics.wait(bell, 0, n, limit);
    }
    waited += performance.now() - from;
  }
  function ask(question) { const id = ++questions; say(`Q ${id} ${question}`); flush(); until(() => answers.has(id)); const a = answers.get(id) || []; answers.delete(id); return a; }
  /** Now the circuit knows every change, and its answers are here. */
  function settle() { fresh = false; say(`k ${++order}`); flush(); until(() => answered >= order); }

  function heard(line) {
    const [kind, a, b, c, d] = line.split(' '), p = pins[a];
    if (kind === 'D' && p) { p.wanted = +b; moved = true; }
    else if (kind === 'A' && p) p.mv = +b;
    else if (kind === 'K') answered = +a;
    else if (kind === 'J') answers.set(+a, line.split(' ').slice(2));
    else if (kind === 'E' && p) { p.exact = b === '1'; if (p.exact && p.out && p.level !== p.said) tell(p); }
    else if (kind === 'Y') spiAnswers = a === '1' ? line.split(' ').slice(2).map(Number).filter(n => pins[n]) : null;
    else if (kind === 'T' && p) { if (p.sensor instanceof Dht) p.sensor.set(+b, +c, d === '11'); else p.sensor = new Dht(p, wave, +b, +c, d === '11'); }
    else if (kind === 'U' && p) { if (p.sensor instanceof Dht) p.sensor = null; }
    else if (kind === 'O' && p) { const list = line.split(' ').slice(2).filter(w => w.includes(':')); if (!list.length) p.sensor = null; else { if (!(p.sensor instanceof OneWire)) p.sensor = new OneWire(p, wave); p.sensor.set(list.map(w => w.split(':'))); } }
    else if (kind === 'Q' && p) { if (+b < 0) sonars.delete(p); else if (sonars.has(p)) Object.assign(sonars.get(p), { echo: pins[b], cm: +c }); else sonars.set(p, new Sonar(wave, pins[b], +c, l => l.startsWith('H ') ? hint(l.slice(2)) : say(l))); }
    else if (kind === 'I' || kind === 'i') pulses(line.slice(2).split(';').map(row => row.split(' ').map(Number)).filter(([n]) => pins[n]), kind === 'i' ? 1 : 0);
    else if (kind === 's') insert(line.split(' ').slice(1).filter(Boolean).map(w => w.split(',')));
    else if (kind === 'V') later.push({ uart: +a, data: unhex(b) });
    else if (kind === 'v') later.push({ dip: true });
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

  // ---------- the inputs of the chip ----------
  function put(p, level) { p.input = level === NOBODY ? p.pull ? 1 : p.input : level; input(p.n, p.input); }   // an open input keeps the level that it had
  /** A part changes a line at an exact time. Until then the circuit does not touch this pin. */
  function wave(p, t, level) {
    let at = plan.length;
    while (at && plan[at - 1].t > t) at--;
    plan.splice(at, 0, { p, t, level });
    p.told = level; p.quiet = Math.max(p.quiet, t);
    if (!at) alarm(t);
  }
  function due(t) { now = t; while (plan.length && plan[0].t <= t) { const w = plan.shift(); put(w.p, w.level); } if (plan.length) alarm(plan[0].t); }
  /** Everything that is different from what the chip knows. */
  function news() {
    if (!moved) return;
    moved = false;
    for (const p of all) if (p.wanted !== p.told) { if (now <= p.quiet) moved = true; else put(p, p.told = p.wanted); }   // nobody disturbs the answer of a sensor
  }
  /** The sketch reads a pin now. */
  function before(t) { now = t; if (fresh) settle(); news(); }

  // ---------- the outputs of the chip ----------
  /** A pin of the chip is different now. pull: its pull-up resistor is on. */
  function pin(t, n, out, level, pull = false) {
    const p = pins[n];
    if (!p) return;
    now = t;
    const mode = out ? OUTPUT : INPUT | (pull ? PULLUP : 0), started = out && !p.out, old = p.level;
    p.out = out; p.pull = !out && pull;
    if (mode !== p.mode) {
      p.mode = mode;
      if (!out && (p.sensor ? t >= p.quiet : pull && p.told === NOBODY)) put(p, 1);   // a line with a pull-up resistor is HIGH at once, but not while a sensor holds it LOW
      if (!(p.sensor instanceof OneWire)) { say(`M ${n} ${mode} ${Math.round(t / US)}`); fresh = true; }
    }
    if (out) p.level = level;
    const low = out && !level;
    if (low !== p.low) { p.low = low; p.sensor?.line(t, low); }   // sensors on one line see only if the chip pulls it LOW
    if (!out || p.sensor instanceof OneWire) return;
    if (level === old) { if (started && level !== p.said && !p.fast) tell(p); return; }
    sonars.get(p)?.trigger(t, level);
    if (!level) cards.get(n)?.model.select();
    bus = null;   // a pin can put a chip on the I2C bus to sleep
    if (p.exact) { say(`w ${n} ${p.said = level} ${Math.round(t / US)}`); fresh = true; } else if (started) { if (level !== p.said && !p.fast) tell(p); } else changed(p, t);
  }
  /** The server hears the level of an output. */
  function tell(p) { say(`W ${p.n} ${p.said = p.level}`); fresh = true; }
  /** Slow changes go to the server at once, fast ones are counted. One turn is the time from one rise to the next one. */
  function changed(p, t) {
    if (strip(p, t)) return;
    const c = p.count;
    p.last = t;
    if (p.level) {
      if (p.fall > p.rise && p.rise) { const time = t - p.rise; c.turns++; c.time += time; c.high += p.fall - p.rise; c.short = Math.min(c.short, time); c.long = Math.max(c.long, time); }
      p.rise = t;
    } else p.fall = t;
    if (++c.changes < MANY && !p.fast) tell(p);
  }
  /** The signal for NeoPixels: the length of every HIGH is one bit. No usual output is so fast. true: this change belongs to it. */
  function strip(p, t) {
    if (p.level) { if (p.bits.length && t - p.fall > LATCH) colors(p); if (p.bits.length < 8) return false; p.rise = t; return true; }
    const high = t - p.rise;
    if (high > SHORT || !p.rise) { p.bits = []; return false; }
    p.bits.push(high > ONE ? 1 : 0);
    if (p.bits.length < 8) return false;
    p.fall = t; p.count = newCount(t);
    return true;
  }
  function colors(p) {
    const data = [];
    for (let i = 0; i + 8 <= p.bits.length; i += 8) data.push(parseInt(p.bits.slice(i, i + 8).join(''), 2));
    if (data.length > 2) say(`Z ${p.n} ${hex(data)}`);
    p.bits = [];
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
      p.fast = ''; p.rise = 0;
      tell(p);
    } else if (c.changes >= MANY) tell(p);
    else if (c.turns && t - c.from < 4 * PICTURE) return;
    p.count = newCount(t);
  }

  // ---------- buses and serial ports ----------
  /** One byte on an SPI bus. Returns the byte that comes back. */
  function spi(t, sck, miso, mosi, byte) {
    now = t;
    const low = n => pins[n].out ? !pins[n].level : pins[n].wanted === 0;
    for (const [cs, card] of cards) if (pins[cs] && low(cs) && card.sck === sck && card.mosi === mosi) {
      const back = card.model.transfer([byte], 1)[0];
      if (card.miso === miso) return back;
      if (!card.unheard) { card.unheard = true; ask(`sd ${sck} ${miso} ${mosi} ${cs}`); }   // the chip does not listen to this card: the simulator says why
    }
    if (spiAnswers && (!spiAnswers.length || spiAnswers.some(low))) return unhex(ask(`spi ${sck} ${miso} ${mosi} 1000000 ${hex([byte])}`)[0])[0] ?? 255;
    // Nobody answers now. Many short messages become one.
    const head = `S ${sck} ${miso} ${mosi} 0`;
    if (together?.head !== head || together.data.length > 200) { if (together) said.push(`${together.head} ${together.data.join('')}`); together = { head, data: [] }; }
    together.data.push(hex([byte]));
    fresh = true;
    return 255;
  }
  /** Is there a chip with this address on the I2C bus? */
  function i2cFind(t, sda, scl, hertz, address) {
    const key = `${sda} ${scl} ${address}`;
    now = t;
    if (bus?.key === key && t < bus.until) return true;
    const found = ask(`i2c ${sda} ${scl} ${hertz} ${address} - 0 ${Math.round(t / US)}`)[0] === '0';
    if (found) bus = { key, until: t + 20 * MS };
    return found;
  }
  /** The bytes of one message, when it is complete. Nobody waits for this answer. */
  function i2cWrite(t, sda, scl, hertz, address, data) {
    now = t;
    if (data.length === 2) bus = null;   // it may be a new address for the chip
    say(`Q ${++questions} i2c ${sda} ${scl} ${hertz} ${address} ${hex(data)} 0 ${Math.round(t / US)}`);
    later.push({ forget: questions });
    fresh = true;
  }
  function i2cRead(t, sda, scl, hertz, address, count) { now = t; return unhex(ask(`i2c ${sda} ${scl} ${hertz} ${address} - ${count} ${Math.round(t / US)}`)[1]); }
  /** A byte for the Serial Monitor. */
  function monitor(speed, byte) { const known = nearest(speed); if (known !== baud) { flush(); say(`B ${baud = known}`); } text.push(byte); }
  /** A byte that leaves a serial port at a pin. Parts can listen there. */
  function serial(t, number, rx, tx, speed, bytes) {
    const next = `U ${number} ${rx} ${tx} ${nearest(speed)}`;
    now = t;
    if (uarts.get(number) !== next) { uarts.set(number, next); say(next); }
    if (bytes.length) say(`u ${number} ${hex(bytes)} ${Math.round(t / US)}`);
  }

  // ---------- the time ----------
  /** The chip starts again. All its pins are inputs. forget: the voltage was gone, so the parts have no memory of the time before, and the server says everything again. */
  function restart(t, forget) {
    now = t;
    plan.length = 0;
    if (forget) { say('v 1'); insert([]); sonars.clear(); for (const p of all) { p.sensor = null; p.mode = 0; p.said = 0; } }
    for (const p of all) { p.fast = ''; p.bits = []; p.count = newCount(t); p.rise = p.quiet = 0; pin(t, p.n, false, 0, false); p.told = NOBODY; p.level = 0; }
    moved = true;
    uarts.clear();
  }
  /** chip: { run(t): works until this time and returns the time that it reached, hear(number, data): text for a serial port, dip(): the voltage falls for a moment } */
  function run(chip) {
    say('f'); flush();
    until(() => going);
    let began = performance.now(), counted = 0, from = began, since = 0, slow = 0;
    for (;;) {
      take();
      for (const m of later.splice(0)) {
        if (m.uart !== undefined) chip.hear(m.uart, m.data);
        else if (m.dip) chip.dip();
        else if (m.forget && !answers.delete(m.forget)) later.push(m);
      }
      news();
      const start = performance.now();
      waited = 0;
      now = chip.run(now + SLICE);
      if (job.slower > 1) for (const end = performance.now() + (performance.now() - start - waited) * (job.slower - 1); performance.now() < end;);   // only for tests: like a slower computer
      if (now - counted > PICTURE) { counted = now; for (const p of all) if (p.count.changes || p.fast) report(p, now); }
      for (const p of all) if (p.bits.length && !p.level && now - p.fall > LATCH) colors(p);
      for (const m of models.values()) m.tick(now);
      flush();
      let ahead = now / MS - (performance.now() - began);
      if (ahead < -250) began -= ahead + 250;   // this computer is too slow. The clock of the chip is late then, but every time inside of it stays right
      for (; ahead > 1; ahead = now / MS - (performance.now() - began)) { const n = Atomics.load(bell, 0); take(); Atomics.wait(bell, 0, n, ahead); }
      const real = performance.now() - from;
      if (real < 3000) continue;
      slow = (now - since) / MS / real < 0.7 ? slow + 1 : 0;
      if (slow === 3) hint('This computer is too busy for the emulated chip now. The board runs, but slower than a real one.');
      from = performance.now(); since = now;
    }
  }
  return { say, hint, flush, pin, due, before, millivolts: n => pins[n]?.mv ?? -1, spi, i2cFind, i2cWrite, i2cRead, monitor, serial, restart, run };
}
