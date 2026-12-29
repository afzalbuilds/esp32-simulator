import { moveSlider, pads, pcb, power, round, row, SENSORS, set, slider, text, weak } from './shared.mjs';
import { lux } from './sensors.mjs';
// Sensors on the I2C bus. Each one is a list of numbered memory places ("registers"). The sketch writes the number first, and then reads.
const pins = row({ vcc: 'VCC', gnd: 'GND', scl: 'SCL', sda: 'SDA' }, 'left', 8, 36, 28);
export const address = (...options) => ({ label: 'Address', options, value: options[0] });
/** Milliseconds for a chip that needs time for a measurement. An emulated board has its own clock, and tells it with every message on the I2C bus. Between two messages we have only the clock of the computer. */
export function clock(p, api, message = true) {
  if (!api.exact) return Date.now();
  if (message || !p.mem.clock) p.mem.clock = { chip: api.time / 1000, here: Date.now() };
  return p.mem.clock.chip + (message ? 0 : Date.now() - p.mem.clock.here);
}
export const bus = (c, ohms, plus = 'vcc') => { c.resistor(plus, 'gnd', ohms); c.resistor('sda', plus, 10000); c.resistor('scl', plus, 10000); };
export const common = { group: SENSORS.more, pins, measure: () => ({}), after: (c, p) => power(c, p, 2.7), view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 2.7, 'The sensor needs 3.3 V.') }) };
/** A chip with registers. get(p, n, i) reads one, i counts from 0 in one reading. put(p, n, value) writes one. */
export const registers = (get, put) => ({
  address: p => Number(p.props.address),
  write(p, bytes, api) { if (bytes.length) p.mem.at = bytes[0]; for (const b of bytes.slice(1)) { put(p, p.mem.at, b, api); p.mem.at = (p.mem.at + 1) & 255; } },
  read: (p, count) => Array.from({ length: count }, (_, i) => { const v = get(p, p.mem.at || 0, i); p.mem.at = ((p.mem.at || 0) + 1) & 255; return v & 255; })
});
export const chip = (x, y, name) => `<rect x="${x}" y="${y}" width="26" height="26" rx="3" fill="#c9d0d2"/><circle cx="${x + 13}" cy="${y + 13}" r="3" fill="#22282b"/>${text(x + 34, y + 18, name, { anchor: 'start', class: 'part-text light strong' })}`;

