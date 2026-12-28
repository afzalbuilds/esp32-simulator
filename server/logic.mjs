// Digital chips: displays, shift registers, stepper drivers, sensors on a bus.
//
// circuit.mjs calculates voltages. That takes up to a millisecond, too slow for a clock line that changes 100000 times a second.
// So the sketch sends every change of such a pin with its time, and here only LOW and HIGH exist. Bytes on a bus come as bytes.
// A part file can have:
//   listens: ['clk', 'din']           these pins need every change
//   edge(p, pin, level, api)          one of them changed
//   i2c: { address(p), write(p, bytes, api), read(p, count, api) }      pins sda and scl
//   spi: { select(p, on, api), byte(p, value, api), bytes(p, data, api), answers }   pins sck, mosi, miso and cs. byte() returns what the chip sends
//                                     while the next byte arrives. bytes() is a faster way for chips that only listen.
//   uart: { baud(p), receive(p, bytes, api, baud, time) }                pins rx and tx. baud(p) is 0 when every speed is right
//   bus(p, bytes, api, baud, ago)     a message came over the two wires of RS485, at the pins a and b. Its last bit is so many milliseconds old
//   colors(p, data, api)              a chain of NeoPixels at the pin din. Returns the colors for the next one, at dout
//   tick(p, api)                      about 20 times a second
//   onInput(p, key, api)              the user changed p.input[key]
//   joins: ['r1', 'c1']               it can connect one pin of the board with another, like a keypad, or a button in a home-made one. The sketch writes to one and reads the other at once,
//                                     so every change counts, also when there are many
// The api: level(pin), out(pin, 0 | 1 | null), time (microseconds), hint(text), changed(), uart(bytes, baud), bus(bytes, baud, ago),
// pulses({ pin: [delay, LOW, HIGH, LOW ...] })   in microseconds. All pins start together, after the pulses before
import { performance } from 'node:perf_hooks';
import { gpioOf } from '../parts/board.mjs';
import { parts, pinsOf } from '../parts/index.mjs';

