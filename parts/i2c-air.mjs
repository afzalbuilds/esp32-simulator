import { bus, chip, clock, common, registers } from './i2c-sensors.mjs';
import { moveSlider, pads, pcb, power, row, SENSORS, set, slider, text, weak } from './shared.mjs';
// More sensors for the air on the I2C bus. Every number below is from the data sheet of the chip.
/** The check byte that Sensirion and Aosong put behind their numbers. */
export const crc8 = bytes => bytes.reduce((c, b) => { c ^= b; for (let i = 0; i < 8; i++) c = c & 0x80 ? (c << 1 ^ 0x31) & 255 : c << 1 & 255; return c; }, 255);
const four = row({ vin: 'VIN', gnd: 'GND', scl: 'SCL', sda: 'SDA' }, 'left', 8, 36, 28);
/** Lines with a name, a value and a slider. o: [input, name, unit, min, max, step] */
const lines = (y, w, list) => list.map(([key, name, about, min, max, step], i) => `${text(66, y + i * 40, name, { anchor: 'start', class: 'part-text light small' })}${text(w - 18, y + i * 40, '', { anchor: 'end', class: 'part-text light strong', id: key })}${slider(key, { min, max, step, x: 78, y: y + 14 + i * 40, w: w - 108, label: about })}`).join('');
const T = (min, max) => ['celsius', 'Temperature', 'Temperature in degrees Celsius', min, max, 0.5], H = ['humidity', 'Humidity', 'Humidity in percent', 0, 100, 1], P = ['pressure', 'Air pressure', 'Air pressure in hectopascal', 300, 1100, 1];
const show = (root, p, units) => { for (const [k, unit] of Object.entries(units)) { moveSlider(root, k, p.input[k]); set(root, k, `${k === 'celsius' ? Number(p.input[k]).toFixed(1) : p.input[k]} ${unit}`); } };

/** The BMP180 gives raw numbers. The library calculates with eleven constants from the chip: these are the ones of the example in the data sheet. We look for the raw numbers that give the values of the sliders. */
const k = { ac1: 408, ac2: -72, ac3: -14383, ac4: 32741, ac5: 32757, ac6: 23153, b1: 6190, b2: 4, mb: -32768, mc: -8711, md: 2868 };
const constants = Object.values(k).flatMap(v => [v >> 8 & 255, v & 255]), down = (v, n) => Math.floor(v / 2 ** n);
const warmth = ut => { const x = down((ut - k.ac6) * k.ac5, 15); return x + Math.trunc(k.mc * 2048 / (x + k.md)); };   // B5 of the data sheet: 160 for 1 °C
function pascal(up, b5, fine) {
  const b6 = b5 - 4000, sq = down(b6 * b6, 12), b3 = Math.trunc(((k.ac1 * 4 + down(k.b2 * sq, 11) + down(k.ac2 * b6, 11)) * 2 ** fine + 2) / 4);
  const b4 = down(k.ac4 * (down(down(k.ac3 * b6, 13) + down(k.b1 * sq, 16) + 2, 2) + 32768), 15), b7 = (up - b3) * (50000 >> fine), p = b7 < 0x80000000 ? Math.floor(b7 * 2 / b4) : Math.floor(b7 / b4) * 2;
  return p + down(down(down(p, 8) ** 2 * 3038, 16) + down(-7357 * p, 16) + 3791, 4);
}
/** The first whole number from "low" on for which reached() is true. */
const find = (low, high, reached) => { while (low < high) { const m = Math.floor((low + high) / 2); if (reached(m)) high = m; else low = m + 1; } return low; };
export const bmp180 = {
  ...common, type: 'bmp180', label: 'BMP180 air pressure sensor (I2C)', group: SENSORS.air, size: [310, 158], pins: four, props: {}, input: { celsius: 22, pressure: 1013 },
  solve: c => bus(c, 5000, 'vin'), after: (c, p) => power(c, p, 2.5, 'vin'),
  i2c: { ...registers((p, n) => n === 0xD0 ? 0x55 : n >= 0xAA && n < 0xC0 ? constants[n - 0xAA] : n >= 0xF6 && n < 0xF9 ? (p.mem.raw || [0x80, 0, 0])[n - 0xF6] : 0, (p, n, v) => {
    const m = p.mem;
    if (n === 0xE0 && v === 0xB6) m.raw = null;
    if (n !== 0xF4) return;
    if ((v & 63) === 0x2E) { const ut = find(20300, 65535, u => warmth(u) >= p.input.celsius * 160); m.b5 = warmth(ut); m.raw = [ut >> 8, ut & 255, 0]; }
    else if ((v & 63) === 0x34) { const fine = v >> 6, b5 = m.b5 ?? p.input.celsius * 160, up = find(0, 2 ** (16 + fine) - 1, u => pascal(u, b5, fine) >= p.input.pressure * 100) * 2 ** (8 - fine); m.raw = [up >> 16, up >> 8 & 255, up & 255]; }
  }), address: () => 0x77 },
  draw: () => `${pcb(310, 158, '#1f5f9e')}${chip(66, 14, 'BMP180')}${lines(76, 310, [T(-40, 85), [...P.slice(0, 5), 0.1]])}${pads(four)}`,
  update(root, p) { show(root, p, { celsius: '°C', pressure: 'hPa' }); set(root, 'pressure', `${Number(p.input.pressure).toFixed(1)} hPa`); }
};