/** The BME280 gives raw numbers, and the library calculates with constants from the chip. These constants are chosen so that the way back is short. */
const t1 = 27504, t2 = 26435, p1 = 36477, h2 = 370;
const calibration = { 0x88: t1 & 255, 0x89: t1 >> 8, 0x8A: t2 & 255, 0x8B: t2 >> 8, 0x8E: p1 & 255, 0x8F: p1 >> 8, 0xE1: h2 & 255, 0xE2: h2 >> 8 };
const measure = p => {
  const t = Math.round((p.input.celsius * 5120 / t2 + t1 / 1024) * 16384), pa = Math.round(1048576 - p.input.pressure * 100 * p1 / 6250), h = Math.round(p.input.humidity * 65536 / h2);
  p.mem.raw = [pa >> 12, pa >> 4, pa << 4, t >> 12, t >> 4, t << 4, h >> 8, h];
};
export const bme280 = {
  ...common, type: 'bme280', label: 'BME280 weather sensor (I2C)', group: SENSORS.air, size: [310, 180],
  props: { address: address('0x76', '0x77'), chip: { label: 'Chip', options: ['BME280', 'BMP280'], value: 'BME280' } }, input: { celsius: 22, humidity: 48, pressure: 1013 },
  solve: c => bus(c, 5000),
  i2c: registers((p, n, i) => {
    const m = p.mem.reg ||= { 0xF4: 0 };
    if (n === 0xD0) return p.props.chip === 'BMP280' ? 0x58 : 0x60;
    if (n in calibration) return calibration[n];
    if (n < 0xF7 || n > 0xFE) return m[n] || 0;
    if ((i === 0 || n === 0xF7) && (m[0xF4] & 3) === 3) measure(p);   // in the mode "normal" it measures all the time, and all values of one reading belong together
    return (p.mem.raw || [0x80, 0, 0, 0x80, 0, 0, 0x80, 0])[n - 0xF7];
  }, (p, n, v) => { const m = p.mem.reg ||= {}; if (n === 0xE0 && v === 0xB6) { p.mem.reg = { 0xF4: 0 }; p.mem.raw = null; } else m[n] = v; if (n === 0xF4 && (v & 3) % 3) { measure(p); m[n] = v & 0xFC; } }),   // the mode "forced": one time
  draw: () => `${pcb(310, 180, '#5b2a86')}${chip(66, 14, 'BME280')}${text(66, 66, 'Temperature', { anchor: 'start', class: 'part-text light small' })}${text(292, 66, '', { anchor: 'end', class: 'part-text light strong', id: 't' })}${slider('celsius', { min: -40, max: 85, step: 0.5, x: 78, y: 80, w: 202, label: 'Temperature in degrees Celsius' })}
    ${text(66, 106, 'Humidity', { anchor: 'start', class: 'part-text light small' })}${text(292, 106, '', { anchor: 'end', class: 'part-text light strong', id: 'h' })}${slider('humidity', { min: 0, max: 100, x: 78, y: 120, w: 202, label: 'Humidity in percent' })}
    ${text(66, 146, 'Air pressure', { anchor: 'start', class: 'part-text light small' })}${text(292, 146, '', { anchor: 'end', class: 'part-text light strong', id: 'p' })}${slider('pressure', { min: 300, max: 1100, x: 78, y: 160, w: 202, label: 'Air pressure in hectopascal' })}${pads(pins)}`,
  update(root, p) { for (const k of ['celsius', 'humidity', 'pressure']) moveSlider(root, k, p.input[k]); set(root, 't', `${Number(p.input.celsius).toFixed(1)} °C`); set(root, 'h', p.props.chip === 'BMP280' ? 'not measured' : `${p.input.humidity} %`); set(root, 'p', `${p.input.pressure} hPa`); }
};

export const bh1750 = {
  ...common, type: 'bh1750', label: 'BH1750 light sensor (I2C)', size: [250, 150], props: { address: address('0x23', '0x5C') }, input: { light: 60 },
  solve: c => bus(c, 20000),
  i2c: {
    address: p => Number(p.props.address),
    write(p, bytes) { for (const b of bytes) if (b < 2) p.mem.awake = b === 1; else if (b >= 0x10 && b < 0x24) { p.mem.awake = true; p.mem.mode = b; } else if (b >> 3 === 8) p.mem.time = (p.mem.time || 69) & 31 | (b & 7) << 5; else if (b >> 5 === 3) p.mem.time = (p.mem.time || 69) & 0xE0 | b & 31; },
    read(p, count) { const v = p.mem.awake ? Math.min(65535, Math.round(lux(p.input.light) * 1.2 * (p.mem.time || 69) / 69 * ((p.mem.mode & 3) === 1 ? 2 : 1))) : 0; return Array.from({ length: count }, (_, i) => i === 0 ? v >> 8 : i === 1 ? v & 255 : 255); }
  },
  draw: () => `${pcb(250, 150, '#1f5f9e')}${chip(66, 16, 'BH1750')}<g data-id="sun"><circle cx="214" cy="32" r="13" fill="#ffd24a"/></g>${text(66, 86, 'Light', { anchor: 'start', class: 'part-text light small' })}${text(234, 86, '', { anchor: 'end', class: 'part-text light strong', id: 'value' })}${slider('light', { min: 0, max: 100, x: 78, y: 108, w: 146, label: 'Light' })}${pads(pins)}`,
  update(root, p) { moveSlider(root, 'light', p.input.light); const l = lux(p.input.light); set(root, 'value', `${l < 10 ? round(l, 1) : Math.round(l)} lux`); root.querySelector('[data-id=sun]').style.opacity = 0.2 + p.input.light / 125; }
};

