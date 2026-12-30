// The circuit: finds out which voltage every pin has.
//
// Every wire joins two pins to one node. Parts add resistors, voltage sources and diodes between nodes. Then one
// linear equation per node is solved. LEDs are not linear, so their state is guessed and corrected until it fits.
import { carriedBy, create, parts, pinsOf } from '../parts/index.mjs';
import { highOf, levelsOf, middleOf, range } from '../parts/boards/chips.mjs';
import { boardOf } from '../parts/boards/index.mjs';
import { png } from './png.mjs';

const TINY = 1e-10;       // keeps the equations solvable for pins that are connected to nothing
const CONNECTED = 1e-7;   // a pin needs a path better than 10 megaohms, or it counts as floating

export class Circuit {
  constructor({ parts: list = [], wires = [] } = {}) {
    this.parts = list.filter(p => !p.carried).map(create);
    if (!this.parts.some(p => p.type === 'board')) this.parts.unshift(create({ id: 'board', type: 'board', x: 0, y: 0 }));
    this.byId = new Map(this.parts.map(p => [p.id, p]));
    this.board = this.parts.find(p => p.type === 'board');
    this.board.gpio = {};
    this.model = boardOf(this.board);   // which board it is, see parts/boards
    const own = pin => `${this.board.id}.${pin}`;
    this.boardPins = [...this.model.printed].map(([n, pin]) => [pin, n]);   // one pin for each GPIO
    this.fixed = this.model.twins.map(([a, b]) => ({ from: own(a), to: own(b) }));   // the wires on the board itself, for example to its slot for a memory card. The page does not draw them
    for (const p of carriedBy(this.board)) {
      if (p.carried.id === 'rgb') this.board.rgb = p;   // the light belongs to the picture of the board
      this.parts.push(p); this.byId.set(p.id, p); this.fixed.push(...Object.entries(p.carried.pins).map(([a, b]) => ({ from: `${p.id}.${a}`, to: own(b) })));
    }
    this.lit = new Set();   // LEDs that conduct
    this.setWires(wires);
  }

