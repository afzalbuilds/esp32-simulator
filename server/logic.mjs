// Digital chips: displays, shift registers, stepper drivers, sensors on a bus.
//
// circuit.mjs calculates voltages. That takes up to a millisecond, too slow for a clock line that changes 100000 times a second.
// So the sketch sends every change of such a pin with its time, and here only LOW and HIGH exist. Bytes on a bus come as bytes.
// A part file can have:
//   listens: ['clk', 'din']           these pins need every change
//   edge(p, pin, level, api)          one of them changed
//   i2c: { address(p), write(p, bytes, api), read(p, count, api) }      pins sda and scl
//   spi: { select(p, on, api), byte(p, value, api), bytes(p, data, api), answers, pins }   pins sck, mosi, miso and cs, or others: pins: { sck: 'tclk', ... }.
//                                     byte() returns what the chip sends while the next byte arrives. bytes() is a faster way for chips that only listen.
//                                     A list of them: the part has several chips, for example a display and its touch panel
//   uart: { baud(p), receive(p, bytes, api, baud, time) }                pins rx and tx. baud(p) is 0 when every speed is right
//   bus(p, bytes, api, baud, ago)     a message came over the two wires of RS485, at the pins a and b. Its last bit is so many milliseconds old
//   colors(p, data, api)              a chain of NeoPixels at the pin din. Returns the colors for the next one, at dout
//   sound: { way, pins, ... }         an amplifier or a microphone with I2S, see sound.mjs
//   tick(p, api)                      about 20 times a second
//   onInput(p, key, api)              the user changed p.input[key]
//   can: { way, pins, ... }           something at a CAN bus, see can.mjs. api.can(frame) sends
//   loud: ['p0']                      pins of listens that also drive something, such as a light. quiet: more pins that only carry a signal
//   hears(p, message, api)            a message through the air, from a radio of another board, or from another radio of this board. api.air(message) sends one
//   joins: ['r1', 'c1']               it can connect one pin of the board with another, like a keypad, or a button in a home-made one. The sketch writes to one and reads the other at once,
//                                     so every change counts, also when there are many
// The api: level(pin), out(pin, 0 | 1 | null), time (microseconds), exact (true: it is the time of a chip, false: of a busy computer), hint(text), changed(), solve() (the voltages now, after out()), uart(bytes, baud), bus(bytes, baud, ago),
// pulses({ pin: [delay, LOW, HIGH, LOW ...] })   in microseconds. All pins start together, after the pulses before. pulses({ ... }, 1): HIGH first, for a line that is LOW at rest
import { performance } from 'node:perf_hooks';
import { middleOf } from '../parts/boards/chips.mjs';
import { gpioOf } from '../parts/boards/index.mjs';
import { parts, pinsOf } from '../parts/index.mjs';

/** A chip can answer, but nobody listens there. now, own: GPIOs */
export const oneBus = (now, own) => `Two SPIClass objects share one SPI bus of the chip. It listens only at the MISO pin of the last begin(). That is GPIO ${now} now, not GPIO ${own}. Take another bus for one of them. Or call end() for both, and then begin() for the one that you need.`;