/** Gravity gives 1 g. Its direction depends on how the board lies. The gyroscope shows how fast that changes. */
const rad = Math.PI / 180;
export const mpu6050 = {
  ...common, type: 'mpu6050', label: 'MPU-6050 motion sensor (I2C)', group: SENSORS.move, size: [310, 180], props: { address: address('0x68', '0x69') }, input: { pitch: 0, roll: 0 },
  solve: c => bus(c, 900),
  i2c: registers((p, n, i) => {
    const m = p.mem.reg ||= { 0x6B: 0x40 };
    if (n === 0x75) return 0x68;
    if (n < 0x3B || n > 0x48) return m[n] || 0;
    if (m[0x6B] & 0x40) return 0;   // asleep, until the sketch writes 0 to register 0x6B
    if (i === 0 || n === 0x3B) {   // the values of one reading belong together, also when it begins with the gyroscope
      const a = 16384 >> ((m[0x1C] || 0) >> 3 & 3), g = 131 / (1 << ((m[0x1B] || 0) >> 3 & 3)), pitch = p.input.pitch * rad, roll = p.input.roll * rad, turn = p.mem.turn || [0, 0], shake = () => Math.random() * 40 - 20;
      const values = [-Math.sin(pitch) * a + shake(), Math.sin(roll) * Math.cos(pitch) * a + shake(), Math.cos(roll) * Math.cos(pitch) * a + shake(), (25 - 36.53) * 340, turn[1] * g + shake() / 4, turn[0] * g + shake() / 4, shake() / 4];
      p.mem.raw = values.flatMap(v => { const i = Math.max(-32768, Math.min(32767, Math.round(v))) & 65535; return [i >> 8, i & 255]; });
    }
    return p.mem.raw[n - 0x3B];
  }, (p, n, v) => { p.mem.reg ||= { 0x6B: 0x40 }; if (n === 0x6B && v & 0x80) p.mem.reg = { 0x6B: 0x40 }; else p.mem.reg[n] = v; }),
  tick(p) { const m = p.mem, now = [p.input.pitch, p.input.roll], t = Date.now(); if (m.then) m.turn = now.map((v, i) => (v - m.then[i]) / Math.max(0.02, (t - m.at0) / 1000)); m.then = now; m.at0 = t; },
  draw: () => `${pcb(310, 180, '#1f5f9e')}${chip(66, 14, 'MPU-6050')}<g transform="translate(262 52)"><rect data-id="plate" x="-26" y="-16" width="52" height="32" rx="4" fill="#9fc4ef" stroke="#fff" stroke-width="2"/></g>
    ${text(66, 98, 'Tip forward or back', { anchor: 'start', class: 'part-text light small' })}${text(292, 98, '', { anchor: 'end', class: 'part-text light strong', id: 'pitch' })}${slider('pitch', { min: -90, max: 90, x: 78, y: 112, w: 202, label: 'Tip forward or back, in degrees' })}
    ${text(66, 142, 'Tip to the side', { anchor: 'start', class: 'part-text light small' })}${text(292, 142, '', { anchor: 'end', class: 'part-text light strong', id: 'roll' })}${slider('roll', { min: -90, max: 90, x: 78, y: 156, w: 202, label: 'Tip to the side, in degrees' })}${pads(pins)}`,
  update(root, p) { for (const k of ['pitch', 'roll']) { moveSlider(root, k, p.input[k]); set(root, k, `${p.input[k]}°`); } root.querySelector('[data-id=plate]').style.transform = `perspective(140px) rotateX(${p.input.pitch * 0.8}deg) rotateY(${p.input.roll * 0.8}deg)`; }
};

