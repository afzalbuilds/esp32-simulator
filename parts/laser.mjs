import { bus, chip, clock, common } from './i2c-sensors.mjs';
import { moveSlider, pads, pcb, power, row, SENSORS, set, slider, text, weak } from './shared.mjs';
// The distance sensor VL53L0X measures how long light needs to come back. Its library talks for a long time with it before the first measurement: it reads
// what the factory has written into the chip, and looks for the right number of light cells. So this is a list of registers on eight pages. The numbers are
// the ones that the library and the data sheet of ST name.
const FACTORY = 7, NAME = 'VL53L0CBV0DH/1$1', bits = [...NAME.padEnd(18, '\0')].map(l => l.charCodeAt(0).toString(2).padStart(7, '0')).join('').padEnd(128, '0');
/** What the factory has written: how many light cells are good, which chip it is, and its name in letters of 7 bits. */
const factory = { 0x6B: 7 << 8, 0x24: 0xFFFFFFFF, 0x25: 0xFFFF0000, 0x02: 1 << 24, 0x7B: 33 << 24, ...Object.fromEntries([0, 1, 2, 3].map(i => [0x77 + i, parseInt(bits.slice(32 * i, 32 * i + 32), 2)])) };
const START = 0x00, SEQUENCE = 0x01, PERIOD = 0x04, WHEN = 0x0A, CLEAR = 0x0B, HIGH_LIMIT = 0x0C, LOW_LIMIT = 0x0E, READY = 0x13, RESULT = 0x14, LEAST = 0x44, POLARITY = 0x84, OWN = 0x8A, CELLS = 0xB0, REFERENCE = 0x1B6, PAGE = 0xFF, TAKES = 33;
const fresh = () => ({ [SEQUENCE]: 0xFF, [LEAST + 1]: 32, [WHEN]: 4, 0x46: 0x26, 0x50: 6, 0x52: 0x96, 0x70: 4, 0x71: 2, 0x72: 0xF1, 0xC0: 0xEE, 0xC1: 0xAA, 0xC2: 0x10, 0x191: 0x3C });
const two = (r, n) => (r[n] || 0) << 8 | (r[n + 1] || 0);
/** Less light comes back from far away. The sketch says how much it needs at least: usually 0.25, which is enough for 1.2 m, and 0.1 in the mode for long distances, enough for 2 m. */
const light = mm => 0.4 / (mm / 1000) ** 2, needs = r => two(r, LEAST) / 128, tooFar = (r, mm) => light(mm) < needs(r) * 0.98;
/** One measurement is over: its twelve bytes. */
function take(p) {
  const m = p.mem, r = m.reg, mm = p.input.mm, far = tooFar(r, mm), rate = Math.min(65535, Math.round((far ? 0.02 : light(mm)) * 128)), cells = Math.max(1, Math.min(200, light(mm) / 0.05)) * 256, seen = far ? 8190 : mm;
  [(far ? 6 : 11) << 3 | 1, 0, cells >> 8, cells & 255, 0, 0, rate >> 8, rate & 255, 0, 8, seen >> 8, seen & 255].forEach((v, i) => { r[RESULT + i] = v; });
  const when = r[WHEN] & 7, low = two(r, LOW_LIMIT) * 2, high = two(r, HIGH_LIMIT) * 2;
  if (when === 4 || when === 1 && seen < low || when === 2 && seen > high || when === 3 && (seen < low || seen > high)) m.ready = when;
}
const every = r => { const osc = two(r, 0xF8) || 1, ms = (two(r, PERIOD) * 65536 + two(r, PERIOD + 2)) / osc; return Math.max(TAKES, r.mode === 4 ? ms : 0); };
/** Looks at the time: is a measurement over? */
function look(p, now) {
  const m = p.mem;
  if (!m.reg || !m.due || now < m.due && m.due - now < 60000) return;   // much later: the board started again, and its clock too
  take(p); m.due = m.reg.mode > 1 ? now + every(m.reg) : 0;
}
const awake = p => p.mem.on && !p.mem.down;
function get(p, n, now) {
  const m = p.mem, r = m.reg, page = r.page || 0;
  if (n === PAGE) return page;
  if (page === FACTORY && n >= 0x90 && n < 0x94) return (factory[r[FACTORY << 8 | 0x94]] || 0) >>> 8 * (0x93 - n) & 255;
  if (page === FACTORY && n === 0x83) return 1;   // the number from the factory is there
  if (page) {
    const at = page << 8 | n;
    if (at !== REFERENCE && at !== REFERENCE + 1) return r[at] || 0;
    let cells = 0; for (let i = 0; i < 6; i++) for (let b = r[CELLS + i] || 0; b; b >>= 1) cells += b & 1;   // more light cells see more light
    return cells * 270 >> (at === REFERENCE ? 8 : 0) & 255;
  }
  look(p, now);
  return n === READY ? m.ready || 0 : r[n] || 0;
}
function put(p, n, v, now) {
  const m = p.mem, r = m.reg, page = r.page || 0;
  if (n === PAGE) { r.page = v; return; }
  if (page) { r[page << 8 | n] = v; return; }
  if (n === START) { r.mode = v & 7; m.due = v & 7 ? now + (r.mode > 1 || r[SEQUENCE] === 0xE8 ? TAKES : 2) : 0; r[START] = v & 0xFE; return; }   // short work of the start, or a measurement. A new start does not take the old "ready" away: only the sketch does
  if (n === CLEAR) { if (v & 1) m.ready = 0; r[CLEAR] = v; return; }
  if (n === OWN) { m.address = v & 127; return; }
  if (n !== READY) r[n] = v;
}
const pins = row({ vin: 'VIN', gnd: 'GND', scl: 'SCL', sda: 'SDA', gpio1: 'GPIO1', xshut: 'XSHUT' }, 'left', 8, 34, 24);
export const vl53l0x = {
  ...common, type: 'vl53l0x', label: 'Laser distance sensor VL53L0X (I2C)', group: SENSORS.move, size: [330, 168], pins, props: {}, input: { mm: 300 },
  solve(c, p) { bus(c, 250, 'vin'); c.resistor('xshut', 'vin', 10000); c.resistor('gpio1', 'vin', 10000); if (p.mem.out?.gpio1 === 0) c.resistor('gpio1', 'gnd', 60); },
  after(c, p) { const changed = power(c, p, 2.6, 'vin'), m = p.mem; if (m.on && !m.seen) { m.seen = true; if (c.volts('xshut', 'gnd') < 1) sleep(p); } return changed; },   // a wire from XSHUT to GND. Later, edge() hears every change
  listens: ['xshut'], outputs: ['gpio1'],
  edge(p, pin, level, api) { if (level === 0) { sleep(p); api.out('gpio1', null); } else p.mem.down = false; api.show(); },
  i2c: {
    address: p => p.mem.down ? [] : p.mem.address || 0x29,
    write(p, bytes, api) { p.mem.reg ||= fresh(); if (!bytes.length) return; let n = bytes[0]; for (const v of bytes.slice(1)) { put(p, n, v, clock(p, api)); n = n + 1 & 255; } p.mem.at = n; line(p, api); },
    read(p, count, api) { p.mem.reg ||= fresh(); return Array.from({ length: count }, () => { const n = p.mem.at || 0; p.mem.at = n + 1 & 255; return get(p, n, clock(p, api)); }); }
  },
  tick(p, api) { if (awake(p) && p.mem.reg) { look(p, clock(p, api, false)); line(p, api); } },
  view: (m, p) => ({ off: !p.mem.on, state: p.mem.down ? 'sleeps: XSHUT is LOW' : p.mem.on && tooFar(p.mem.reg || fresh(), p.input.mm) ? 'too far away' : '', warn: weak(p, 2.6, 'The sensor needs 3.3 V.') }),
  draw: () => `${pcb(330, 168, '#4a2f7d')}${chip(88, 14, 'VL53L0X')}<g data-id="thing"><rect x="0" y="50" width="12" height="44" rx="3" fill="#e9eef0" stroke="#aab4b0" stroke-width="2"/></g><path data-id="beam" d="M118 72H200" stroke="#ff8f8f" stroke-width="3" stroke-dasharray="7 5"/><rect x="96" y="60" width="20" height="24" rx="3" fill="#15191b"/>
    ${text(96, 120, '', { anchor: 'start', class: 'part-text light small', id: 'state' })}${text(312, 120, '', { anchor: 'end', class: 'part-text light strong', id: 'value' })}${slider('mm', { min: 30, max: 2200, step: 10, x: 108, y: 142, w: 194, label: 'Distance in millimeters' })}${pads(pins)}`,
  update(root, p) {
    const mm = p.input.mm, x = 122 + (mm - 30) / 2170 * 176;
    moveSlider(root, 'mm', mm); set(root, 'value', `${mm} mm`); set(root, 'state', p.view.state || 'Distance');
    root.querySelector('[data-id=thing]').setAttribute('transform', `translate(${x} 0)`); root.querySelector('[data-id=beam]').setAttribute('d', `M118 72H${x}`);
  }
};
/** XSHUT is LOW: the chip forgets everything, also its new address. */
function sleep(p) { p.mem.down = true; p.mem.reg = null; p.mem.address = 0; p.mem.ready = 0; p.mem.due = 0; }
/** GPIO1 pulls its line to LOW while a new measurement waits, or lets go of it. */
function line(p, api) { api.out('gpio1', !!p.mem.ready !== !!((p.mem.reg[POLARITY] || 0) & 0x10) ? 0 : null); }
