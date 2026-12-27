import { pads, pcb, power, row, weak } from './shared.mjs';
// Displays with seven segments: single LEDs, and a module with the chip TM1637. And dots with the chip MAX7219.
const colors = { red: '#ff3b30', green: '#35d15c', blue: '#4da3ff', yellow: '#ffcf33', white: '#f4f8ff' };
const color = value => ({ label: 'Color', options: Object.keys(colors), value });
/** One digit, 60 wide and 100 high. The segments are named a to g, clockwise from the top, g is in the middle. */
const shape = { a: 'M14 6H48L41 14H21Z', b: 'M51 9V46L46 51L43 46V17Z', c: 'M51 91V54L46 49L43 54V83Z', d: 'M14 94H48L41 86H21Z', e: 'M11 91V54L16 49L19 54V83Z', f: 'M11 9V46L16 51L19 46V17Z', g: 'M18 50L23 46H39L44 50L39 54H23Z' };
const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'];
const digit = (n, x, y) => `<g transform="translate(${x} ${y}) skewX(-4)">${Object.entries(shape).map(([s, d]) => `<path d="${d}" data-seg="${n}${s}" fill="#3a2f2f"/>`).join('')}<circle cx="60" cy="92" r="5.5" data-seg="${n}dp" fill="#3a2f2f"/></g>`;
function paint(root, p, light) {   // light: { '0a': 0 to 1 }
  const c = colors[p.props.color];
  for (const e of root.querySelectorAll('[data-seg]')) { const v = light?.[e.dataset.seg] || 0; e.style.fill = v > 0.02 ? c : ''; e.style.opacity = v > 0.02 ? 0.35 + 0.65 * v : 1; }
}

const four = p => p.props.digits === '4';
const onePins = row({ a: 'a', b: 'b', c: 'c', d: 'd', e: 'e', f: 'f', g: 'g', dp: 'dp', com: 'COM' }, 'bottom', 24, 172, 27);
onePins.com.x += 6;
const fourPins = row({ a: 'a', b: 'b', c: 'c', d: 'd', e: 'e', f: 'f', g: 'g', dp: 'dp', d1: 'D1', d2: 'D2', d3: 'D3', d4: 'D4' }, 'bottom', 24, 172, 29);
export const sevenSegment = {
  type: 'seven-segment', label: 'Seven-segment display', group: 'Displays', size: p => four(p) ? [370, 180] : [264, 180], pins: p => p && four(p) ? fourPins : !p ? { ...onePins, ...fourPins } : onePins,
  props: { digits: { label: 'Digits', options: ['1', '4'], value: '1' }, common: { label: 'Common pin', options: ['cathode (−)', 'anode (+)'], value: 'cathode (−)' }, color: color('red') },
  flickers: four,
  solve(c, p) { const minus = p.props.common.startsWith('cathode'); for (const [n, com] of (four(p) ? ['d1', 'd2', 'd3', 'd4'] : ['com']).entries()) for (const s of names) c.diode(`${n}${s}`, minus ? s : com, minus ? com : s, 1.9, 15); },
  measure(c, p) { const out = {}; for (let n = 0; n < (four(p) ? 4 : 1); n++) for (const s of names) out[`${n}${s}`] = c.current(`${n}${s}`) * 1000; return out; },
  view(m) {
    const light = {};
    for (const [k, mA] of Object.entries(m)) if (mA > 0.01) light[k] = Math.round(Math.min(1, Math.sqrt(mA / 6)) * 50) / 50;
    return { light, digits: read(light), warn: Math.max(0, ...Object.values(m)) > 30 ? 'Too much current. Each segment needs a 220 Ω resistor.' : '' };
  },
  draw: p => `<rect x="3" y="3" width="${four(p) ? 364 : 258}" height="174" rx="8" fill="#1a1d20"/>${(four(p) ? [22, 104, 186, 268] : [98]).map((x, n) => digit(n, x + 14, 20)).join('')}${pads(four(p) ? fourPins : onePins)}`,
  update: (root, p) => paint(root, p, p.view.light)
};
const letters = { abcdef: '0', bc: '1', abdeg: '2', abcdg: '3', bcfg: '4', acdfg: '5', acdefg: '6', abc: '7', abcdefg: '8', abcdfg: '9', '': ' ', g: '-', abcefg: 'A', cdefg: 'b', adef: 'C', bcdeg: 'd', adefg: 'E', aefg: 'F', bcefg: 'H', def: 'L', abefg: 'P', cdef: 'u', adg: '=', cdeg: 'o', eg: 'r', ceg: 'n', defg: 't', abcf: '7', abfg: '°' };
/** What a person would read. The tests use it. */
const read = light => ['0', '1', '2', '3'].map(n => letters[names.slice(0, 7).filter(s => light[n + s] > 0.1).join('')] ?? '?').join('').trimEnd();

