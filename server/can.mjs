// The CAN bus (Espressif calls it TWAI). One frame after the other goes over the two wires CANH and CANL, and here is who may send, who confirms, and who counts an error.
// The bus works with whole frames, not with single bits: how long a frame takes is exact, with its stuff bits. The rules are those of ISO 11898-1, as every data sheet of a CAN controller tells them.
//
// A part file can have
//   can: { way: 'module', pins: { h, l, tx, rx }, on(p) }                  a transceiver: the controller of the chip reaches the bus through it
//   can: { way: 'cable', pins: { h, l } }                                  the cable to the boards in the other windows
//   can: { way: 'device', pins: { h, l }, on(p), rate(p), hears(p, frame, api) }     a whole device. It sends with api.can(frame)
//   news(p, frame, sent)                                                   in a module: this frame came or went through it
// A frame: { id, ext, rtr, dlc, data } and from the sketch also self (it wants to hear itself) and single (no second try).
//
// Lines from the sketch, or from the emulated chip:
//   t n + tx rx rate mode tec rec     controller n is on the bus. mode: n normal, a without confirmation, l only listens        t n -     it is not
//   t n > flags id dlc data           it wants to send. flags: 1 long ID, 2 asks for data (RTR), 4 single, 8 self       t n x: only the first one of them        t n X: none of them        t n r: it wants to recover from bus-off
// Lines back. tec and rec are the two error counters:
//   t n D tec rec                     sent, and somebody has confirmed it
//   t n F tec rec kind count          so many tries went wrong. kind: ack (nobody confirmed), bit (it does not hear itself), form (somebody destroyed it), lost (somebody else was more important)
//   t n N tec rec                     somebody else sent, and that went wrong
//   t n G tec rec flags id dlc data   a frame came         t n O: bus-off, 32 tries went wrong         t n R: recovered
import { performance } from 'node:perf_hooks';
import { parts } from '../parts/index.mjs';

const bitsOf = (value, count) => Array.from({ length: count }, (_, i) => Math.floor(value / 2 ** (count - 1 - i)) % 2);
/** What decides who may send: the first difference, and 0 wins. */
const rank = f => (f.ext ? [...bitsOf(Math.floor(f.id / 2 ** 18), 11), 1, 1, ...bitsOf(f.id % 2 ** 18, 18), +f.rtr] : [...bitsOf(f.id, 11), +f.rtr, 0]).join('');
/** How many bits a frame has on the wires, with the stuff bits and the three bits of rest after it. */
export function lengthOf(f) {
  const bits = [0, ...(f.ext ? [...rank(f)].map(Number).concat(0, 0) : [...rank(f)].map(Number).concat(0)), ...bitsOf(f.dlc, 4), ...(f.rtr ? [] : [...f.data].slice(0, 8).flatMap(b => bitsOf(b, 8)))];
  let crc = 0;
  for (const b of bits) crc = (crc << 1 ^ (b ^ crc >> 14 ? 0x4599 : 0)) & 0x7FFF;
  let stuffed = 0, last = -1, row = 0;
  for (const b of [...bits, ...bitsOf(crc, 15)]) { row = b === last ? row + 1 : 1; last = b; stuffed++; if (row === 5) { stuffed++; last = 1 - b; row = 1; } }   // after five equal bits comes a different one
  return stuffed + 13;
}
const kbit = rate => `${+(rate / 1000).toFixed(1)} kbit/s`, near = (a, b) => Math.abs(a / b - 1) < 0.01;
const words = f => `${(f.ext ? 1 : 0) + (f.rtr ? 2 : 0)} ${f.id} ${f.dlc} ${Buffer.from(f.data).toString('hex')}`.trim();
const passive = n => n.tec > 127 || n.rec > 127;
/** Milliseconds between two news about a frame that nobody confirms. A real controller tries it thousands of times in a second. */
const PATIENCE = 20;

const nodes = new Map(), free = new Map();   // free: from when on a bus is silent
let flying = [], timer = null;

