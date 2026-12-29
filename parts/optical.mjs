import { esc, moveSlider, pads, pcb, power, press, row, SENSORS, set, slider, text, weak } from './shared.mjs';
import { bus, chip, clock } from './i2c-sensors.mjs';
// Sensors that send light and measure what comes back: a pulse sensor for the finger (MAX30102), and a sensor for hand movements, color and nearness (APDS-9960).
const clamp = (v, least, most) => Math.max(least, Math.min(most, Math.round(v)));
/** An interrupt pin with an open drain: it can only pull the line down. */
const pull = (c, p, pin, plus) => { c.resistor(pin, plus, 10000); if (p.mem.out?.[pin] === 0) c.resistor(pin, 'gnd', 60); };
/** next: which register comes after this one while the sketch reads or writes on. named: the sketch only says the number of a register, without a value. */
const bytes = (address, get, put, next = n => n + 1 & 255, named = null) => ({
  address: () => address,
  write(p, list, api) { if (!list.length) return; p.mem.at = list[0]; named?.(p, list[0], api); for (const v of list.slice(1)) { put(p, p.mem.at, v, api); p.mem.at = next(p.mem.at); } },
  read: (p, count, api) => Array.from({ length: count }, () => { const n = p.mem.at || 0, v = get(p, n, api) & 255; p.mem.at = next(n); return v; })
});

