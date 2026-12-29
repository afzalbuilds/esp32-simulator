import { pads, pcb, power, row, text, weak } from './shared.mjs';
import { address, bus } from './i2c-sensors.mjs';
// The PCA9685 makes 16 PWM signals by itself, with 12 bits. The sketch only says over I2C when each one goes on and off, in steps of 1/4096. Every output has a
// resistor of 220 Ω on the board. V+ only feeds the servos: the chip itself takes VCC.
const names = Array.from({ length: 16 }, (_, i) => i), many = (key, y) => Object.fromEntries(names.map(i => [`${key}${i}`, { x: 118 + i * 24 + (i >> 2) * 10, y, side: 'bottom', label: '' }]));
const pins = { ...row({ gnd: 'GND', oe: 'OE', scl: 'SCL', sda: 'SDA', vcc: 'VCC', vplus: 'V+' }, 'left', 8, 34, 26), ...row({ supply: 'V+', ground: 'GND' }, 'top', 280, 8, 56), ...many('pwm', 132), ...many('v', 156), ...many('g', 180) };
const waves = names.map(i => `pwm${i}`);
const fresh = () => Object.assign(Array(256).fill(0), { 0: 0x11, 1: 0x04, 2: 0xE2, 3: 0xE4, 4: 0xE8, 5: 0xE0, 254: 0x1E }, Object.fromEntries(names.map(i => [9 + 4 * i, 0x10])));
/** What the outputs do now. */
function work(p, api) {
  const m = p.mem, r = m.reg, hertz = 25e6 / 4096 / (Math.max(3, r[254]) + 1), off = r[0] & 0x10 || m.halted || m.closed, was = JSON.stringify(m.waves);
  m.waves = Object.fromEntries(names.map(i => {
    const at = 6 + 4 * i, on = r[at + 1], end = r[at + 3], share = off || end & 16 ? 0 : on & 16 ? 1 : ((end << 8 | r[at + 2]) - (on << 8 | r[at]) & 4095) / 4096;
    return [`pwm${i}`, { share: r[1] & 16 && !m.closed ? 1 - share : share, hertz: share > 0 && share < 1 ? hertz : 0 }];
  }));
  if (JSON.stringify(m.waves) !== was) api?.changed();
}
const step = (p, n) => p.mem.reg[0] & 0x20 ? n === 69 || n >= 254 ? 0 : n + 1 : n;
function put(p, n, v) {
  const m = p.mem, r = m.reg, running = names.some(i => m.waves?.[`pwm${i}`].hertz);
  if (n === 0) { if (v & 16 && !(r[0] & 16) && running) { m.halted = true; r[0] |= 0x80; } if (v & 0x80 && !(v & 16)) { m.halted = false; r[0] &= 0x7F; } r[0] = r[0] & 0x80 | v & 0x7F; }
  else if (n === 254) { if (r[0] & 16) r[n] = Math.max(3, v); }   // only while the chip sleeps
  else if (n >= 6 && n < 70) { r[n] = v; m.halted = false; r[0] &= 0x7F; }
  else if (n >= 250 && n < 254) { for (const i of names) r[n - 244 + 4 * i] = v; m.halted = false; }
  else if (n < 6) r[n] = v;
}
export const pca9685 = {
  type: 'pca9685', label: 'Driver for 16 servos PCA9685 (I2C)', group: 'Motors', size: [530, 200], pins, waves,
  props: { address: address('0x40', '0x41', '0x42', '0x43', '0x44', '0x48', '0x50', '0x60') }, input: {},
  solve(c, p) {
    bus(c, 600); c.resistor('oe', 'gnd', 10000); c.resistor('ground', 'gnd', 0.004); c.resistor('supply', 'vplus', 0.004);
    for (const i of names) { c.resistor(`v${i}`, 'vplus', 0.004); c.resistor(`g${i}`, 'gnd', 0.004); }
    if (p.mem.on && p.mem.waves) for (const pin of waves) { const high = p.mem.waves[pin].share > c.moment, strong = p.mem.reg[1] & 4; if (!high || strong) c.source(pin, 'gnd', high ? p.mem.volts : 0, 240); }
  },
  after(c, p) { const changed = power(c, p, 2.3), closed = c.volts('oe', 'gnd') > 1.6, m = p.mem; m.feed = c.volts('vplus', 'gnd'); if (m.on && !m.reg) m.reg = fresh(); if (m.on && (!m.waves || closed !== !!m.closed)) { m.closed = closed; work(p); return true; } return changed; },
  measure: () => ({}),
  view: (m, p) => ({ off: !p.mem.on, busy: names.map(i => p.mem.on && p.mem.waves?.[`pwm${i}`].share || 0), warn: weak(p, 2.3, 'The PCA9685 needs 3.3 V at VCC.') || (p.mem.on && p.mem.feed > 6.5 ? `V+ gets ${p.mem.feed.toFixed(1)} V. Most servos allow only 6 V.` : '') }),
  i2c: {
    address: p => p.mem.reg?.[0] & 1 ? [Number(p.props.address), p.mem.reg[5] >> 1] : Number(p.props.address),
    write(p, bytes, api) { const m = p.mem; m.reg ||= fresh(); if (!bytes.length) return; m.at = bytes[0]; for (const v of bytes.slice(1)) { put(p, m.at, v); m.at = step(p, m.at); } if (bytes.length > 1) work(p, api); },
    read(p, count) { const m = p.mem; m.reg ||= fresh(); return Array.from({ length: count }, () => { const v = m.reg[m.at || 0]; m.at = step(p, m.at || 0); return v; }); }
  },
  draw: () => `${pcb(530, 200, '#1f5f9e')}<rect x="180" y="52" width="90" height="34" rx="4" fill="#20282b"/>${text(225, 74, 'PCA9685', { class: 'part-text light small' })}<rect x="256" y="0" width="108" height="34" rx="4" fill="#2f8f63"/>
    ${names.map(i => { const { x } = pins[`pwm${i}`]; return `${text(x, 118, i, { class: 'part-text light small' })}<rect data-id="b${i}" x="${x - 9}" y="98" width="18" height="4" rx="2" fill="#9fe3b4"/>`; }).join('')}${[['PWM', 137], ['V+', 161], ['GND', 185]].map(([name, y]) => text(106, y, name, { anchor: 'end', class: 'part-text light small' })).join('')}${pads(pins)}`,
  update(root, p) { for (const i of names) root.querySelector(`[data-id=b${i}]`).style.opacity = p.view.busy?.[i] ? 0.3 + 0.7 * p.view.busy[i] : 0; }
};