/** Which modules, cables and devices of a board hang together. */
function layout(session) {
  const { logic, circuit } = session;
  if (session.canBus?.logic === logic) return session.canBus;
  const line = (p, pin) => logic.line(circuit.node.get(`${p.id}.${pin}`)), all = circuit.parts.filter(p => parts[p.type].can).map(p => { const { can } = parts[p.type], h = line(p, can.pins.h), l = line(p, can.pins.l), there = k => k !== undefined && logic.wired(k); return { p, can, h, l, whole: there(h) && there(l) && h !== l, some: there(h) || there(l) }; });
  const far = new Set(all.filter(a => a.can.way === 'cable' && a.whole).map(a => `${a.h}/${a.l}`));
  for (const a of all) { const own = `${a.h}/${a.l}`; a.bus = !a.whole ? null : far.has(own) ? `cable ${session.room || ''}` : `${session.number}: ${own}`; if (a.can.way === 'module') Object.assign(a, { tx: line(a.p, a.can.pins.tx), rx: line(a.p, a.can.pins.rx) }); }
  return session.canBus = { logic, all };
}
const gpio = (session, n) => n < 0 ? NaN : session.logic.line(session.circuit.nodeOf(n));
const moduleOf = n => layout(n.session).all.find(a => a.can.way === 'module' && a.tx === gpio(n.session, n.tx) && a.rx === gpio(n.session, n.rx));
/** The bus where a node is, or null. A wire between TX and RX is a bus, too, with only one node. */
function busOf(n) {
  if (n.p) return layout(n.session).all.find(a => a.p === n.p)?.bus ?? null;
  const m = moduleOf(n);
  if (m) return m.can.on(m.p) ? m.bus ?? `alone ${n.key}` : null;
  return gpio(n.session, n.tx) === gpio(n.session, n.rx) ? `alone ${n.key}` : null;
}
/** Devices are nodes as long as their board runs. */
function devices(session) {
  for (const { p, can } of layout(session).all) if (can.way === 'device') {
    const key = `${session.number}/${p.id}`, n = nodes.get(key);
    if (n) { n.p = p; n.on = can.on(p); n.rate = can.rate(p); } else nodes.set(key, { key, session, p, on: can.on(p), rate: can.rate(p), mode: 'n', tec: 0, rec: 0, want: null, queue: [] });
  }
}
const show = (n, frame, sent) => { const m = n.p ? null : moduleOf(n); if (m) { m.can.news?.(m.p, frame, sent); n.session.show(); } };
function tell(n, text) { if (n.p) return; n.session.toSketch(`t ${n.id} ${text}`); }
const count = n => `${Math.min(255, n.tec)} ${n.rec}`;