export class Logic {
  /** board: { send(line), level(gpio, level), changed(), hint(text), ports, exact() } */
  constructor(circuit, board) {
    this.circuit = circuit; this.board = board; this.time = 0;
    this.nets = new Map();
    this.gpio = new Map();   // GPIO number → its net
    this.chips = circuit.parts.map(p => ({ p, kind: parts[p.type], pins: pinsOf(p) })).filter(({ kind }) => kind.listens || kind.i2c || kind.spi || kind.uart || kind.bus || kind.colors || kind.sound || kind.can || kind.tick || kind.onInput);
    for (const c of this.chips) c.spi = [c.kind.spi || []].flat().map((does, i) => ({ c, does, state: i ? `spi${i + 1}` : 'spi', at: { sck: 'sck', mosi: 'mosi', miso: 'miso', cs: 'cs', ...does.pins } }));
    // Pins that only carry a signal. A change of it cannot change any voltage elsewhere.
    const quiet = new Set(this.chips.flatMap(({ p, kind, spi }) => [...(kind.listens || []), ...spi.flatMap(s => Object.values(s.at)), ...(kind.i2c ? ['sda', 'scl'] : []), ...(kind.uart ? ['rx', 'tx'] : []), ...(kind.colors ? ['din', 'dout'] : []), ...Object.values(kind.sound?.pins || {}), ...(kind.quiet || [])].filter(pin => !kind.loud?.includes(pin)).map(pin => `${p.id}.${pin}`)));
    const isGpio = end => end.startsWith(`${circuit.board.id}.`) && gpioOf(end.slice(circuit.board.id.length + 1), circuit.model) !== null;
    this.same = resistorsInLines(circuit, end => quiet.has(end) || isGpio(end));
    const at = (p, pin) => {
      const k = this.line(circuit.node.get(`${p.id}.${pin}`));
      let net = this.nets.get(k);
      if (!net) this.nets.set(k, net = { k, ears: [], gpios: [...circuit.gpioAt].filter(([other]) => this.line(other) === k).flatMap(([, list]) => list), level: undefined, rest: undefined, g: null, c: null, pure: true });
      return net;
    };
    for (const c of this.chips) {
      const { p, kind } = c, net = c.net = {}, buses = new Map(c.spi.flatMap(chip => ['sck', 'mosi', 'cs'].map(role => [chip.at[role], { chip, role }])));
      for (const pin of new Set([...(kind.listens || []), ...buses.keys()])) if (c.pins[pin]) (net[pin] = at(p, pin)).ears.push({ c, pin, ...buses.get(pin) });
      for (const pin of Object.keys(c.pins)) net[pin] ||= circuit.node.has(`${p.id}.${pin}`) ? at(p, pin) : null;
      c.api = p.api = {
        level: pin => net[pin]?.level, out: (pin, level) => this.out(c, pin, level), hint: text => board.hint(text), changed: () => board.changed(), solve: () => board.solve?.(), show: () => board.show(), air: message => { this.air(message, c); board.air?.(message); }, can: frame => board.can?.(p, frame),
        uart: (bytes, baud) => this.fromUart(c, bytes, baud), bus: (bytes, baud, ago = 0) => this.onBus(c, bytes, baud, ago), pulses: (rows, first = 0) => { const all = Object.entries(rows).flatMap(([pin, times]) => (net[pin]?.gpios || []).map(n => [n, ...times].join(' '))); if (all.length) board.send(`${first ? 'i' : 'I'} ${all.join(';')}`); }
      };
      Object.defineProperties(c.api, { time: { get: () => this.time }, exact: { get: () => !!board.exact?.() } });
      p.mem.out ||= {};
    }
    // The calculation of the voltages does not know the data line of a chip on an SPI bus: see answer().
    this.back = this.chips.flatMap(c => c.spi.filter(s => s.does.answers && c.net[s.at.miso]).map(s => ({ mem: c.p.mem, pin: s.at.miso, net: c.net[s.at.miso] })));
    const rest = circuit.atRest();
    for (const net of this.nets.values()) { net.level = net.rest = rest(net.k); for (const n of net.gpios) this.gpio.set(n, net); }
    // A line is pure when it only joins the board with chips.
    for (const [end, k] of circuit.node) {
      const net = this.nets.get(this.line(k)), p = circuit.byId.get(end.split('.')[0]);
      if (net && !quiet.has(end) && !isGpio(end) && !(p?.type === 'resistor' && this.line(circuit.node.get(`${p.id}.a`)) === this.line(circuit.node.get(`${p.id}.b`)))) net.pure = false;
    }
    // The light of a display with several digits is the sum of short moments, so every state counts with its time.
    this.moments = circuit.parts.some(p => { const f = parts[p.type].flickers; return typeof f === 'function' ? f(p) : f; }) ? new Map() : null;
    if (this.moments) {
      this.bits = [];
      for (const [k, gpios] of circuit.gpioAt) if (this.wired(k)) for (const n of gpios) this.bits.push({ gpio: n });
      for (const { p, kind } of this.chips) for (const pin of kind.outputs || []) this.bits.push({ p, pin });
      this.bits = this.bits.slice(0, 50).map((b, i) => ({ ...b, value: 2 ** i }));
      this.bitOf = new Map(this.bits.map(b => [b.p ? `${b.p.id}.${b.pin}` : b.gpio, b]));
      this.mask = 0; this.last = 0;
      for (const b of this.bits) b.on = b.p ? b.p.mem.out[b.pin] === 1 : circuit.board.gpio[b.gpio]?.output === 1, this.mask += b.on ? b.value : 0;
    }
    this.exact = new Set([...this.nets.values()].filter(net => net.ears.length).flatMap(net => net.gpios));
    if (this.moments) for (const b of this.bits) if (b.gpio !== undefined) this.exact.add(b.gpio);
    for (const p of circuit.parts) {
      const sides = [...new Set((parts[p.type].joins || []).map(pin => circuit.node.get(`${p.id}.${pin}`)))].map(k => circuit.gpioAt.get(k) || []).filter(list => list.length);
      if (sides.length > 1) for (const n of sides.flat()) this.exact.add(n);
    }
    // The sketch waits for the answer of a chip on an SPI bus, but only while its CS pin is LOW. "1" alone: a chip there always answers.
    const cs = this.chips.flatMap(c => c.kind.shiftsOut ? [null] : c.spi.filter(s => s.does.answers && c.net[s.at.sck]?.gpios.length).map(s => c.net[s.at.cs])), always = cs.some(net => !net || !net.gpios.length && (net.k === -1 || this.wired(net.k)));
    this.answers = always ? '1' : [cs.some(net => net.gpios.length) ? 1 : 0, ...new Set(cs.flatMap(net => net.gpios))].join(' ');
    for (const [n, io] of Object.entries(circuit.board.gpio)) { const net = this.gpio.get(+n); if (net && io.drive != null) { net.g = io.drive; net.level = io.drive; } }
    for (const c of this.chips) for (const [pin, level] of Object.entries(c.p.mem.out)) if (c.net[pin] && level !== null) { c.net[pin].c = level; c.net[pin].level ??= level; }
  }
  /** The node of a signal. Behind a resistor in the line it is the same signal. */
  line(k) { while (this.same.has(k)) k = this.same.get(k); return k; }
  wired(k) { let ends = 0; for (const other of this.circuit.node.values()) if (other === k && ++ends > 1) return true; return false; }