/** A clock with its own battery: it goes on while the board has no power. p.kept stays when everything else is forgotten. */
const bcd = v => Math.floor(v / 10) << 4 | v % 10, from = b => (b >> 4) * 10 + (b & 15);
export const ds3231 = {
  ...common, type: 'ds3231', label: 'DS3231 clock (I2C)', size: [250, 150], props: { address: address('0x68') },
  solve: c => bus(c, 10000),
  after: (c, p) => power(c, p, 2.3),
  i2c: registers((p, n) => {
    const k = p.kept ||= { shift: 0 };
    if (n === 0 || !p.mem.time) { const d = new Date(Date.now() + k.shift - (k.zone ?? new Date().getTimezoneOffset()) * 60000); p.mem.time = [d.getUTCSeconds(), d.getUTCMinutes(), d.getUTCHours(), d.getUTCDay() + 1, d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear() % 100].map(bcd); }
    return n < 7 ? p.mem.time[n] : n === 0x11 ? 25 : n === 0x12 ? 0x40 : (k.reg ||= { 0x0E: 0x1C, 0x0F: 0x08 })[n] || 0;
  }, (p, n, v) => {
    const k = p.kept ||= { shift: 0 };
    if (n > 6) { (k.reg ||= { 0x0E: 0x1C, 0x0F: 0x08 })[n] = v; return; }
    (p.mem.write ||= [])[n] = v;
    if (n === 6 && p.mem.write.length === 7) { const w = p.mem.write, h = w[2] & 0x40 ? from(w[2] & 31) % 12 + (w[2] & 32 ? 12 : 0) : from(w[2] & 63); k.zone = 0; k.shift = Date.UTC(2000 + from(w[6]), from(w[5] & 31) - 1, from(w[4]), h, from(w[1]), from(w[0])) - Date.now(); p.mem.write = null; }
  }),
  tick(p, api) { const s = Math.floor(Date.now() / 1000); if (p.mem.on && p.mem.second !== s) { p.mem.second = s; api.show(); } },
  view: (m, p) => ({ off: !p.mem.on, time: new Date(Date.now() + (p.kept?.shift || 0) - (p.kept?.zone ?? new Date().getTimezoneOffset()) * 60000).toISOString().slice(0, 19).replace('T', ' '), warn: weak(p, 2.3, '') }),
  draw: () => `${pcb(250, 150, '#1f5f9e')}${chip(66, 16, 'DS3231')}<circle cx="206" cy="42" r="26" fill="#cfd6d8" stroke="#8f9a9e" stroke-width="3"/>${text(206, 47, '+3 V', { class: 'part-text small' })}${text(152, 100, '', { class: 'part-text light strong', id: 'date' })}${text(152, 126, '', { class: 'part-text light strong', id: 'time' })}${pads(pins)}`,
  update(root, p) { const [date = '', time = ''] = (p.view.time || '').split(' '); set(root, 'date', date); set(root, 'time', time); }
};

/** The older clock. Its chip needs 5 V: below 1.25 times the voltage of its battery (3 V) it does not answer. A new one stands still (bit CH) until
 *  somebody sets the time. p.kept: ms is the time in a clock that stands still, shift the difference to the clock of this computer, ram the 56 bytes for the sketch. */