/** Status, then 20 bits for the humidity and 20 bits for the temperature. One measurement takes 80 ms, and so long the highest bit of the status is 1. */
export const aht20 = {
  ...common, type: 'aht20', label: 'AHT20 temperature and humidity (I2C)', group: SENSORS.air, size: [310, 158], pins: four, props: {}, input: { celsius: 22, humidity: 48 },
  solve: c => bus(c, 10000, 'vin'), after: (c, p) => power(c, p, 2.2, 'vin'),
  i2c: {
    address: () => 0x38,
    write(p, [order], api) {
      const m = p.mem;
      if (order === 0xBA) { m.data = null; m.until = 0; }
      if (order !== 0xAC) return;
      const h = Math.min(0xFFFFF, Math.round(p.input.humidity / 100 * 2 ** 20)), t = Math.round((p.input.celsius + 50) / 200 * 2 ** 20);
      m.data = [h >> 12, h >> 4 & 255, (h & 15) << 4 | t >> 16, t >> 8 & 255, t & 255]; m.until = clock(p, api) + 75;
    },
    read(p, count, api) { const rest = (p.mem.until || 0) - clock(p, api), all = [rest > 0 && rest <= 75 ? 0x98 : 0x18, ...(p.mem.data || [0, 0, 0, 0, 0])]; all.push(crc8(all)); return Array.from({ length: count }, (_, i) => all[i] ?? 255); }
  },
  draw: () => `${pcb(310, 158, '#26343a')}${chip(66, 14, 'AHT20')}${lines(76, 310, [T(-40, 85), H])}${pads(four)}`,
  update(root, p) { show(root, p, { celsius: '°C', humidity: '%' }); }
};

/** Orders of two bytes. A reading without an answer that waits is refused, as the real chip does it. */
const six = row({ vin: 'VIN', gnd: 'GND', scl: 'SCL', sda: 'SDA', ad: 'AD', al: 'AL' }, 'left', 8, 34, 24);
const word = v => [v >> 8, v & 255, crc8([v >> 8, v & 255])];
export const sht31 = {
  ...common, type: 'sht31', label: 'SHT31 temperature and humidity (I2C)', group: SENSORS.air, size: [310, 168], pins: six, props: {}, input: { celsius: 22, humidity: 48 },
  solve(c) { bus(c, 10000, 'vin'); c.resistor('ad', 'gnd', 10000); c.resistor('al', 'gnd', 1000); },
  after(c, p) { const changed = power(c, p, 2.4, 'vin'); p.mem.second = c.volts('ad', 'gnd') > 1.6; return changed; },
  i2c: {
    address: p => !p.mem.on ? [0x44, 0x45] : p.mem.second ? 0x45 : 0x44,
    write(p, bytes) {
      const m = p.mem, order = bytes[0] << 8 | bytes[1], now = () => [...word(Math.round((p.input.celsius + 45) / 175 * 65535)), ...word(Math.round(p.input.humidity / 100 * 65535))];
      m.status ??= 0x8010; m.answer = null;
      if (order === 0x30A2) { m.status = 0x8010; m.often = false; }
      else if (order === 0xF32D) m.answer = word(m.status);
      else if (order === 0x3041) m.status &= 0x2000;
      else if (order === 0x306D) m.status |= 0x2000;
      else if (order === 0x3066) m.status &= ~0x2000;
      else if (order === 0x3093) m.often = false;
      else if ([0x2400, 0x240B, 0x2416, 0x2C06, 0x2C0D, 0x2C10].includes(order)) m.answer = now();
      else if (bytes[0] >= 0x20 && bytes[0] < 0x28 || order === 0x2B32) m.often = true;
      else if (order === 0xE000 && m.often) m.answer = now();
    },
    read(p, count) { const a = p.mem.answer; p.mem.answer = null; return a && Array.from({ length: count }, (_, i) => a[i] ?? 255); }
  },
  draw: () => `${pcb(310, 168, '#5b2a86')}${chip(66, 14, 'SHT31')}${lines(80, 310, [T(-40, 125), H])}${pads(six)}`,
  update(root, p) { show(root, p, { celsius: '°C', humidity: '%' }); }
};