  /** The sketch changed a pin. null: the pin does not drive the line any more. */
  pin(n, level, time) {
    if (time !== undefined) this.time = time;
    if (this.moments) this.moment(n, level === 1);
    const net = this.gpio.get(n);
    if (!net) return;
    const { pull } = this.circuit.board.gpio[n];
    net.g = level; net.pull = pull === 'up' ? 1 : pull === 'down' ? 0 : undefined;
    this.settle(net);
  }
  settle(net) {
    const level = net.g === 0 || net.c === 0 ? 0 : net.g === 1 || net.c === 1 ? 1 : net.pull ?? net.rest;
    if (level === net.level) return;
    net.level = level;
    for (const { c, pin, chip, role } of net.ears) { if (chip) this.wire(chip, role, level); c.kind.edge?.(c.p, pin, level, c.api); }
  }
  out(c, pin, level) {
    if (c.p.mem.out[pin] === level) return;
    c.p.mem.out[pin] = level;
    if (this.moments) this.moment(`${c.p.id}.${pin}`, level === 1);
    const net = c.net[pin];
    if (!net) return;
    net.c = level;
    this.settle(net);
    // While the voltages of a calculation go out (volts), a chip can answer to one of them. The numbers of this calculation are too old then, so there must be another one.
    if (net.pure && net.level !== undefined && !this.telling) { for (const n of net.gpios) this.board.level(n, net.level); this.board.show(); } else this.board.changed();
  }
  /** The voltages are known. Lines that nobody drives get their level from there, for example from a button or a resistor. */
  volts(circuit) {
    this.telling = true;
    for (const net of this.nets.values()) {
      if (!net.ears.length) continue;
      if (net.g !== null || net.c !== null) continue;
      const v = circuit.voltsAt(net.k);
      net.rest = v === null ? undefined : v > middleOf(circuit.model.chip) ? 1 : 0;
      this.settle(net);
    }
    this.telling = false;
  }