export class Logic {
  /** board: { send(line), level(gpio, level), changed(), hint(text), ports } */
  constructor(circuit, board) {
    this.circuit = circuit; this.board = board; this.time = 0;
    this.nets = new Map();
    this.gpio = new Map();   // GPIO number → its net
    this.chips = circuit.parts.map(p => ({ p, kind: parts[p.type], pins: pinsOf(p) })).filter(({ kind }) => kind.listens || kind.i2c || kind.spi || kind.uart || kind.bus || kind.colors || kind.tick || kind.onInput);
    // Pins that only carry a signal. A change of it cannot change any voltage elsewhere.
    const quiet = new Set(this.chips.flatMap(({ p, kind }) => [...(kind.listens || []), ...(kind.spi ? ['sck', 'mosi', 'miso', 'cs'] : []), ...(kind.i2c ? ['sda', 'scl'] : []), ...(kind.uart ? ['rx', 'tx'] : []), ...(kind.colors ? ['din', 'dout'] : []), ...(kind.quiet || [])].map(pin => `${p.id}.${pin}`)));
    const isGpio = end => end.startsWith(`${circuit.board.id}.`) && gpioOf(end.slice(circuit.board.id.length + 1)) !== null;
    this.same = resistorsInLines(circuit, end => quiet.has(end) || isGpio(end));
    const at = (p, pin) => {
      const k = this.line(circuit.node.get(`${p.id}.${pin}`));
      let net = this.nets.get(k);
      if (!net) this.nets.set(k, net = { k, ears: [], gpios: [...circuit.gpioAt].filter(([other]) => this.line(other) === k).flatMap(([, list]) => list), level: undefined, rest: undefined, g: null, c: null, pure: true });
      return net;
    };
    for (const c of this.chips) {
      const { p, kind } = c, net = c.net = {};
      for (const pin of new Set([...(kind.listens || []), ...(kind.spi ? ['sck', 'mosi', 'cs'] : [])])) if (c.pins[pin]) (net[pin] = at(p, pin)).ears.push({ c, pin });
      for (const pin of Object.keys(c.pins)) net[pin] ||= circuit.node.has(`${p.id}.${pin}`) ? at(p, pin) : null;
      c.api = p.api = {
        level: pin => net[pin]?.level, out: (pin, level) => this.out(c, pin, level), hint: text => board.hint(text), changed: () => board.changed(), show: () => board.show(),
        uart: (bytes, baud) => this.fromUart(c, bytes, baud), bus: (bytes, baud, ago = 0) => this.onBus(c, bytes, baud, ago), pulses: rows => { const all = Object.entries(rows).flatMap(([pin, times]) => (net[pin]?.gpios || []).map(n => [n, ...times].join(' '))); if (all.length) board.send(`I ${all.join(';')}`); }
      };
      Object.defineProperty(c.api, 'time', { get: () => this.time });
      p.mem.out ||= {};
    }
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
    this.answers = this.chips.some(({ kind }) => kind.spi?.answers || kind.shiftsOut);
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
    for (const { c, pin } of net.ears) { if (c.kind.spi) this.wire(c, pin, level); c.kind.edge?.(c.p, pin, level, c.api); }
  }
  out(c, pin, level) {
    if (c.p.mem.out[pin] === level) return;
    c.p.mem.out[pin] = level;
    if (this.moments) this.moment(`${c.p.id}.${pin}`, level === 1);
    const net = c.net[pin];
    if (!net) return;
    net.c = level;
    this.settle(net);
    if (net.pure && net.level !== undefined) { for (const n of net.gpios) this.board.level(n, net.level); this.board.show(); } else this.board.changed();
  }
  /** The voltages are known. Lines that nobody drives get their level from there, for example from a button or a resistor. */
  volts(circuit) {
    for (const net of this.nets.values()) {
      if (!net.ears.length) continue;
      if (net.g !== null || net.c !== null) continue;
      const v = circuit.voltsAt(net.k);
      net.rest = v === null ? undefined : v > 1.6 ? 1 : 0;
      this.settle(net);
    }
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
  /** SPI made with digitalWrite(): eight clocks are one byte. */
  wire(c, pin, level) {
    const m = c.p.mem, s = m.spi ||= { bits: 0, in: 0, out: 0 }, on = this.selected(c);
    if (pin === 'cs') { m.spi = { bits: 0, in: 0, out: c.kind.spi.select?.(c.p, level === 0, c.api) ?? 0 }; if (c.kind.spi.answers) this.out(c, 'miso', level === 0 ? m.spi.out >> 7 & 1 : null); return; }
    if (pin !== 'sck' || !on) return;
    if (level === 1) { s.in = (s.in << 1 | (c.net.mosi?.level === 1 ? 1 : 0)) & 255; if (++s.bits === 8) { s.bits = 0; s.out = c.kind.spi.byte(c.p, s.in, c.api) ?? 0; } } else if (c.kind.spi.answers) this.out(c, 'miso', s.out >> (7 - s.bits) & 1);
  }
  selected(c) { return !c.pins.cs || c.net.cs?.level === 0; }
  /** Bytes of the SPI hardware. Returns what comes back on MISO. */
  spi(sck, miso, mosi, data, wanted) {
    const clock = this.gpio.get(sck), line = this.gpio.get(mosi), back = this.gpio.get(miso), answer = wanted ? Buffer.alloc(data.length, back?.level === 1 ? 255 : 0) : null;
    if (!clock) return answer;
    let single = false;
    for (const { c, pin } of clock.ears) {
      if (!c.kind.spi) { single = true; continue; }
      if (pin !== 'sck' || !this.selected(c)) continue;
      const heard = c.net.mosi === line && line, s = c.p.mem.spi ||= { bits: 0, in: 0, out: 0 };
      if (!heard && !c.kind.spi.answers) { this.board.hint(`The data pin of the ${c.kind.label} is not connected with MOSI (GPIO ${mosi}).`); continue; }
      if (!wanted && c.kind.spi.bytes) { c.kind.spi.bytes(c.p, data, c.api); continue; }
      const talks = answer && c.kind.spi.answers && c.net.miso === back;
      for (let i = 0; i < data.length; i++) { if (talks) answer[i] = s.out; s.out = c.kind.spi.byte(c.p, heard ? data[i] : 255, c.api) ?? 0; }
    }
    if (single) for (let i = 0; i < data.length; i++) for (let b = 7; b >= 0; b--) {   // simple chips see single clocks
      if (line) { line.g = data[i] >> b & 1; this.settle(line); }
      if (answer && back) answer[i] = answer[i] & ~(1 << b) | (back.level === 1 ? 1 << b : 0);
      clock.g = 1; this.settle(clock);
      clock.g = 0; this.settle(clock);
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
    return { status: 0, data: count ? Buffer.from(found.kind.i2c.read(found.p, count, found.api, address)) : null };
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
  colors(k, data) {
    k = this.line(k);
    for (const c of this.chips) if (c.kind.colors && c.net.din.k === k && c.p.mem.on) { const rest = c.kind.colors(c.p, data, c.api); if (rest?.length && c.net.dout) this.colors(c.net.dout.k, rest); }
  }
  tick() { for (const c of this.chips) c.kind.tick?.(c.p, c.api); }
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
