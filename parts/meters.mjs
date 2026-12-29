import { pads, pcb, power, row, SENSORS, text, weak } from './shared.mjs';
import { address, bus, chip, clock } from './i2c-sensors.mjs';
// Chips that measure electricity: a meter for current (INA219), and an analog converter with four inputs (ADS1115). Their registers have 16 bits, the high
// byte first, and the number of the register stays the same while the sketch reads. What they measure is the average of the circuit, also for a dimmed light.
const limit = (v, least, most) => Math.max(least, Math.min(most, Math.round(v)));
const words = (address, get, put) => ({
  address,
  write(p, bytes, api) { if (bytes.length) p.mem.at = bytes[0]; if (bytes.length > 2) put(p, p.mem.at, bytes[1] << 8 | bytes[2], api); },
  read(p, count, api) { const v = get(p, p.mem.at || 0, api) & 0xFFFF; return Array.from({ length: count }, (_, i) => i > 1 ? 255 : i ? v & 255 : v >> 8); }
});

// The current flows from VIN+ to VIN− through a resistor of 0.1 Ω. The chip measures the small voltage over it, and the voltage from VIN− to GND.
const inaPins = { ...row({ vcc: 'VCC', gnd: 'GND', scl: 'SCL', sda: 'SDA' }, 'left', 8, 36, 28), ...row({ plus: 'VIN+', minus: 'VIN−' }, 'right', 282, 50, 56) };
const START = 0x399F, averages = c => c & 8 ? 2 ** (c & 7) : 1, takes = c => c & 8 ? 0.532 * averages(c) : [0.084, 0.148, 0.276, 0.532][c & 3];
/** One measurement, with the ranges of the configuration. */
function sample(p) {
  const m = p.mem, { shunt = 0, bus: volts = 0 } = p.sum || {}, most = 4000 << (m.config >> 11 & 3), mode = m.config & 7;
  if (mode & 1) m.shunt = limit(shunt * 1e5, -most, most);
  if (mode & 2) m.volts = limit(volts * 250, 0, m.config & 0x2000 ? 8000 : 4000);
  const current = Math.trunc((m.shunt || 0) * m.cal / 4096), watts = Math.trunc(Math.abs(current) * (m.volts || 0) / 5000);
  m.over = current !== limit(current, -32768, 32767) || watts > 65535; m.current = limit(current, -32768, 32767); m.watts = limit(watts, 0, 65535); m.ready = true;
}
function measured(p, api) {
  const m = p.mem, mode = m.config & 7, now = clock(p, api);
  if (!(mode & 3) || !mode) return;
  if (mode > 4) { if (now >= m.next || m.next - now > 1000) { sample(p); m.next = now + m.takes; } } else if (m.next !== null && now >= m.next) { sample(p); m.next = null; }
}
function configure(p, v, api) {
  const m = p.mem;
  if (v & 0x8000) { Object.assign(m, { cal: 0, shunt: 0, volts: 0, current: 0, watts: 0 }); v = START; }
  m.config = v; m.ready = false; m.takes = (v & 1 ? takes(v >> 3 & 15) : 0) + (v & 2 ? takes(v >> 7 & 15) : 0); m.next = clock(p, api) + m.takes;
}
export const ina219 = {
  type: 'ina219', label: 'Current meter INA219 (I2C)', group: SENSORS.more, size: [290, 150], pins: inaPins,
  props: { address: address('0x40', '0x41', '0x44', '0x45') }, input: {},
  solve(c) { bus(c, 3300); c.resistor('plus', 'minus', 0.1); },
  after: (c, p) => power(c, p, 3),
  measure: c => ({ shunt: c.volts('plus', 'minus'), bus: c.volts('minus', 'gnd'), top: c.volts('plus', 'gnd') }),
  view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 3, 'The INA219 needs 3.3 V.') || (Math.abs(m.shunt) > 0.33 ? 'More than 3.2 A. That is too much for the resistor on this board.' : m.shunt < -0.0002 ? 'The current flows from VIN− to VIN+, so the number is negative. Change the two wires.' : '') }),
  i2c: words(p => Number(p.props.address), (p, n, api) => {
    const m = p.mem; if (m.config === undefined) configure(p, 0x8000, api);
    measured(p, api);
    if (n === 3) m.ready = false;
    return n === 0 ? m.config : n === 1 ? m.shunt || 0 : n === 2 ? (m.volts || 0) << 3 | (m.ready ? 2 : 0) | (m.over ? 1 : 0) : n === 3 ? m.watts || 0 : n === 4 ? m.current || 0 : n === 5 ? m.cal : 0;
  }, (p, n, v, api) => {
    const m = p.mem; if (m.config === undefined) configure(p, 0x8000, api);
    if (n === 0) configure(p, v, api); else if (n === 5) { m.cal = v & 0xFFFE; if ((m.config & 7) > 4) sample(p); }
  }),
  draw: () => `${pcb(290, 150, '#5b2a86')}${chip(64, 14, 'INA219')}<rect x="126" y="62" width="56" height="28" rx="4" fill="#20282b"/>${text(154, 82, 'R100', { class: 'part-text light small' })}<path d="M182 68H222V50H236M126 84H114V122H222V106H236" fill="none" stroke="#c9a24a" stroke-width="4"/>${pads(inaPins)}`
};