const tm = row({ clk: 'CLK', dio: 'DIO', vcc: 'VCC', gnd: 'GND' }, 'left', 8, 40, 28);
export const tm1637 = {
  type: 'tm1637', label: '4-digit display (TM1637)', group: 'Displays', size: [424, 164], pins: tm, props: { color: color('red') },
  solve(c, p) { c.resistor('vcc', 'gnd', p.mem.lit ? 150 : 4000); c.resistor('clk', 'vcc', 10000); c.resistor('dio', 'vcc', 10000); if (p.mem.out?.dio === 0) c.source('dio', 'gnd', 0, 60); },
  after: (c, p) => power(c, p, 2.9),
  listens: ['clk', 'dio'],
  // Like I2C, but without an address and with the lowest bit first. The start and the end are changes of DIO while CLK is HIGH.
  edge(p, pin, level, api) {
    const m = p.mem;
    if (!m.on) return;
    if (pin === 'dio') { if (api.level('clk') === 1 && !m.answering) { if (level === 0) Object.assign(m, { bits: 0, byte: 0, count: 0, open: true }); else m.open = false; } return; }
    if (!m.open) return;
    if (level === 1) { if (m.bits < 8) { m.byte |= (api.level('dio') === 1 ? 1 : 0) << m.bits; m.bits++; } else m.bits++; return; }
    if (m.bits === 8 && !m.answering) { m.answering = true; take(p, m.byte, m.count++); api.out('dio', 0); api.changed(); } else if (m.answering && m.bits > 8) { api.out('dio', null); Object.assign(m, { bits: 0, byte: 0, answering: false }); }
  },
  view(m, p) {
    const light = {}, ram = p.mem.ram || [], strong = [1, 2, 4, 10, 11, 12, 13, 14][p.mem.bright || 0] / 14;
    if (p.mem.on && p.mem.lit) for (let n = 0; n < 4; n++) for (const [i, s] of names.entries()) if (ram[n] >> i & 1) light[`${n}${s === 'dp' ? 'dp' : s}`] = 0.4 + 0.6 * strong;
    return { off: !p.mem.on, light, digits: read(light), colon: !!light['1dp'], warn: weak(p, 2.9, 'The display needs 3.3 V or 5 V.') };
  },
  draw: () => `${pcb(424, 164, '#1b2a4a')}<rect x="66" y="16" width="338" height="132" rx="4" fill="#15181a"/>${[84, 164, 252, 332].map((x, n) => digit(n, x, 32).replace('<circle cx="60" cy="92" r="5.5"', n === 1 ? '<circle cx="74" cy="32" r="6" data-seg="1dp" fill="#3a2f2f"/><circle cx="72" cy="68" r="6"' : '<circle cx="60" cy="92" r="0"')).join('')}${pads(tm)}`,
  update: (root, p) => paint(root, p, p.view.light)
};
function take(p, byte, n) {
  const m = p.mem;
  if (n === 0) {
    m.command = byte;
    if ((byte & 0xC0) === 0x40) m.fixed = !!(byte & 4);
    else if ((byte & 0xC0) === 0x80) { m.lit = !!(byte & 8); m.bright = byte & 7; }
    else if ((byte & 0xC0) === 0xC0) m.at = byte & 15;
  } else if ((m.command & 0xC0) === 0xC0) { (m.ram ||= [])[m.at] = byte; if (!m.fixed) m.at++; }
}

