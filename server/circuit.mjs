// The circuit: finds out which voltage every pin has.
//
// Every wire joins two pins to one node. Parts add resistors, voltage sources and diodes between nodes. Then one
// linear equation per node is solved. LEDs are not linear, so their state is guessed and corrected until it fits.
import { create, parts } from '../parts/index.mjs';
import { gpioOf } from '../parts/board.mjs';

const TINY = 1e-10;       // keeps the equations solvable for pins that are connected to nothing
const CONNECTED = 1e-7;   // a pin needs a path better than 10 megaohms, or it counts as floating

export class Circuit {
  constructor({ parts: list = [], wires = [] } = {}) {
    this.parts = list.map(create);
    if (!this.parts.some(p => p.type === 'board')) this.parts.unshift(create({ id: 'board', type: 'board', x: 0, y: 0 }));
    this.byId = new Map(this.parts.map(p => [p.id, p]));
    this.board = this.parts.find(p => p.type === 'board');
    this.board.gpio = {};
    this.setWires(wires);
  }

  setWires(wires) {
    const known = end => { const [id, ...pin] = String(end).split('.'); const p = this.byId.get(id); return p && parts[p.type].pins[pin.join('.')]; };
    this.wires = wires.filter(w => known(w.from) && known(w.to));
    const parent = new Map(), root = k => { while (parent.get(k) !== k) k = parent.get(k); return k; };
    for (const p of this.parts) for (const pin of Object.keys(parts[p.type].pins)) parent.set(`${p.id}.${pin}`, `${p.id}.${pin}`);
    for (const w of this.wires) parent.set(root(w.from), root(w.to));
    const index = new Map();
    this.node = new Map();
    const ground = root(`${this.board.id}.GND.1`);
    for (const k of parent.keys()) { const r = root(k); if (r !== ground && !index.has(r)) index.set(r, index.size); this.node.set(k, r === ground ? -1 : index.get(r)); }
    this.size = index.size;
    this.gpioAt = new Map();
    for (const pin of Object.keys(parts.board.pins)) {
      const n = gpioOf(pin);
      if (n === null) continue;
      const at = this.node.get(`${this.board.id}.${pin}`);
      this.gpioAt.set(at, [...(this.gpioAt.get(at) || []), n]);
    }
  }

  /** One solution for fixed pin levels. */
  slice(levels) {
    for (const [n, level] of Object.entries(levels)) { const io = this.board.gpio[n]; io.drive = level && io.mode & 0x10 ? null : level; }   // open drain lets go of the line
    let result;
    for (let round = 0; round < 8; round++) {
      result = this.equations();
      let again = false;
      for (const p of this.parts) again = parts[p.type].after?.(this.reader(p, result), p) || again;
      if (!again) break;
    }
    return result;
  }

  equations() {
    const n = this.size, elements = [], probes = [];
    for (const p of this.parts) {
      const at = pin => { const k = this.node.get(`${p.id}.${pin}`); if (k === undefined) throw new Error(`${p.type} has no pin ${pin}`); return k; };
      parts[p.type].solve?.({
        resistor: (a, b, ohms) => elements.push({ a: at(a), b: at(b), g: 1 / Math.max(ohms, 0.001), v: 0 }),
        source: (a, b, volts, ohms) => elements.push({ a: at(a), b: at(b), g: 1 / ohms, v: volts, key: `${p.id}.${a}` }),
        diode: (name, a, b, volts, ohms) => elements.push({ a: at(a), b: at(b), g: 1 / ohms, v: volts, diode: true, on: false, key: `${p.id}:${name}` }),
        probe: pin => probes.push(at(pin))
      }, p);
    }
    let volts;
    for (let round = 0; round < 24; round++) {
      const m = Array.from({ length: n }, (_, i) => { const row = new Float64Array(n + 1); row[i] = TINY; return row; });
      for (const e of elements) {
        if (e.a === e.b || (e.diode && !e.on)) continue;
        if (e.a >= 0) { m[e.a][e.a] += e.g; m[e.a][n] += e.g * e.v; if (e.b >= 0) m[e.a][e.b] -= e.g; }
        if (e.b >= 0) { m[e.b][e.b] += e.g; m[e.b][n] -= e.g * e.v; if (e.a >= 0) m[e.b][e.a] -= e.g; }
      }
      volts = gauss(m, n);
      const v = k => k < 0 ? 0 : volts[k];
      let flip = null;
      for (const e of elements) {
        if (!e.diode) continue;
        const over = v(e.a) - v(e.b) - e.v, wrong = e.on ? over < -1e-9 : over > 1e-6;
        if (wrong && (!flip || Math.abs(over) > flip.over)) flip = { e, over: Math.abs(over) };
      }
      if (!flip) break;
      flip.e.on = !flip.e.on;   // one at a time, the worst first, so that it settles
    }
    // Is there a path to anything with a voltage? Walk from ground over all conducting elements.
    const reached = new Set([-1]);
    for (let grew = true; grew;) {
      grew = false;
      for (const e of elements) {
        if ((e.diode && !e.on) || e.g < CONNECTED) continue;
        if (reached.has(e.a) !== reached.has(e.b)) { reached.add(e.a); reached.add(e.b); grew = true; }
      }
    }
    return { volts, elements, reached };
  }