// The ADS1115 compares two of its inputs, or one input and GND. One measurement needs 1.2 to 125 milliseconds.
const adsPins = { ...row({ vcc: 'VDD', gnd: 'GND', scl: 'SCL', sda: 'SDA', addr: 'ADDR', alrt: 'ALRT' }, 'left', 8, 36, 26), ...row({ a0: 'A0', a1: 'A1', a2: 'A2', a3: 'A3' }, 'right', 262, 36, 34) };
const pairs = [['a0', 'a1'], ['a0', 'a3'], ['a1', 'a3'], ['a2', 'a3'], ['a0'], ['a1'], ['a2'], ['a3']], ranges = [6.144, 4.096, 2.048, 1.024, 0.512, 0.256, 0.256, 0.256], rates = [8, 16, 32, 64, 128, 250, 475, 860], signed = v => v << 16 >> 16;
const fresh = () => ({ config: 0x8583, low: 0x8000, high: 0x7FFF, value: 0, next: null, alert: false, hits: 0 });
function convert(p) {
  const r = p.mem.reg, [a, b] = pairs[r.config >> 12 & 7], at = p.sum || {}, high = signed(r.high), low = signed(r.low);
  r.value = limit(((at[a] || 0) - (b ? at[b] || 0 : 0)) / ranges[r.config >> 9 & 7] * 32768, -32768, 32767);
  if (high < 0 && low >= 0) { r.alert = true; r.pulse = !(r.config & 0x100); return; }   // the pin says that a measurement is ready
  const window = r.config & 16, out = window ? r.value > high || r.value < low : r.value > high, back = window ? !out : r.value < low;
  r.hits = out ? r.hits + 1 : 0;
  if (r.hits >= [1, 2, 4, Infinity][r.config & 3]) r.alert = true; else if (back && !(r.config & 4)) r.alert = false;
}
/** Has a measurement finished since the last look? */
function finish(p, now, api) {
  const r = p.mem.reg; if (!r || r.next === null || now < r.next && r.next - now < 60000) return;
  convert(p); r.next = r.config & 0x100 ? null : now + r.takes; tell(p, api);
}
function tell(p, api) {
  const r = p.mem.reg, polar = r.config & 8 ? 1 : 0;
  if (r.alert && r.pulse) { r.alert = r.pulse = false; if ((r.config & 3) !== 3) { api.out('alrt', polar ? 0 : null); api.pulses({ alrt: [0, 8] }, polar); } return; }   // while it measures again and again, the line only gives a short sign
  const on = r.alert && (r.config & 3) !== 3;
  api.out('alrt', on === !!(r.config & 8) ? null : 0);   // open drain: it can only pull the line down
}
export const ads1115 = {
  type: 'ads1115', label: 'Analog converter ADS1115 (I2C)', group: SENSORS.more, size: [270, 188], pins: adsPins, props: {}, input: {}, outputs: ['alrt'],
  solve(c, p) { bus(c, 20000); c.resistor('addr', 'gnd', 10000); c.resistor('alrt', 'vcc', 10000); if (p.mem.out?.alrt === 0) c.resistor('alrt', 'gnd', 60); for (const a of ['a0', 'a1', 'a2', 'a3']) c.resistor(a, 'gnd', 6e6); },
  after(c, p) { const changed = power(c, p, 2); p.mem.address = c.joined('addr', 'sda') ? 0x4A : c.joined('addr', 'scl') ? 0x4B : c.volts('addr', 'gnd') > p.mem.volts / 2 ? 0x49 : 0x48; return changed; },
  measure: c => ({ a0: c.volts('a0', 'gnd'), a1: c.volts('a1', 'gnd'), a2: c.volts('a2', 'gnd'), a3: c.volts('a3', 'gnd') }),
  view(m, p) { const high = ['a0', 'a1', 'a2', 'a3'].find(a => m[a] > (p.mem.volts || 0) + 0.3 || m[a] < -0.3); return { off: !p.mem.on, warn: weak(p, 2, 'The ADS1115 needs 3.3 V.') || (high && p.mem.on ? `${high.toUpperCase()} gets ${m[high].toFixed(1)} V. The ADS1115 allows only 0 V to a little more than the voltage at VDD.` : '') }; },
  i2c: words(p => p.mem.on ? p.mem.address : [0x48, 0x49, 0x4A, 0x4B], (p, n, api) => {
    const r = p.mem.reg ||= fresh(); finish(p, clock(p, api), api);
    if ((n & 3) === 0 && r.config & 4 && r.alert) { r.alert = false; tell(p, api); }
    return [r.value, r.config & 0x7FFF | (r.next === null || !(r.config & 0x100) ? 0x8000 : 0), r.low, r.high][n & 3];
  }, (p, n, v, api) => {
    const r = p.mem.reg ||= fresh(), now = clock(p, api); finish(p, now, api);
    if ((n & 3) === 2) r.low = v; else if ((n & 3) === 3) r.high = v;
    else if ((n & 3) === 1) {
      const busy = r.next !== null && r.config & 0x100; r.config = v & 0x7FFF; r.takes = 1000 / rates[v >> 5 & 7];
      if (!(v & 0x100) || v & 0x8000 && !busy) { r.next = now + r.takes; if (signed(r.high) < 0) r.alert = false; } else if (!busy) r.next = null;
      tell(p, api);
    }
  }),
  tick(p, api) { if (p.mem.on && p.mem.reg) finish(p, clock(p, api, false), api); },
  draw: () => `${pcb(270, 188, '#1f5f9e')}<rect x="104" y="72" width="62" height="44" rx="4" fill="#20282b"/>${text(135, 99, '16 bit', { class: 'part-text light small' })}${text(135, 34, 'ADS1115', { class: 'part-text light strong' })}${pads(adsPins)}`
};