  // ---------- moments: which outputs were on, and how long ----------
  moment(key, on) {
    const b = this.bitOf.get(key);
    if (!b || b.on === on) return;
    this.count(this.time);
    b.on = on; this.mask += on ? b.value : -b.value;
  }
  count(time) {
    if (time > this.last) { if (this.last) this.moments.set(this.mask, (this.moments.get(this.mask) || 0) + time - this.last); this.last = time; this.real = performance.now(); }
  }
  /** For one picture: [[mask, share] ...], the longest ones, or null when nothing changed. */
  picture() {
    if (!this.moments || !this.last) return null;
    this.count(this.last + (performance.now() - this.real) * 1000);
    const all = [...this.moments].sort((a, b) => b[1] - a[1]), total = all.reduce((s, [, t]) => s + t, 0);
    this.moments.clear();
    if (all.length < 2) return null;
    return all.slice(0, 40).filter(([, t]) => t / total > 0.002).map(([mask, t]) => [mask, t / total]);
  }
  /** Sets all outputs as they were in this moment. */
  recall(mask) {
    for (const b of this.bits) {
      const on = Math.floor(mask / b.value) % 2 === 1;
      if (b.p) { if (b.p.mem.out[b.pin] != null) b.p.mem.out[b.pin] = on ? 1 : 0; } else { const io = this.circuit.board.gpio[b.gpio]; if (io) { io.output = on ? 1 : 0; this.circuit.applyMode(io); } }
    }
  }

  // ---------- SPI ----------
  /** SPI made with digitalWrite(): eight clocks are one byte. chip: one entry of c.spi, role: which of its lines has changed */
  wire(chip, role, level) {
    const { c, does, state, at } = chip, m = c.p.mem, s = m[state] ||= { bits: 0, in: 0, out: 0 };
    if (role === 'cs') { m[state] = { bits: 0, in: 0, out: does.select?.(c.p, level === 0, c.api) ?? 0 }; if (does.answers) this.out(c, at.miso, level === 0 ? m[state].out >> 7 & 1 : null); return; }
    if (role !== 'sck' || !this.selected(chip)) return;
    if (level === 1) { s.in = (s.in << 1 | (c.net[at.mosi]?.level === 1 ? 1 : 0)) & 255; if (++s.bits === 8) { s.bits = 0; s.out = does.byte(c.p, s.in, c.api) ?? 0; } } else if (does.answers) this.out(c, at.miso, s.out >> (7 - s.bits) & 1);
  }
  /** The level that a chip on an SPI bus gives to this pin of the board now. undefined: no chip answers there. */
  answer(n) { const net = this.gpio.get(n); return net && net.g === null && this.back.some(b => b.net === net && b.mem.out[b.pin] != null) ? net.level : undefined; }
  selected({ c, at }) { return !c.pins[at.cs] || c.net[at.cs]?.level === 0; }
  /** Bytes of the SPI hardware. sck and mosi: "18", or "18+25" when more pins have this signal. Returns what comes back on MISO. */
  spi(sck, miso, mosi, data, wanted) {
    const lines = pins => [...new Set(pins.split('+').map(n => this.gpio.get(+n)).filter(Boolean))], clocks = lines(sck), sent = lines(mosi), back = this.gpio.get(+miso), answer = wanted ? Buffer.alloc(data.length, back?.level === 1 ? 255 : 0) : null;
    let single = false;
    for (const { c, chip, role } of clocks.flatMap(line => [...line.ears])) {
      if (!c.kind.spi) { single = true; continue; }
      if (role !== 'sck' || !this.selected(chip)) continue;
      const { does, state, at } = chip, heard = sent.includes(c.net[at.mosi]), s = c.p.mem[state] ||= { bits: 0, in: 0, out: 0 };
      if (!heard && !does.answers) { this.board.hint(`The data pin of the ${c.kind.label} is not connected with MOSI (GPIO ${mosi.replaceAll('+', ' or ')}).`); continue; }
      if (!wanted && does.bytes) { does.bytes(c.p, data, c.api); continue; }
      const talks = answer && does.answers && c.net[at.miso] === back;
      if (answer && does.answers && !talks && sck.includes('+') && c.net[at.miso]?.gpios.length) this.board.hint(oneBus(miso, c.net[at.miso].gpios[0]));
      for (let i = 0; i < data.length; i++) { if (talks) answer[i] = s.out; s.out = does.byte(c.p, heard ? data[i] : 255, c.api) ?? 0; }
    }
    if (single) for (let i = 0; i < data.length; i++) for (let b = 7; b >= 0; b--) {   // simple chips see single clocks
      for (const line of sent) { line.g = data[i] >> b & 1; this.settle(line); }
      if (answer && back) answer[i] = answer[i] & ~(1 << b) | (back.level === 1 ? 1 << b : 0);
      for (const level of [1, 0]) for (const line of clocks) { line.g = level; this.settle(line); }
    }
    return answer;
  }