function got(n, frame) {
  n.rec = n.rec > 127 ? 119 : Math.max(0, n.rec - 1);
  if (n.p) parts[n.p.type].can.hears(n.p, frame, n.p.api); else tell(n, `G ${count(n)} ${words(frame)}`);
  show(n, frame, false);
}
function noise(n, much) { if (n.mode !== 'l') n.rec = Math.min(255, n.rec + much); tell(n, `N ${count(n)}`); }
function failed(n, kind, tries = 1) {
  const { want } = n;
  if (kind !== 'lost') { n.fails = (n.fails || 0) + tries; n.kind = kind; if (!(kind === 'ack' && passive(n))) n.tec += 8; }
  if (n.tec > 255) { n.off = true; n.want = null; n.queue = []; tell(n, 'O'); if (n.p) { setTimeout(() => { n.off = false; n.tec = n.rec = 0; }, 100).unref(); } return; }
  tell(n, `F ${count(n)} ${kind} ${tries}`);
  if (want?.single) next(n);
}
/** Two speeds on one bus: says it at a board. */
const speeds = (n, strange) => n.p || n.session.hint(strange.p ? `The part "${parts[strange.p.type].label}" talks with ${kbit(strange.rate)}, but the sketch uses ${kbit(n.rate)}. All devices on a CAN bus need the same speed.` : `The boards on this CAN bus have different speeds: ${kbit(n.rate)} here, and ${kbit(strange.rate)} at another board. All of them need the same speed.`);
/** The end of a frame, or of a try. */
function finish({ node: n, want, bus, end }) {
  const rest = 20000 / n.rate;   // the error signal, ms
  free.set(bus, end);
  if (n.want !== want || n.off) return;
  if (busOf(n) === null) { free.set(bus, end + rest); return failed(n, 'bit'); }
  const others = [...nodes.values()].filter(o => o !== n && o.on && !o.off && busOf(o) === bus), strange = others.filter(o => !near(o.rate, n.rate)), same = others.filter(o => near(o.rate, n.rate));
  // Who has another speed does not understand a single bit, and destroys the frame. With too many errors it must keep quiet.
  if (strange.some(o => o.mode !== 'l' && !passive(o))) {
    for (const o of same) noise(o, 1); for (const o of strange) noise(o, 8); free.set(bus, end + rest);
    if (n.tec > 247) for (const o of strange) { speeds(n, o); speeds(o, n); }   // now, because the driver of a real chip leaves the bus a moment later
    return failed(n, 'form');
  }
  if (n.mode !== 'a' && !same.some(o => o.mode !== 'l')) {
    free.set(bus, end + rest);
    if (!passive(n)) return failed(n, 'ack');
    want.since = end + PATIENCE;
    return failed(n, 'ack', Math.max(1, Math.round(PATIENCE / (1000 * lengthOf(want) / n.rate + rest))));
  }
  n.tec = Math.max(0, n.tec - 1); n.fails = 0; next(n);
  if (!n.p) tell(n, `D ${count(n)}`);
  show(n, want, true);
  for (const o of same) got(o, want);
  if (want.self) got(n, want);
}
function next(n) { n.want = n.queue.shift() || null; }

function put(n, frame) { n.queue.push({ ...frame, since: performance.now() }); if (!n.want) next(n); }

/** Everything that has happened until now, in its order. */
function run() {
  clearTimeout(timer); clearImmediate(timer); timer = null;
  const now = performance.now();
  for (let i = 0; i < 300; i++) {
    let first = null, at = Infinity;
    for (const f of flying) if (f.end < at) { at = f.end; first = f; }
    const waiting = [...nodes.values()].filter(n => n.want && n.on && !n.off && !flying.some(f => f.node === n)).map(n => { const bus = busOf(n) ?? `nowhere ${n.key}`; return { n, bus, start: Math.max(n.want.since, free.get(bus) || 0) }; }).filter(w => !flying.some(f => f.bus === w.bus));
    let begin = null;
    for (const w of waiting) if (w.start < at) { at = w.start; begin = w; }
    if (at === Infinity) return;
    if (at > now) { timer = at - now < 1.5 ? setImmediate(run) : setTimeout(run, Math.floor(at - now)); timer.unref(); return; }
    if (!begin) { flying = flying.filter(f => f !== first); finish(first); continue; }
    // All that wait begin at the same moment, and the lowest ID goes on.
    const all = waiting.filter(w => w.bus === begin.bus && w.start <= at).sort((a, b) => rank(a.n.want) < rank(b.n.want) ? -1 : 1), { n } = all[0];
    flying.push({ node: n, want: n.want, bus: begin.bus, end: at + 1000 * (begin.bus.startsWith('nowhere') ? 1 : lengthOf(n.want)) / n.rate });
    for (const w of all.slice(1)) failed(w.n, 'lost');
  }
  timer = setTimeout(run, 1); timer.unref();
}