const five = row({ sq: 'SQ', scl: 'SCL', sda: 'SDA', vcc: 'VCC', gnd: 'GND' }, 'left', 8, 34, 24), LEAST = 3.75;
const inside = p => p.kept ||= { ms: Date.UTC(2000, 0, 1), halt: true, shift: 0, day: 5, twelve: false, control: 3, ram: Array(56).fill(0) };
const clockNow = k => k.halt ? k.ms : Date.now() + k.shift;
const seven = k => {   // its first seven registers
  const d = new Date(clockNow(k)), h = d.getUTCHours();
  return [bcd(d.getUTCSeconds()) | (k.halt ? 0x80 : 0), bcd(d.getUTCMinutes()), k.twelve ? 0x40 | (h > 11 ? 0x20 : 0) | bcd(h % 12 || 12) : bcd(h), (Math.floor(d / 864e5) + k.day) % 7 + 1, bcd(d.getUTCDate()), bcd(d.getUTCMonth() + 1), bcd(d.getUTCFullYear() % 100)];
};
const wave = k => k.control & 0x10 ? k.control & 3 ? 1 : k.halt || clockNow(k) % 1000 >= 500 ? 1 : 0 : k.control >> 7;   // the seconds change when the wave falls
export const ds1307 = {
  ...common, type: 'ds1307', label: 'DS1307 clock, 5 V (I2C)', size: [250, 150], pins: five, props: {},
  solve(c, p) { c.resistor('vcc', 'gnd', 3300); for (const pin of ['sda', 'scl']) c.resistor(pin, 'vcc', 4700); if (!p.mem.sq) c.resistor('sq', 'gnd', 60); },
  after: (c, p) => power(c, p, LEAST),
  i2c: {
    address: () => 0x68,
    write(p, bytes, api) {
      const k = inside(p); if (!bytes.length) return;
      let at = bytes[0] & 63; const now = seven(k), ms = clockNow(k) % 1000; let time = false, seconds = false;
      for (const b of bytes.slice(1)) { if (at < 7) { now[at] = b; time = true; seconds ||= !at; } else if (at === 7) k.control = b & 0x93; else k.ram[at - 8] = b; at = (at + 1) & 63; }
      p.mem.at = at;
      if (time) {
        const h = now[2]; k.twelve = !!(h & 0x40); k.halt = !!(now[0] & 0x80);
        k.ms = Date.UTC(2000 + from(now[6]), from(now[5] & 31) - 1, from(now[4] & 63), k.twelve ? from(h & 31) % 12 + (h & 32 ? 12 : 0) : from(h & 63), from(now[1] & 127), from(now[0] & 127)) + (seconds ? 0 : ms);
        k.shift = k.ms - Date.now(); k.day = (((now[3] & 7) - 1 - Math.floor(k.ms / 864e5)) % 7 + 7) % 7;
      }
      if ((k.control & 0x10) && (k.control & 3)) api.hint('The simulator knows only the slow wave of the DS1307 at SQ, one in a second (DS1307_SquareWave1HZ). With 4, 8 or 32 kHz, SQ stays HIGH.');
    },
    read(p, count) {
      const k = inside(p), now = seven(k);   // all numbers of one reading belong together
      return Array.from({ length: count }, () => { const n = p.mem.at || 0; p.mem.at = (n + 1) & 63; return n < 7 ? now[n] : n === 7 ? k.control : k.ram[n - 8]; });
    }
  },
  tick(p, api) {
    const k = inside(p), sq = wave(k), s = Math.floor(clockNow(k) / 1000); if (sq !== (p.mem.sq || 0)) { p.mem.sq = sq; api.changed(); }
    if (p.mem.second !== s) { p.mem.second = s; api.show(); }
  },
  view: (m, p) => { const k = inside(p); return { off: !p.mem.on, stands: k.halt, time: new Date(clockNow(k)).toISOString().slice(0, 19).replace('T', ' '), warn: weak(p, LEAST, 'This clock needs 5 V. Use the pin VIN or 5V.') }; },
  draw: () => `${pcb(250, 150, '#1f5f9e')}${chip(66, 12, 'DS1307')}<circle cx="206" cy="40" r="26" fill="#cfd6d8" stroke="#8f9a9e" stroke-width="3"/>${text(206, 45, '+3 V', { class: 'part-text small' })}${text(156, 90, '', { class: 'part-text light strong', id: 'date' })}${text(156, 113, '', { class: 'part-text light strong', id: 'time' })}${text(156, 135, '', { class: 'part-text light small', id: 'state' })}${pads(five)}`,
  update(root, p) { const [date = '', time = ''] = (p.view.time || '').split(' '); set(root, 'date', date); set(root, 'time', time); set(root, 'state', p.view.stands ? 'stands still' : ''); }
};