  // ---------- I2C ----------
  /** One message on the bus. status as in Wire: 0 good, 2 nobody has this address, 3 the data was refused. */
  i2c(sda, scl, address, data, count) {
    const a = this.line(this.circuit.nodeOf(sda)), b = this.line(this.circuit.nodeOf(scl)), chips = this.chips.filter(c => c.kind.i2c);
    if (a === undefined || b === undefined || a === b) return { status: 2 };
    let found = null;
    for (const c of chips) {
      if (c.net.sda.k === b && c.net.scl.k === a) { this.board.hint(`SDA and SCL of the ${c.kind.label} are swapped. SDA belongs to GPIO ${sda}, SCL to GPIO ${scl}.`); continue; }
      if (c.net.sda.k !== a || c.net.scl.k !== b) continue;
      const own = [c.kind.i2c.address(c.p)].flat();
      if (!own.includes(address)) continue;
      if (!c.p.mem.on) { this.board.hint(`The ${c.kind.label} has no power, so it does not answer. Check VCC and GND.`); continue; }
      if (found) this.board.hint(`Two parts have the address 0x${address.toString(16).toUpperCase()}. Give one of them another address.`);
      found ||= c;
    }
    if (!found) return { status: 2 };
    if (data && found.kind.i2c.write(found.p, data, found.api, address) === false) return { status: 3 };
    const got = count ? found.kind.i2c.read(found.p, count, found.api, address) : null;
    return count && !got ? { status: 2 } : { status: 0, data: got && Buffer.from(got) };   // null: the chip has nothing to say now, and refuses
  }