/** A line of the sketch, without the "t". */
export function line(session, [id, what, ...rest]) {
  const key = `${session.number}:${id}`, n = nodes.get(key);
  if (what === '+') { const [tx, rx, rate, mode, tec, rec] = rest; nodes.set(key, { key, session, id, tx: +tx, rx: +rx, rate: +rate, mode, tec: +tec || 0, rec: +rec || 0, on: true, want: null, queue: [], since: Date.now() }); }
  else if (!n) return;
  else if (what === '-') nodes.delete(key);
  else if (what === '>') { const [flags, ident, dlc, data] = rest; put(n, { id: +ident, ext: !!(flags & 1), rtr: !!(flags & 2), single: !!(flags & 4), self: !!(flags & 8), dlc: +dlc, data: Buffer.from(data || '', 'hex') }); }
  else if (what === 'x') n.queue = [];
  else if (what === 'X') { n.queue = []; n.want = null; }
  else if (what === 'r') setTimeout(() => { if (nodes.get(key) === n) { n.off = false; n.tec = n.rec = 0; tell(n, 'R'); } }, Math.ceil(128 * 11000 / n.rate)).unref();
  run();
}
/** A device of the circuit wants to send. */
export function from(session, p, frame) { devices(session); const n = nodes.get(`${session.number}/${p.id}`); if (!n || n.off || n.queue.length > 30) return; put(n, { ext: false, rtr: false, ...frame, dlc: frame.data.length }); run(); }
/** The board has stopped, or starts again. */
export function clear(session) { for (const [key, n] of nodes) if (n.session === session) nodes.delete(key); }

/** Now and then: why does nothing go over the bus? */
export function check(session) {
  devices(session);
  const { all } = layout(session), modules = all.filter(a => a.can.way === 'module');
  for (const n of nodes.values()) {
    if (n.session !== session || n.p || Date.now() - n.since < 400) continue;
    const m = moduleOf(n), pins = `GPIO ${n.tx} (TX) and GPIO ${n.rx} (RX)`, at = k => gpio(session, k), hint = text => session.hint(text);
    if (!m) {
      if (at(n.tx) === at(n.rx)) { /* a test with one wire, without a bus */ }
      else if (!modules.length) { hint(`The sketch uses CAN at ${pins}, but the chip needs a module for the two wires of the bus. Add the part "CAN module SN65HVD230".`); continue; }
      else if (modules.some(a => a.tx === at(n.rx) && a.rx === at(n.tx))) { hint(`CTX and CRX of the CAN module are swapped. Here TX goes to TX: connect CTX with GPIO ${n.tx}, and CRX with GPIO ${n.rx}.`); continue; }
      else { hint(`The CAN module does not reach the sketch. The sketch uses ${pins}: connect CTX with GPIO ${n.tx}, and CRX with GPIO ${n.rx}.`); continue; }
    }
    if (m && !m.can.on(m.p)) { hint('The CAN module has no power, so nothing goes over the bus. It needs 3V3 and GND.'); continue; }
    if (m?.some) {
      const turned = all.find(a => a !== m && a.whole && a.h === m.l && a.l === m.h);
      if (turned) hint(`CANH and CANL are swapped between the CAN module and the part "${parts[turned.p.type].label}". Connect CANH with CANH, and CANL with CANL.`);
      else if (!m.whole) hint(m.h === m.l && m.h !== undefined ? 'CANH and CANL touch each other, so nothing goes over the CAN bus.' : 'The CAN bus needs both wires. Connect CANH with CANH, and CANL with CANL.');
    }
    const bus = busOf(n), others = bus ? [...nodes.values()].filter(o => o !== n && o.on && busOf(o) === bus) : [], strange = others.find(o => !near(o.rate, n.rate));
    if (strange && (n.fails > 3 || n.rec > 3 || strange.fails > 3)) speeds(n, strange);
    else if (n.fails > 15 && n.kind === 'ack' && others.every(o => o.mode === 'l')) hint(others.length ? 'The other boards on this CAN bus only listen (TWAI_MODE_LISTEN_ONLY), so nobody confirms the frame. At least one other board must be in TWAI_MODE_NORMAL.'
      : 'Nobody else is on the CAN bus. Every frame needs another device that confirms it, so the chip sends it again and again. Start a second board on the same bus, or switch the car on. For a test with only one board, use TWAI_MODE_NO_ACK.');
  }
}