  reader(p, r) {
    const at = pin => this.node.get(`${p.id}.${pin}`), v = k => k < 0 ? 0 : r.volts[k];
    const flow = key => { const e = r.elements.find(e => e.key === key); return !e || (e.diode && !e.on) ? 0 : (v(e.a) - v(e.b) - e.v) * e.g; };
    return {
      volts: (a, b) => b === undefined ? v(at(a)) : v(at(a)) - v(at(b)),
      floating: a => !r.reached.has(at(a)),
      current: name => flow(`${p.id}:${name}`),
      sourceCurrent: pin => -flow(`${p.id}.${pin}`),
      gpio: pin => this.gpioAt.get(at(pin)) || [],
      frequency: pin => { for (const n of this.gpioAt.get(at(pin)) || []) { const io = this.board.gpio[n]; if (io?.share > 0) return io.hertz; if (io?.duty > 0) return io.frequency; } return 0; }
    };
  }

  /** The page draws slower than some pins switch. In a picture those pins count with their share of HIGH, like PWM. */
  picture() {
    const pins = Object.values(this.board.gpio);
    if (!pins.some(io => io.share !== undefined)) return;
    this.solve(true);
    for (const io of pins) this.applyMode(io);
  }

  /** Solves everything. Returns levels and millivolts for the sketch and fills part.view for the page. */
  solve(picture = false) {
    // PWM pins switch within one period. All of them start together, so the period has one section per different duty.
    const pwm = new Map(Object.entries(this.board.gpio).map(([n, io]) => [+n, picture ? io.share ?? io.duty : io.duty]).filter(([, duty]) => duty !== undefined));
    const edges = [0, ...new Set([...pwm.values()].filter(d => d > 0 && d < 1)), 1].sort((a, b) => a - b);
    const sections = edges.slice(1).map((end, i) => ({ start: edges[i], share: end - edges[i] })).sort((a, b) => a.share - b.share);
    const sums = new Map(this.parts.map(p => [p.id, {}])), pins = {}, faults = new Set();
    let last;
    for (const s of sections) {   // the longest section comes last and decides levels and relay states
      last = this.slice(Object.fromEntries([...pwm].map(([n, duty]) => [n, duty > s.start ? 1 : 0])));
      for (const p of this.parts) {
        const m = parts[p.type].measure?.(this.reader(p, last), p) || {}, sum = sums.get(p.id);
        for (const [k, v] of Object.entries(m)) sum[k] = (sum[k] || 0) + v * s.share;
      }
      const b = this.reader(this.board, last);
      for (const pin of Object.keys(parts.board.pins)) {
        const n = gpioOf(pin);
        if (n === null) continue;
        const v = b.volts(pin), floating = b.floating(pin), q = pins[n] ||= { mv: 0 };
        q.mv += v * 1000 * s.share;
        q.floating = floating;
        q.level = floating ? 2 : v > 2.4 ? 1 : v < 0.9 ? 0 : (this.lastPins?.[n]?.level === 1 ? 1 : 0);
        if (this.board.gpio[n]?.drive != null && Math.abs(b.sourceCurrent(pin)) > 0.045) faults.add(`GPIO ${n} has a short circuit. Two outputs, or an output and a power pin, are connected.`);
        if (v > 3.7 || v < -0.4) faults.add(`GPIO ${n} gets ${v.toFixed(1)} V. The ESP32 allows only 3.3 V. A real board can break.`);
      }
      if (b.sourceCurrent('3V3') > 0.9 || b.sourceCurrent('VIN') > 2) faults.add('Short circuit: a power pin is connected to GND.');
    }
    const devices = [];
    for (const p of this.parts) {
      p.view = parts[p.type].view?.(sums.get(p.id), p) || {};
      const r = this.reader(p, last);
      if (parts[p.type].device) devices.push(...parts[p.type].device(r, p));
    }
    if (!picture) this.lastPins = pins;
    this.board.levels = {};
    for (const pin of Object.keys(parts.board.pins)) {
      const n = gpioOf(pin);
      if (n !== null && this.board.gpio[n]) this.board.levels[pin] = pwm.has(n) ? 'pwm' : pins[n].floating ? 'float' : pins[n].level ? 'high' : 'low';
    }
    return { pins, devices, faults: [...faults] };
  }

  /** Changes coming from the sketch. */
  setPin(n, change) { this.board.gpio[n] = { mode: 0, output: 0, ...this.board.gpio[n], ...change }; this.applyMode(this.board.gpio[n]); }
  applyMode(io) {
    const out = (io.mode & 3) === 3;
    io.drive = out ? (io.duty !== undefined ? 0 : io.output) : null;
    if (out && io.mode & 0x10 && io.output) io.drive = null;   // open drain lets go of the line
    io.pull = out ? null : io.mode & 4 ? 'up' : io.mode & 8 ? 'down' : null;
  }
  reset() { this.board.gpio = {}; this.lastPins = null; for (const p of this.parts) p.mem = {}; }
}

function gauss(m, n) {
  for (let i = 0; i < n; i++) {
    let best = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[best][i])) best = r;
    [m[i], m[best]] = [m[best], m[i]];
    for (let r = i + 1; r < n; r++) {
      const f = m[r][i] / m[i][i];
      if (f) for (let c = i; c <= n; c++) m[r][c] -= f * m[i][c];
    }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) { let s = m[i][n]; for (let c = i + 1; c < n; c++) s -= m[i][c] * x[c]; x[i] = s / m[i][i]; }
  return x;
}