  // ---------- serial ports 1 and 2, NeoPixel ----------
  toUart(port, data, time) {
    const k = this.line(this.circuit.nodeOf(port.tx));
    if (k === undefined) return;
    for (const c of this.chips) if (c.kind.uart && c.net.rx.k === k && c.p.mem.on !== false) {
      const baud = c.kind.uart.baud(c.p);
      if (baud && baud !== port.baud) this.board.hint(`The ${c.kind.label} works with ${baud} baud, but the sketch uses ${port.baud}.`);
      c.kind.uart.receive(c.p, baud && baud !== port.baud ? garble(data) : data, c.api, port.baud, time);
    }
    for (const other of this.board.ports()) if (this.line(this.circuit.nodeOf(other.rx)) === k) this.board.send(`V ${other.number} ${(other.baud === port.baud ? data : garble(data)).toString('hex')}`);
  }
  /** RS485: everybody whose A and B are on the same two wires hears it. */
  onBus(from, bytes, baud, ago) {
    const { a, b } = from.net;
    if (!a || !b || a.k === b.k) return;
    for (const c of this.chips) {
      if (c === from || !c.kind.bus) continue;
      if (c.net.a?.k === a.k && c.net.b?.k === b.k) c.kind.bus(c.p, bytes, c.api, baud, ago);
      else if (c.net.a?.k === b.k && c.net.b?.k === a.k) this.board.hint(`A and B are swapped between the ${from.kind.label} and the ${c.kind.label}, so they do not understand each other. Connect A with A and B with B.`);
    }
  }
  fromUart(c, bytes, baud = c.kind.uart.baud(c.p)) {
    const data = Buffer.from(bytes);
    for (const port of this.board.ports()) if (this.line(this.circuit.nodeOf(port.rx)) === c.net.tx.k) {
      if (baud && baud !== port.baud) this.board.hint(`The ${c.kind.label} works with ${baud} baud, but the sketch uses ${port.baud}.`);
      const text = (baud && baud !== port.baud ? garble(data) : data).toString('hex');
      for (let i = 0; i < text.length; i += 1000) this.board.send(`V ${port.number} ${text.slice(i, i + 1000)}`);
    }
  }
  /** Returns false when no light hears these colors. */
  colors(k, data) {
    k = this.line(k);
    const all = this.chips.filter(c => c.kind.colors && c.net.din.k === k);
    for (const c of all) if (c.p.mem.on) { const rest = c.kind.colors(c.p, data, c.api); if (rest?.length && c.net.dout) this.colors(c.net.dout.k, rest); }
    return all.length > 0;
  }
  tick() { for (const c of this.chips) c.kind.tick?.(c.p, c.api); }
  /** A message through the air. from: the chip that sends, when it is one of ours */
  air(message, from) { for (const c of this.chips) if (c !== from) c.kind.hears?.(c.p, message, c.api); }
}
/** Finds resistors that are part of a signal line, for example 330 Ω before a NeoPixel. Returns a map: node → node before the resistor. */
function resistorsInLines(circuit, carries) {
  const ends = new Map(), same = new Map(), find = k => { while (same.has(k)) k = same.get(k); return k; };
  const resistor = end => circuit.byId.get(end.split('.')[0])?.type === 'resistor';
  // A resistor between the two wires of RS485 is at the end of a long cable. It does not make one line of them.
  const pairs = new Set(circuit.parts.filter(p => parts[p.type].bus).flatMap(p => { const a = circuit.node.get(`${p.id}.a`), b = circuit.node.get(`${p.id}.b`); return [`${a} ${b}`, `${b} ${a}`]; }));
  for (const [end, k] of circuit.node) ends.set(k, [...(ends.get(k) || []), end]);
  const plain = k => ends.get(k).every(e => carries(e) || resistor(e)) && ends.get(k).some(carries);
  for (const p of circuit.parts) {
    if (p.type !== 'resistor') continue;
    const a = circuit.node.get(`${p.id}.a`), b = circuit.node.get(`${p.id}.b`);
    if (a === undefined || b === undefined || a === b || pairs.has(`${a} ${b}`) || (Number(p.props.ohms) || 220) > 4700 || !plain(a) || !plain(b)) continue;
    const [x, y] = circuit.gpioAt.has(find(b)) ? [find(a), find(b)] : [find(b), find(a)];
    if (x !== y) same.set(x, y);
  }
  return same;
}
/** At the wrong speed other bytes arrive. */
const garble = data => Buffer.from(data.map(b => (b * 7 + 128) & 255).filter((_, i) => i % 3 === 0));