  setWires(wires) {
    const known = end => { const [id, ...pin] = String(end).split('.'); const p = this.byId.get(id); return p && pinsOf(p)[pin.join('.')]; };
    this.wires = [...wires.filter(w => known(w.from) && known(w.to) && !this.fixed.includes(w)), ...this.fixed];
    const parent = new Map(), root = k => { while (parent.get(k) !== k) k = parent.get(k); return k; };
    for (const p of this.parts) for (const pin of Object.keys(pinsOf(p))) parent.set(`${p.id}.${pin}`, `${p.id}.${pin}`);
    for (const w of this.wires) parent.set(root(w.from), root(w.to));
    const index = new Map();
    this.node = new Map();
    const ground = root(`${this.board.id}.${this.model.grounds[0]}`);
    for (const k of parent.keys()) { const r = root(k); if (r !== ground && !index.has(r)) index.set(r, index.size); this.node.set(k, r === ground ? -1 : index.get(r)); }
    for (const p of this.parts) if (p.dead) for (const pin of Object.keys(pinsOf(p))) { this.node.set(`${p.id}.${pin}`, index.size); index.set(p.id + index.size, index.size); }   // a broken part, see faults.mjs. The wires that meet at its pins still hold together
    this.size = index.size;
    this.gpioAt = new Map();
    for (const [pin, n] of this.boardPins) {
      const at = this.node.get(`${this.board.id}.${pin}`);
      this.gpioAt.set(at, [...(this.gpioAt.get(at) || []), n]);
    }
    this.nodeOfGpio = new Map([...this.gpioAt].flatMap(([k, list]) => list.map(n => [n, k])));
    this.waveAt = new Map(this.parts.flatMap(p => (parts[p.type].waves || []).map(pin => [this.node.get(`${p.id}.${pin}`), [p, pin]])));   // a chip that makes PWM itself, for example a driver for servos
    this.sound = new Map(this.parts.flatMap(p => Object.entries(parts[p.type].passes || {}).map(([to, from]) => [this.node.get(`${p.id}.${to}`), this.node.get(`${p.id}.${from}`)])));   // behind an amplifier, the frequency is that of its input
  }
  nodeOf(gpio) { return this.nodeOfGpio.get(gpio); }
  /** The voltage of a node in the last solution, or null when nothing holds it. */
  voltsAt(k) { const r = this.result; return !r || !r.reached.has(k) ? null : k < 0 ? 0 : r.volts[k]; }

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
        diode: (name, a, b, volts, ohms) => { const key = `${p.id}:${name}`; elements.push({ a: at(a), b: at(b), g: 1 / ohms, v: volts, diode: true, on: this.lit.has(key), key }); },
        probe: pin => probes.push(at(pin)),
        moment: this.moment ?? 0.5   // where we are in one period of PWM, from 0 to 1. For chips that make PWM
      }, p);
    }
    let volts;
    for (let round = 0; round < 24 + 2 * elements.filter(e => e.diode).length; round++) {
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
    this.lit = new Set(elements.filter(e => e.on).map(e => e.key));   // the next calculation starts with them, so it needs fewer rounds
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
      high: highOf(this.model.chip),      // what a pin of this board gives and allows
      gpio: (pin, resistors) => this.gpioAt.get(at(pin)) || (resistors ? this.behindResistors(at(pin), r) : []),
      joined: (a, b) => at(a) === at(b),
      pullUp: pin => 1 / r.elements.reduce((sum, e) => !e.diode && !e.v && e.g < 1 && e.a !== e.b && (e.a === at(pin) ? v(e.b) : e.b === at(pin) ? v(e.a) : 0) > 2.5 ? sum + e.g : sum, 0),   // ohms to a plus pin
      frequency: pin => this.signal(at(pin)).hertz,
      tone: pin => this.signal(at(pin)).hertz || this.behindResistors(at(pin), r).map(n => this.board.gpio[n]).map(io => io?.share > 0 ? io.hertz : io?.duty > 0 ? io.frequency : 0).find(Boolean) || 0,   // also through a resistor
      pulse: pin => { const s = this.signal(at(pin)); return s.hertz ? s.share / s.hertz * 1e6 : 0; }   // microseconds that a PWM pin is HIGH
    };
  }

  /** The current that would flow into a pin whose protection holds it at `limit` volts. The pull-ups of a 5 V display give less than this pin can take. */
  push(k, limit, r) {
    const v = n => n < 0 ? 0 : r.volts[n];
    return Math.abs(r.elements.reduce((sum, e) => e.a === e.b || (e.diode && !e.on) ? sum : e.a === k ? sum + (v(e.b) + e.v - limit) * e.g : e.b === k ? sum + (v(e.a) - e.v - limit) * e.g : sum, 0));
  }
  /** Does a pin lead directly to GND, to a power pin or to another output? Closed buttons and relays count as wires. */
  shorted(pin, r) {
    const own = `${this.board.id}.${pin}`, seen = new Set([this.node.get(own)]);
    for (const at of seen) for (const e of r.elements) if (!e.diode && !e.v && e.g >= 1) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) if (a === at) seen.add(b);
    return seen.has(-1) || r.elements.some(e => e.key && e.key !== own && !e.diode && e.g > 0.001 && (seen.has(e.a) || seen.has(e.b)));
  }
  /** What a pin of the board sends to this node, when it switches fast. */
  signal(k) {
    for (const n of this.gpioAt.get(this.sound.get(k) ?? k) || []) { const io = this.board.gpio[n]; if (io?.share > 0) return { share: io.share, hertz: io.hertz }; if (io?.duty > 0) return { share: io.duty, hertz: io.frequency }; }
    const [p, pin] = this.waveAt.get(this.sound.get(k) ?? k) || [];
    return p?.mem.on && p.mem.waves?.[pin] || { share: 0, hertz: 0 };
  }
  /** Pins of the board that are connected through resistors, as in a voltage divider. */
  behindResistors(k, r) {
    const seen = new Set([k]), rails = new Set([-1, ...r.elements.filter(e => !e.diode && e.g > 1 && (e.v || e.a === -1 || e.b === -1)).flatMap(e => [e.a, e.b])]);   // the plus and minus pins of the board
    for (const at of seen) for (const e of r.elements) if (!e.diode && !e.v && e.g < 1 && e.g > 1e-6) for (const [a, b] of [[e.a, e.b], [e.b, e.a]]) if (a === at && !rails.has(b)) seen.add(b);
    return [...seen].flatMap(n => this.gpioAt.get(n) || []);
  }

  /** The page draws slower than some pins switch. In a picture those pins count with their share of HIGH, like PWM.
   *  A display with several digits changes many pins together. For it, logic.mjs knows every state and how long it was. */
  picture(logic) {
    const pins = Object.values(this.board.gpio), moments = logic?.picture();
    if (!moments && !pins.some(io => io.share !== undefined)) return this.paint();
    this.solve(true, moments && { list: moments, recall: mask => logic.recall(mask), now: logic.mask });
    for (const io of pins) this.applyMode(io);
  }
  /** A pin switches fast: its share of HIGH, and how often. This stays until a picture has shown it, also when the end comes earlier. So a short flash is always seen. */
  setShare(n, share, hertz) { this.setPin(n, { share, hertz, seen: false, over: false }); }
  /** false: the share still waits for its picture. */
  endShare(n) { const io = this.board.gpio[n]; if (io?.share !== undefined && !io.seen) { io.over = true; return false; } this.setPin(n, { share: undefined }); return true; }
  /** true: a share ended with this picture. */
  pictureTaken() { let ended = false; for (const io of Object.values(this.board.gpio)) { io.seen = true; if (io.over) { io.over = false; io.share = undefined; ended = true; } } return ended; }
  /** Displays draw their own memory. That does not need a new calculation. */
  paint() { for (const p of this.parts) if (p.sum && parts[p.type].view) p.view = this.look(p); }
  /** What a part shows in the page. The parts say "Use the VIN pin", and some boards have another name for the pin with 5 V. */
  look(p) {
    const view = parts[p.type].view?.(p.sum, p, { png }) || {}, [five] = this.model.plus5;
    return five === 'VIN' || !view.warn ? view : { ...view, warn: view.warn.replace('Use the VIN pin.', five ? `Use the ${five} pin.` : 'Use a power supply.') };
  }

  /** Adds what the parts measure to `sums`. PWM pins switch within one period. All of them start together, so the period has one
   *  section per different duty. The longest one comes last and decides levels and relay states. */
  average(picture, sums, weight, see) {
    const pwm = new Map(Object.entries(this.board.gpio).map(([n, io]) => [+n, picture ? io.share ?? io.duty : io.duty]).filter(([, duty]) => duty !== undefined));
    const own = this.parts.flatMap(p => parts[p.type].waves && p.mem.on ? Object.values(p.mem.waves || {}).map(w => w.share) : []);
    const edges = [0, ...new Set([...pwm.values(), ...own].filter(d => d > 0 && d < 1)), 1].sort((a, b) => a - b);
    const sections = edges.slice(1).map((end, i) => ({ start: edges[i], share: end - edges[i] })).sort((a, b) => a.share - b.share);
    let last;
    for (const s of sections) {
      this.moment = s.start;
      last = this.slice(Object.fromEntries([...pwm].map(([n, duty]) => [n, duty > s.start ? 1 : 0])));
      for (const p of this.parts) {
        const m = parts[p.type].measure?.(this.reader(p, last), p) || {}, sum = sums.get(p.id);
        for (const [k, v] of Object.entries(m)) sum[k] = (sum[k] || 0) + v * s.share * weight;
      }
      see?.(last, s.share);
    }
    this.moment = 0.5;
    return { last, pwm };
  }

  /** Solves everything. Returns levels and millivolts for the sketch and fills part.view for the page. */
  solve(picture = false, moments = null) {
    const sums = new Map(this.parts.map(p => [p.id, {}])), pins = {}, faults = new Set(), { chip } = this.model, high = highOf(chip), [low, up] = levelsOf(chip), mA = chip.mA ?? 40, analog = new Set(range(chip.adc1));
    if (moments) {
      for (const [mask, share] of moments.list) {
        if (mask === moments.now) continue;
        moments.recall(mask);
        this.average(true, sums, share);
      }
      moments.recall(moments.now);
    }
    const { last, pwm } = this.average(picture, sums, moments ? moments.list.find(([mask]) => mask === moments.now)?.[1] || 0 : 1, (result, share) => {
      const b = this.reader(this.board, result), five = chip.ratio && b.volts(this.model.plus5[0]), scale = five > 3 ? high / five : 1;   // ratio: analogRead() compares with the 5 V of the board. When many lights make these weaker, a knob between 5 V and GND still gives the same number
      for (const [pin, n] of this.boardPins) {
        const v = b.volts(pin), floating = b.floating(pin), q = pins[n] ||= { mv: 0 };
        q.mv += v * scale * 1000 * share;
        q.floating = floating;
        if (v > 2.9 && v < up && !floating && this.board.gpio[n]?.drive === null && !analog.has(n)) faults.add(`GPIO ${n} gets ${v.toFixed(1)} V. The ${chip.name} reads HIGH for sure only from ${up} V on. A real board may read it or not, and here it does not count as HIGH. Use a level shifter from 3.3 V to 5 V, or connect the wire with an analog pin and use analogRead().`);
        q.level = floating ? 2 : v > up ? 1 : v < low ? 0 : (this.lastPins?.[n]?.level === 1 ? 1 : 0);
        if (this.board.gpio[n]?.drive != null && Math.abs(b.sourceCurrent(pin)) > mA * 1.125e-3) faults.add(this.shorted(pin, result) ? `GPIO ${n} has a short circuit. It is connected directly to GND, to a power pin or to another output.`
          : `GPIO ${n} has to carry too much current. A pin can carry about ${mA} mA, and a real board can break. An LED needs a ${mA < 10 && high > 4 ? 'large resistor here, 560 ohms or more' : 'resistor'}. A motor or a pump needs a power supply of its own, and a relay, a transistor or a driver.`);
        if ((v > high + 0.4 || v < -0.4) && this.push(this.node.get(`${this.board.id}.${pin}`), v > 0 ? high + 0.3 : -0.3, result) > 0.00035) faults.add(`GPIO ${n} gets ${v.toFixed(1)} V. The ${chip.name} allows only ${high} V. A real board can break.`);
      }
      if (this.model.plus3.some(pin => b.sourceCurrent(pin) > 0.9) || this.model.plus5.some(pin => b.sourceCurrent(pin) > 2)) faults.add('Short circuit: a power pin is connected to GND.');
    });
    const devices = [];
    for (const p of this.parts) {
      p.sum = sums.get(p.id);
      p.view = this.look(p);
      if (parts[p.type].device) devices.push(...parts[p.type].device(this.reader(p, last), p));
    }
    if (!picture) this.lastPins = pins;
    this.result = last;
    this.board.levels = {};
    for (const [pin, n] of Object.entries(this.model.gpio)) if (n !== null && this.board.gpio[n]) this.board.levels[pin] = pwm.has(n) ? 'pwm' : pins[n].floating ? 'float' : pins[n].level ? 'high' : 'low';
    return { pins, devices, faults: [...faults] };
  }

  /** The voltages while no pin of the board and no chip drives a line: only pull-ups, buttons and the supply are left. */
  atRest() {
    const { gpio } = this.board, mem = this.parts.map(p => p.mem), { lit } = this;
    this.board.gpio = {};
    this.parts.forEach(p => { p.mem = { ...p.mem, out: {} }; });
    const r = this.slice({});
    this.parts.forEach((p, i) => { p.mem = mem[i]; });
    this.board.gpio = gpio; this.lit = lit;
    return k => !r.reached.has(k) ? undefined : (k < 0 ? 0 : r.volts[k]) > middleOf(this.model.chip) ? 1 : 0;
  }

  /** Changes coming from the sketch. */
  setPin(n, change) { this.board.gpio[n] = { mode: 0, output: 0, ...this.board.gpio[n], ...change }; this.applyMode(this.board.gpio[n]); }
  applyMode(io) {
    if (io.volts !== undefined) { io.drive = io.pull = null; return; }   // dacWrite()
    const out = (io.mode & 3) === 3;
    io.drive = out ? (io.duty !== undefined ? 0 : io.output) : null;
    if (out && io.mode & 0x10 && io.output) io.drive = null;   // open drain lets go of the line
    io.pull = out ? null : io.mode & 4 ? 'up' : io.mode & 8 ? 'down' : null;
  }
  /** One change of a pin that a chip listens to. This must be fast. */
  setLevel(n, level) { const io = this.board.gpio[n] ||= { mode: 0, output: 0 }; io.output = level; io.duty = io.share = undefined; this.applyMode(io); }
  /** power: the parts lose their memory. After the EN button, a display still shows its old picture. But a board can have a display that restarts with it. */
  reset(power = true) { this.board.gpio = {}; this.board.lights = ''; this.lastPins = null; for (const p of this.parts) if (power || p.carried?.resets) p.mem = {}; }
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