const mp = row({ vcc: 'VCC', gnd: 'GND', din: 'DIN', cs: 'CS', clk: 'CLK' }, 'left', 8, 40, 32), md = { x: 0, y: 40, side: 'right', label: 'DOUT' };
const modules = p => Number(p.props.modules), width = p => 80 + modules(p) * 200 + 52;
export const max7219 = {
  type: 'max7219', label: 'LED matrix 8×8 (MAX7219)', group: 'Displays', size: p => [width(p), 214], pins: p => ({ ...mp, dout: { ...md, x: (p ? width(p) : 332) - 8 } }),
  props: { modules: { label: 'Modules', options: ['1', '2', '4'], value: '1' }, color: color('red') },
  solve(c, p) { c.resistor('vcc', 'gnd', 90); if (p.mem.out?.dout != null) c.source('dout', 'gnd', p.mem.out.dout ? p.mem.volts : 0, 100); },
  after: (c, p) => power(c, p, 3),
  listens: ['din', 'cs', 'clk'], outputs: ['dout'], shiftsOut: false,
  // All modules together are one long shift register. When CS goes HIGH, every module takes the 16 bits that it has at that moment.
  edge(p, pin, level, api) {
    const m = p.mem, n = modules(p);
    if (!m.on) return;
    m.shift ||= Array(n * 16).fill(0); m.at ??= 0; m.chips ||= Array.from({ length: n }, () => ({ rows: new Uint8Array(8), decode: 0, bright: 0, limit: 7, lit: false, test: false }));
    const long = n * 16, bit = i => m.shift[((m.at - 1 - i) % long + long) % long];   // i = 0 is the newest
    if (pin === 'clk') { if (level === 1) { m.shift[m.at] = api.level('din') === 1 ? 1 : 0; m.at = (m.at + 1) % long; } else api.out('dout', bit(long - 1)); }
    if (pin === 'cs' && level === 1) {
      for (const [k, c] of m.chips.entries()) {
        let word = 0;
        for (let i = 15; i >= 0; i--) word = word << 1 | bit(k * 16 + i);
        const a = word >> 8 & 15, v = word & 255;
        if (a >= 1 && a <= 8) c.rows[a - 1] = v; else if (a === 9) c.decode = v; else if (a === 10) c.bright = v & 15; else if (a === 11) c.limit = v & 7; else if (a === 12) c.lit = !!(v & 1); else if (a === 15) c.test = !!(v & 1);
      }
      api.show();
    }
  },
  // The first module, next to DIN, is the one on the right, as on the usual row of four.
  view(m, p) {
    const chips = p.mem.on ? p.mem.chips || [] : [];
    return { off: !p.mem.on, rows: chips.map(c => Buffer.from(c.test ? Array(8).fill(255) : c.lit ? [...c.rows].map((r, i) => i <= c.limit ? r : 0) : Array(8).fill(0)).toString('hex')), bright: chips.map(c => c.test ? 15 : c.bright), warn: weak(p, 3, 'The matrix needs 5 V. Use the VIN pin.') };
  },
  draw(p) {
    const n = modules(p), out = [];
    for (let k = 0; k < n; k++) { const x0 = 70 + (n - 1 - k) * 200; out.push(`<rect x="${x0}" y="8" width="198" height="198" rx="4" fill="#111517"/>`); for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) out.push(`<circle cx="${x0 + 15 + x * 24}" cy="${23 + y * 24}" r="9.5" fill="#3a2f2f" data-dot="${k}.${y}.${x}"/>`); }
    return pcb(width(p), 214, '#24527a', false) + out.join('') + pads(this.pins(p));
  },
  update(root, p) {
    const c = colors[p.props.color];
    for (const e of root.querySelectorAll('[data-dot]')) { const [k, y, x] = e.dataset.dot.split('.').map(Number), on = parseInt((p.view.rows?.[k] || '').slice(y * 2, y * 2 + 2) || '0', 16) >> (7 - x) & 1; e.style.fill = on ? c : ''; e.style.opacity = on ? 0.55 + (p.view.bright[k] || 0) * 0.03 : 1; }
  }
};