// ---------- MAX30102 ----------
// Red and infrared light shine into the finger. With every heartbeat a little more blood comes, and a little less light comes back. Every sample goes into a
// memory with 32 places. The numbers for a finger are typical ones. The way from the two lights to the oxygen is the one of the usual library.
const pulsePins = row({ vin: 'VIN', gnd: 'GND', scl: 'SCL', sda: 'SDA', int: 'INT' }, 'left', 8, 36, 28);
const speeds = [50, 100, 200, 400, 800, 1000, 1600, 3200];
/** One heartbeat, from 0 to 1 and back: a fast rise, and a slow fall. */
const beat = x => x < 0.25 ? (1 - Math.cos(x / 0.25 * Math.PI)) / 2 : (1 + Math.cos((x - 0.25) / 0.75 * Math.PI)) / 2;
const starting = () => ({ 0: 0x01 });   // PWR_RDY
const leds = r => { const mode = r[9] & 7; return mode === 2 ? [1] : mode === 3 ? [1, 2] : mode === 7 ? [r[0x11] & 7, r[0x11] >> 4 & 7, r[0x12] & 7, r[0x12] >> 4 & 7].filter(Boolean) : []; };
const rate = r => speeds[r[0x0A] >> 2 & 7] / Math.min(32, 1 << (r[8] >> 5));
function light(p, led, ms) {
  const { reg: r } = p.mem, { finger, bpm, oxygen } = p.input, amp = r[0x0B + led] || 0, bits = r[0x0A] & 3;
  if (led > 2) return 0;   // the green light is only in the MAX30105
  const ratio = (30.354 + Math.sqrt(30.354 ** 2 + 4 * 45.06 * (94.845 - oxygen))) / 90.12, wave = beat(ms * bpm / 60000 % 1), swing = 0.004 * (led === 1 ? ratio : 1);
  const back = finger ? (led === 1 ? 3000 : 3550) * (1 - swing * wave) : 25, v = clamp(back * amp / (1 << (r[0x0A] >> 5 & 3)) * 2 / (1 << (3 - bits)), 0, 0x3FFFF);
  return v & ~((1 << (3 - bits)) - 1);
}
/** Puts the samples of the time since the last look into the memory. */
function samples(p, now) {
  const m = p.mem, r = m.reg, list = leds(r);
  if (!list.length || r[9] & 0x80) { m.from = null; return; }
  if (m.from == null || now < m.from || now - m.from > 60000) { m.from = now; return; }
  const each = 1000 / rate(r);
  let n = Math.floor((now - m.from) / each);
  if (n > 200) { m.from += (n - 200) * each; n = 200; }
  for (; n > 0; n--) {
    m.from += each;
    if (m.count >= 32) { m.lost = Math.min(31, (m.lost || 0) + 1); if (!(r[8] & 0x10)) continue; m.count = 31; }
    m.fifo[m.write] = list.flatMap(led => { const v = light(p, led, m.from); return [v >> 16, v >> 8 & 255, v & 255]; }); m.write = m.write + 1 & 31; m.count++;
    r[0] |= 0x40; if (32 - m.count === (r[8] & 15)) r[0] |= 0x80;
  }
}
function pulseLine(p, api) { const r = p.mem.reg; api.out('int', r[0] & (r[2] || 0) & 0xF0 || r[0] & 1 || r[1] & (r[3] || 0) & 2 ? 0 : null); }
const empty = m => Object.assign(m, { fifo: [], write: 0, first: 0, count: 0, lost: 0, spot: 0, from: null });
const wake = p => { if (!p.mem.reg) { p.mem.reg = starting(); empty(p.mem); } return p.mem.reg; };
export const max30102 = {
  type: 'max30102', label: 'Pulse sensor MAX30102 (I2C)', group: SENSORS.more, size: [330, 190], pins: pulsePins, props: {}, input: { finger: false, bpm: 72, oxygen: 97 }, outputs: ['int'],
  solve(c, p) { bus(c, 1500, 'vin'); pull(c, p, 'int', 'vin'); },
  after: (c, p) => power(c, p, 2.9, 'vin'), measure: () => ({}),
  view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 2.9, 'The sensor needs 3.3 V.'), red: p.mem.on && p.mem.reg && leds(p.mem.reg).includes(1) && !(p.mem.reg[9] & 0x80) ? Math.min(1, 0.25 + (p.mem.reg[0x0C] || 0) / 60) : 0 }),
  i2c: bytes(0x57, (p, n, api) => {
    const r = wake(p), m = p.mem, now = clock(p, api);
    samples(p, now); if (r[0x21] & 1 && now >= m.warm) { r[0x21] = 0; r[1] |= 2; }
    if (n === 0 || n === 1) { const v = r[n] || 0; r[n] = 0; pulseLine(p, api); return v; }
    if (n === 4) return m.write;
    if (n === 5) return m.lost;
    if (n === 6) return m.first;
    if (n === 7) {
      const s = m.fifo[m.first] || [], v = s[m.spot++] || 0;
      if (m.spot >= Math.max(3, s.length)) { m.spot = 0; if (m.count) { m.first = m.first + 1 & 31; m.count--; m.lost = 0; } r[0] &= ~0x40; pulseLine(p, api); }
      return v;
    }
    return n === 0x1F ? 27 : n === 0x20 ? 8 : n === 0xFE ? 3 : n === 0xFF ? 0x15 : r[n] || 0;   // the chip itself has 27.5 °C
  }, (p, n, v, api) => {
    const r = wake(p), m = p.mem, now = clock(p, api); samples(p, now);
    if (n === 9 && v & 0x40) { m.reg = { 0: 0 }; empty(m); }
    else if (n === 4) { m.write = v & 31; m.count = m.write - m.first & 31; m.spot = 0; }
    else if (n === 5) m.lost = v & 31;
    else if (n === 6) { m.first = v & 31; m.count = m.write - m.first & 31; m.spot = 0; }
    else if (n === 0x21) { r[n] = v & 1; m.warm = now + 29; }
    else if (n > 1 && n !== 7 && n < 0xFE) r[n] = v;
    pulseLine(p, api);
  }, n => n === 7 ? 7 : n + 1 & 255),   // the memory with the samples stays at its place
  tick(p, api) { if (p.mem.on && p.mem.reg) { samples(p, clock(p, api, false)); pulseLine(p, api); } },
  draw: () => `${pcb(330, 190, '#5b2a86')}${chip(66, 14, 'MAX30102')}<rect x="78" y="56" width="58" height="36" rx="5" fill="#15191b"/><circle data-id="red" cx="94" cy="74" r="7" fill="#ff4a3d"/><rect x="110" y="64" width="18" height="20" rx="2" fill="#3a4448"/><g data-id="finger"><rect x="66" y="48" width="84" height="52" rx="26" fill="#e3a987" fill-opacity=".88"/><path d="M124 58a16 16 0 0 1 0 32z" fill="#f6d9c8"/></g>
    ${press({ toggle: 'finger' }, 'Finger: put it on the sensor or take it off', `<rect x="174" y="52" width="142" height="40" rx="20" class="pill"/>${text(245, 78, '', { class: 'part-text strong', id: 'pill' })}`)}
    ${[['bpm', 'Pulse', 'Heartbeats in a minute', 40, 200, 120], ['oxygen', 'Oxygen', 'Oxygen in the blood in percent', 80, 99, 160]].map(([k, name, about, min, max, y]) => `${text(66, y, name, { anchor: 'start', class: 'part-text light small' })}${text(312, y, '', { anchor: 'end', class: 'part-text light strong', id: k })}${slider(k, { min, max, x: 78, y: y + 14, w: 222, label: about })}`).join('')}${pads(pulsePins)}`,
  update(root, p) {
    const { finger, bpm, oxygen } = p.input;
    moveSlider(root, 'bpm', bpm); moveSlider(root, 'oxygen', oxygen); set(root, 'bpm', `${bpm} per minute`); set(root, 'oxygen', `${oxygen} %`); set(root, 'pill', finger ? 'Finger is on it' : 'No finger');
    root.querySelector('[data-id=finger]').style.display = finger ? '' : 'none'; root.querySelector('[data-id=red]').style.opacity = Math.max(0.18, p.view.red || 0);
  }
};