/** As the BME280, the BME680 gives raw numbers and constants. Only four constants are not 0, so that the way back is short. It writes pairs: a register, its value, the next register, its value. */
const t1 = 27504, t2 = 26435, p1 = 36477, h2 = 1000, own = { 0xE9: t1 & 255, 0xEA: t1 >> 8, 0x8A: t2 & 255, 0x8B: t2 >> 8, 0x8E: p1 & 255, 0x8F: p1 >> 8, 0xE1: h2 >> 4, 0xE2: (h2 & 15) << 4 };
const k1 = [0, 0, 0, 0, 0, -1, 0, -0.8, 0, 0, -0.2, -0.5, 0, -1, 0, 0], k2 = [0, 0, 0, 0, 0.1, 0.7, 0, -0.8, -0.1, 0, 0, 0, 0, 0, 0, 0];
/** Ohms to a number of 10 bits and one of 16 ranges. In every next range, the resistance is half as big. */
function gasOf(ohms) {
  for (let range = 0; range < 16; range++) { const adc = Math.round((1 / (ohms * (1 + k2[range] / 100) * 1.25e-7 * 2 ** range) - 1) * 1340 * (1 + k1[range] / 100) + 512); if (adc >= 0 && adc < 1024) return [adc >> 2, (adc & 3) << 6 | 0x30 | range]; }
  return [0, 0];
}
const field = p => {
  const m = p.mem, r = m.reg, i = p.input, t = Math.round((i.celsius * 5120 / t2 + t1 / 1024) * 16384), pa = Math.round(1048576 - i.pressure * 100 * p1 / 6250), h = Math.round(i.humidity * 262144 / h2);
  const hot = r[0x71] & 0x10 && !(r[0x70] & 8) && r[0x5A];
  m.raw = [0x80, 0, pa >> 12, pa >> 4 & 255, pa << 4 & 255, t >> 12, t >> 4 & 255, t << 4 & 255, h >> 8, h & 255, 0, 0, 0, ...(hot ? gasOf(i.gas * 1000) : [0, 0]), 0, 0];
};
const sixer = row({ vcc: 'VCC', gnd: 'GND', scl: 'SCL', sda: 'SDA', sdo: 'SDO', cs: 'CS' }, 'left', 8, 36, 30);
export const bme680 = {
  ...common, type: 'bme680', label: 'BME680 air quality sensor (I2C)', group: SENSORS.air, size: [330, 232], pins: sixer, props: {}, input: { celsius: 22, humidity: 48, pressure: 1013, gas: 120 },
  solve(c) { bus(c, 3000); c.resistor('sdo', 'vcc', 10000); c.resistor('cs', 'vcc', 10000); },
  after(c, p) { const changed = power(c, p, 2.7); p.mem.other = c.volts('sdo', 'gnd') < 1; p.mem.spi = p.mem.on && c.volts('cs', 'gnd') < 1; return changed; },
  i2c: {
    address: p => !p.mem.on ? [0x76, 0x77] : p.mem.spi ? [] : p.mem.other ? 0x76 : 0x77,
    write(p, bytes) {
      const m = p.mem; m.reg ||= {}; m.at = bytes[0] ?? m.at;
      for (let i = 0; i + 1 < bytes.length; i += 2) {
        const n = bytes[i], v = bytes[i + 1];
        if (n === 0xE0 && v === 0xB6) { m.reg = {}; m.raw = null; } else m.reg[n] = v;
        if (n === 0x74 && (v & 3) === 1) { field(p); m.reg[n] = v & 0xFC; }   // the mode "forced": one measurement, then it sleeps again
      }
    },
    read: (p, count) => Array.from({ length: count }, () => { const n = p.mem.at || 0; p.mem.at = n + 1 & 255; return n === 0xD0 ? 0x61 : own[n] ?? (n >= 0x1D && n < 0x2E ? (p.mem.raw || [])[n - 0x1D] || 0 : p.mem.reg?.[n] || 0); })
  },
  view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 2.7, 'The sensor needs 3.3 V.') || (p.mem.spi ? 'CS is at GND. Then the chip listens to SPI, and the simulator knows it only with I2C. Leave CS without a wire.' : '') }),
  draw: () => `${pcb(330, 232, '#5b2a86')}${chip(66, 14, 'BME680')}${lines(66, 330, [T(-40, 85), H, P, ['gas', 'Fresh air', 'Resistance of the gas sensor in kiloohm. Fresh air: a high number', 5, 500, 5]])}${pads(sixer)}`,
  update(root, p) { show(root, p, { celsius: '°C', humidity: '%', pressure: 'hPa', gas: 'kΩ' }); }
};
