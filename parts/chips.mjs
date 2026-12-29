import { power, text, weak } from './shared.mjs';
// Chips with 16 legs, drawn as they are: leg 1 is at the lower left, the count goes on against the clock.
export const dip = (names, w = 292) => Object.fromEntries(names.map(([key, label], i) => [key, { x: 27 + (i < 8 ? i : 15 - i) * 34, y: i < 8 ? 126 : 6, side: i < 8 ? 'bottom' : 'top', label }]));
export const body = (pins, name) => `<path d="${Object.values(pins).map(q => `M${q.x} ${q.y}V${q.y < 60 ? 26 : 106}`).join('')}" stroke="#aab4b8" stroke-width="9"/><rect x="6" y="22" width="280" height="88" rx="5" fill="#22282b"/><path d="M6 56a10 10 0 0 1 0 20Z" fill="#0b0f11"/><circle cx="20" cy="98" r="4" fill="#59666c"/>${text(146, 72, name, { class: 'part-text light strong' })}${Object.values(pins).map(q => text(q.x, q.y < 60 ? 42 : 101, q.label, { class: 'part-text light small' })).join('')}`;
const high = v => v === 1;

/** Eight more outputs from three pins. DS goes in with each clock, and ST shows all eight at once. */
const names595 = [['q1', 'Q1'], ['q2', 'Q2'], ['q3', 'Q3'], ['q4', 'Q4'], ['q5', 'Q5'], ['q6', 'Q6'], ['q7', 'Q7'], ['gnd', 'GND'], ['q7s', 'Q7S'], ['mr', 'MR'], ['sh', 'SH'], ['st', 'ST'], ['oe', 'OE'], ['ds', 'DS'], ['q0', 'Q0'], ['vcc', 'VCC']];
const p595 = dip(names595), q595 = ['q0', 'q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7'];
const show595 = (p, api) => { const on = p.mem.on && api.level('oe') !== 1; q595.forEach((q, i) => api.out(q, on ? p.mem.latch >> i & 1 : null)); };
export const hc595 = {
  type: '74hc595', label: '74HC595 (8 more outputs)', group: 'Chips', size: [292, 132], pins: p595, props: {},
  solve(c, p) { c.resistor('vcc', 'gnd', 50000); for (const q of [...q595, 'q7s']) if (p.mem.out?.[q] != null) c.source(q, 'gnd', p.mem.out[q] ? p.mem.volts : 0, 40); },
  after: (c, p) => power(c, p, 2),
  listens: ['ds', 'sh', 'st', 'mr', 'oe'], outputs: [...q595, 'q7s'],
  edge(p, pin, level, api) {
    const m = p.mem;
    if (!m.on) return;
    if (pin === 'mr' ? level !== 1 : api.level('mr') !== 1) { m.shift = 0; api.out('q7s', 0); if (pin === 'sh' && level === 1) api.hint(api.level('mr') === undefined ? 'The MR pin of the 74HC595 is not connected. Connect it with VCC.' : 'MR of the 74HC595 is LOW, so it deletes everything. Connect it with VCC.'); }
    else if (pin === 'sh' && level === 1) { m.shift = ((m.shift || 0) << 1 | (high(api.level('ds')) ? 1 : 0)) & 255; api.out('q7s', m.shift >> 7); }
    if (pin === 'st' && level === 1) m.latch = m.shift || 0;
    if (pin === 'st' || pin === 'oe') { if (api.level('oe') === undefined) api.hint('The OE pin of the 74HC595 is not connected. Connect it with GND.'); show595(p, api); }
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, value: p.mem.latch || 0, warn: weak(p, 2, '') }),
  draw: () => body(p595, '74HC595')
};

/** Eight more inputs with three pins. PL LOW takes all eight, then every clock brings one at Q7, D7 first. */
const names165 = [['pl', 'PL'], ['cp', 'CP'], ['d4', 'D4'], ['d5', 'D5'], ['d6', 'D6'], ['d7', 'D7'], ['q7n', '/Q7'], ['gnd', 'GND'], ['q7', 'Q7'], ['ds', 'DS'], ['d0', 'D0'], ['d1', 'D1'], ['d2', 'D2'], ['d3', 'D3'], ['ce', 'CE'], ['vcc', 'VCC']];
const p165 = dip(names165), d165 = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7'];
export const hc165 = {
  type: '74hc165', label: '74HC165 (8 more inputs)', group: 'Chips', size: [292, 132], pins: p165, props: {},
  solve(c, p) { c.resistor('vcc', 'gnd', 50000); for (const q of ['q7', 'q7n']) if (p.mem.out?.[q] != null) c.source(q, 'gnd', p.mem.out[q] ? p.mem.volts : 0, 40); },
  after: (c, p) => power(c, p, 2),
  listens: ['pl', 'cp', 'ce', 'ds', ...d165], outputs: ['q7', 'q7n'], shiftsOut: true,
  edge(p, pin, level, api) {
    const m = p.mem;
    if (!m.on) return;
    if (api.level('pl') === 0) m.shift = d165.reduce((s, d, i) => s | (high(api.level(d)) ? 1 << i : 0), 0);
    else if (pin === 'cp' && level === 1 && api.level('ce') !== 1) m.shift = ((m.shift || 0) << 1 | (high(api.level('ds')) ? 1 : 0)) & 255;
    else return;
    if (pin === 'cp' && api.level('ce') === undefined) api.hint('The CE pin of the 74HC165 is not connected. Connect it with GND.');
    api.out('q7', m.shift >> 7 & 1); api.out('q7n', m.shift >> 7 & 1 ^ 1);
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 2, '') }),
  draw: () => body(p165, '74HC165')
};