// ---------- APDS-9960 ----------
// Four small eyes look up, down, left and right. A hand that moves is seen by one side first. Between the hand movements the chip measures colors, and how near something is.
const handPins = row({ vin: 'VIN', gnd: 'GND', scl: 'SCL', sda: 'SDA', int: 'INT' }, 'left', 8, 36, 28);
const ways = { up: [0, 1], down: [1, 0], left: [2, 3], right: [3, 2] }, LONG = 260, STEP = 8;
const fresh = () => ({ 0x81: 0xFF, 0x83: 0xFF, 0x8D: 0x40, 0x8E: 0x40, 0x8F: 0, 0x90: 1, 0xA6: 0x40, status: 0, fifo: [], at: 0 });
const gains = [1, 4, 16, 64], near = p => { const r = p.mem.reg; return p.input.cm >= 20 ? 0 : clamp(255 * (3 / Math.max(1, p.input.cm)) ** 2 * [1, 2, 4, 8][r[0x8F] >> 2 & 3] / 4 / (1 << (r[0x8F] >> 6 & 3)), 0, 255); };
function measureColor(p) {
  const r = p.mem.reg, cycles = 256 - r[0x81], most = Math.min(65535, 1025 * cycles), scale = cycles * gains[r[0x8F] & 3] * 40 / 255, { red, green, blue } = p.input;
  r.colors = [red + green + blue, red, green, blue].map(v => clamp(v * scale, 0, most));
}
/** What has happened since the last look? */
function look(p, now) {
  const m = p.mem, r = m.reg, on = r[0x80] || 0;
  if (!(on & 1)) { r.colorAt = r.nearAt = null; return; }
  if (on & 2) { if (r.colorAt == null || r.colorAt - now > 5000) r.colorAt = now + (256 - r[0x81]) * 2.78; else if (now >= r.colorAt) { measureColor(p); r.status |= 1; r.colorAt = null; const [low, high] = [r[0x84] | r[0x85] << 8, r[0x86] | r[0x87] << 8]; r.odd = r.colors[0] < low || r.colors[0] > high ? (r.odd || 0) + 1 : 0; const times = r[0x8C] & 15; if (!times || r.odd >= (times < 4 ? times : (times - 3) * 5)) r.status |= 0x10; } }
  if (on & 4) { if (r.nearAt == null || r.nearAt - now > 5000) r.nearAt = now + 5; else if (now >= r.nearAt) { r.near = m.swipe ? 220 : near(p); r.status |= 2; r.nearAt = null; r.close = r.near < (r[0x89] || 0) || r.near > (r[0x8B] || 0) ? (r.close || 0) + 1 : 0; if (r.close && r.close >= (r[0x8C] >> 4 || 1) || !(r[0x8C] >> 4)) r.status |= 0x20; } }
  const s = m.swipe;
  if (s) {
    s.start ??= now; if (now < s.start) s.start = now;
    const [first, second] = ways[s.way];
    for (; s.at * STEP <= Math.min(LONG, now - s.start); s.at++) {
      if (!((on & 0x44) === 0x44 || r[0xAB] & 1 && on & 0x40)) continue;
      r[0xAB] |= 1; const x = s.at * STEP / LONG, hill = at => clamp(8 + 200 * Math.exp(-(((x - at) / 0.2) ** 2)), 0, 255), set = [hill(0.5), hill(0.5), hill(0.5), hill(0.5)];
      set[first] = hill(0.38); set[second] = hill(0.62);
      if (r.fifo.length < 32) r.fifo.push(set); else r.over = true;
    }
    if (now - s.start > LONG) { m.swipe = null; if (r[0xAB]) r[0xAB] &= ~1; }
  }
  const many = [1, 4, 8, 16][r[0xA2] >> 6 & 3]; if (r.fifo.length >= many || r.fifo.length && !(r[0xAB] & 1)) r.valid = true;
  if (!r.fifo.length) r.valid = false;
}
function handLine(p, api) { const r = p.mem.reg, on = r[0x80] || 0; api.out('int', on & 0x10 && r.status & 0x10 || on & 0x20 && r.status & 0x20 || r[0xAB] & 2 && r.valid ? 0 : null); }
export const apds9960 = {
  type: 'apds9960', label: 'Gesture and color sensor APDS-9960 (I2C)', group: SENSORS.more, size: [380, 238], pins: handPins, props: {}, input: { cm: 20, red: 120, green: 120, blue: 120, swipe: '' }, outputs: ['int'],
  solve(c, p) { bus(c, 3000, 'vin'); pull(c, p, 'int', 'vin'); },
  after: (c, p) => power(c, p, 2.4, 'vin'), measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 2.4, 'The sensor needs 3.3 V.') }),
  i2c: bytes(0x39, (p, n, api) => {
    const r = p.mem.reg ||= fresh(); look(p, clock(p, api));
    if (n >= 0x94 && n < 0x9C) { if (n === 0x94) { r.held = r.colors || [0, 0, 0, 0]; } r.status &= ~1; const v = (r.held || [0, 0, 0, 0])[n - 0x94 >> 1]; return n & 1 ? v >> 8 : v; }
    if (n === 0x9C) { r.status &= ~2; return r.near || 0; }
    if (n === 0x93) return r.status | (r.valid ? 4 : 0);
    if (n === 0xAE) return r.fifo.length;
    if (n === 0xAF) return (r.valid ? 1 : 0) | (r.over ? 2 : 0);
    if (n >= 0xFC) { const v = r.fifo[0]?.[n - 0xFC] ?? 0; if (n === 0xFF) { r.fifo.shift(); r.over = false; if (!r.fifo.length) r.valid = false; handLine(p, api); } return v; }
    return n === 0x92 ? 0xAB : r[n] || 0;
  }, (p, n, v, api) => {
    const r = p.mem.reg ||= fresh(); look(p, clock(p, api));
    if (n === 0xAB) { if (v & 4) { r.fifo = []; r.valid = r.over = false; } r[n] = v & 3; } else if (n < 0x92 || n > 0x9C) r[n] = v;
    if (n === 0x81 || n === 0x8F) r.colorAt = null;
    handLine(p, api);
  }, n => n === 0xFF ? 0xFC : n + 1, (p, n, api) => { const r = p.mem.reg, off = { 0xE5: 0x20, 0xE6: 0x10, 0xE7: 0x30 }[n]; if (r && off) { r.status &= ~off; handLine(p, api); } }),
  onInput(p, key) { if (key === 'swipe' && p.input.swipe) { if (ways[p.input.swipe] && p.mem.on) p.mem.swipe = { way: p.input.swipe, at: 0 }; } },
  tick(p, api) { if (p.mem.on && p.mem.reg) { look(p, clock(p, api, false)); handLine(p, api); } },
  draw: () => `${pcb(380, 238, '#1f5f9e')}${chip(66, 14, 'APDS-9960')}
    ${[['up', 'M0 -9L10 7H-10Z', 122, 74], ['down', 'M0 9L10 -7H-10Z', 122, 126], ['left', 'M-9 0L7 -10V10Z', 90, 100], ['right', 'M9 0L-7 -10V10Z', 154, 100]].map(([way, d, x, y]) => `<g transform="translate(${x} ${y})">${press({ hold: 'swipe', value: way }, `Move the hand ${way}`, `<circle r="15" class="pill"/><path d="${d}" fill="#1c3a44" transform="scale(.8)"/>`)}</g>`).join('')}${text(122, 160, 'Move the hand', { class: 'part-text light small' })}
    <g data-id="paper"><rect x="194" y="58" width="168" height="30" rx="5" stroke="#dfe7ea" stroke-width="2"/></g>
    ${[['red', 'Red', 110], ['green', 'Green', 138], ['blue', 'Blue', 166]].map(([k, name, y]) => `${text(194, y, name, { anchor: 'start', class: 'part-text light small' })}${slider(k, { min: 0, max: 255, x: 252, y: y - 5, w: 98, label: `${name} light on the sensor` })}`).join('')}
    ${text(66, 198, 'Something is near', { anchor: 'start', class: 'part-text light small' })}${text(362, 198, '', { anchor: 'end', class: 'part-text light strong', id: 'cm' })}${slider('cm', { min: 1, max: 20, x: 78, y: 216, w: 272, label: 'Distance to the nearest thing in centimeters' })}${pads(handPins)}`,
  update(root, p) {
    const { cm, red, green, blue } = p.input;
    for (const k of ['cm', 'red', 'green', 'blue']) moveSlider(root, k, p.input[k]);
    set(root, 'cm', cm >= 20 ? 'nothing' : `${cm} cm`); root.querySelector('[data-id=paper] rect').setAttribute('fill', esc(`rgb(${red} ${green} ${blue})`));
  }
};
