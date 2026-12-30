import { clock } from './i2c-sensors.mjs';
import { moveSlider, pads, pcb, power, press, row, set, slider, text, weak } from './shared.mjs';
// A LoRa radio with the chip SX1278 (433 MHz) or SX1276 (868 and 915 MHz), after the data sheet SX1276/77/78/79, revision 4 (March 2015).
// It talks to the radios of all other boards that run in this simulator. Only LoRa: the older FSK mode of the chip is missing.
const pins = row({ vcc: '3V3', gnd: 'GND', rst: 'RST', dio0: 'DIO0', dio1: 'DIO1', nss: 'NSS', sck: 'SCK', mosi: 'MOSI', miso: 'MISO' }, 'left', 8, 30, 24);
const SLEEP = 0, STANDBY = 1, SEND = 3, LISTEN = 5, ONCE = 6, SEARCH = 7;
const TIMEOUT = 0x80, GOT = 0x40, WRONG = 0x20, HEADER = 0x10, SENT = 0x08, SEARCHED = 0x04, FOUND = 0x01;
const FIRST = { 0x01: 0x09, 0x06: 0x6C, 0x07: 0x80, 0x09: 0x4F, 0x0A: 0x09, 0x0B: 0x2B, 0x0C: 0x20, 0x0E: 0x80, 0x18: 0x10, 0x1D: 0x72, 0x1E: 0x70, 0x1F: 0x64, 0x21: 0x08, 0x22: 0x01, 0x23: 0xFF, 0x31: 0xC3, 0x33: 0x27, 0x37: 0x0A, 0x39: 0x12, 0x42: 0x12, 0x4D: 0x84 };
const READ_ONLY = new Set([0x10, 0x13, 0x14, 0x15, 0x16, 0x17, 0x18, 0x19, 0x1A, 0x1B, 0x1C, 0x25, 0x28, 0x29, 0x2A, 0x2C, 0x42]);
const WIDTHS = [7.8, 10.4, 15.6, 20.8, 31.25, 41.7, 62.5, 125, 250, 500], WEAKEST = { 6: -121, 7: -125, 8: -128, 9: -131, 10: -134, 11: -136, 12: -137 };   // dBm that the chip still understands, with 125 kHz
const fresh = () => ({ reg: Object.assign(new Uint8Array(128), FIRST), fifo: new Uint8Array(256), next: 0, air: [] });
const chip = p => p.mem.radio ||= fresh();
const mode = r => r.reg[1] & 7, isLora = r => r.reg[1] >> 7;
/** How the registers set the radio now. */
function setting({ reg }) {
  const kHz = WIDTHS[reg[0x1D] >> 4] || 500, sf = Math.min(12, Math.max(6, reg[0x1E] >> 4));
  return { mhz: (reg[6] << 16 | reg[7] << 8 | reg[8]) * 32 / 2 ** 19, kHz, sf, symbol: 2 ** sf / kHz, coding: Math.min(4, Math.max(1, reg[0x1D] >> 1 & 7)), plain: reg[0x1D] & 1, crc: reg[0x1E] >> 2 & 1,
    slow: reg[0x26] >> 3 & 1, word: reg[0x39], before: (reg[0x20] << 8 | reg[0x21]) + 4.25 };
}
/** Milliseconds that a message is in the air (4.1.1.7 in the data sheet). symbol: ms, too */
export const airtime = ({ sf, symbol, coding, plain, crc, slow, before }, bytes) => (before + 8 + Math.max(0, Math.ceil((8 * bytes - 4 * sf + 28 + 16 * crc - 20 * plain) / (4 * (sf - 2 * slow))) * (coding + 4))) * symbol;
function powerOf({ reg }) {   // dBm
  if (reg[9] & 0x80) return 2 + (reg[9] & 15) + ((reg[0x4D] & 7) === 7 ? 3 : 0);
  return 10.8 + 0.6 * (reg[9] >> 4 & 7) - (15 - (reg[9] & 15));
}
const isLow = p => !p.props.band.startsWith('868'), fits = (p, mhz) => isLow(p) ? mhz >= 410 && mhz <= 525 : mhz >= 862 && mhz <= 1020;
export const metres = way => 10 ** way, far = way => { const m = metres(way); return m < 1000 ? `${m < 10 ? m.toFixed(0) : Math.round(m / 5) * 5} m` : `${(m / 1000).toFixed(m < 9950 ? 1 : 0)} km`; };
const antenna = (p, mhz) => (p.input.antenna ? 0 : -40) + (fits(p, mhz) ? 0 : -40);
/** What gets lost on the way: free space for the first metre, and from there ten times the distance costs 35 dB, as between houses. */
const loss = (mhz, m) => 20 * Math.log10(mhz) - 27.55 + 35 * Math.log10(Math.max(1, m));
const noise = kHz => -168 + 10 * Math.log10(kHz * 1000);   // what the receiver hears when nobody sends

/** The two lines DIO0 and DIO1 follow the flags. Register 0x40 chooses which. */
function lines(p, r, api) {
  const flags = r.reg[0x12], map = r.reg[0x40], on = isLora(r);
  api.out('dio0', on && flags & [GOT, SENT, SEARCHED, 0][map >> 6] ? 1 : 0);
  api.out('dio1', on && flags & [TIMEOUT, 0x02, FOUND, 0][map >> 4 & 3] ? 1 : 0);
}
const flag = (r, bits) => { r.reg[0x12] |= bits & ~r.reg[0x11]; };
const rest = r => { r.reg[1] = r.reg[1] & ~7 | STANDBY; r.now = null; };
/** Everything that has happened in the chip until now. */
function goOn(p, now, api) {
  const r = chip(p), m = mode(r);
  if (m === SEND && now >= r.until) { flag(r, SENT); rest(r); p.mem.news = r.sent; api.changed(); }
  else if (m === SEARCH && now >= r.until) { flag(r, SEARCHED | (r.air.some(a => same(r, a, true) && a.start < now && a.end > r.from && a.level > weakest(a)) ? FOUND : 0)); rest(r); }
  else if (r.now && now >= r.now.end && !(r.now.going?.() && Date.now() < r.now.latest)) arrived(p, r, api);
  else if (m === ONCE && !r.now && now >= r.until) { flag(r, TIMEOUT); rest(r); r.deaf = r.until; }
  r.air = r.air.filter(a => a.end > now - 200);
  lines(p, r, api);
  return r;
}
const weakest = a => WEAKEST[a.sf] + 10 * Math.log10(a.kHz / 125);
/** Can this radio understand the message at all? search: it only looks for the beginning, so the word does not count */
function same(r, a, search = false) {
  const s = setting(r), turned = r.reg[0x33] >> 6 & 1;
  return Math.abs(s.mhz - a.mhz) * 1000 <= a.kHz / 4 && s.kHz === a.kHz && s.sf === a.sf && turned === a.turned && (search || s.word === a.word && s.plain === a.plain && s.slow === a.slow && (!a.plain || s.coding === a.coding));
}
/** The receiver needs five symbols of the beginning of a message. a: the message */
function hold(r, a, now) {
  if (![LISTEN, ONCE].includes(mode(r)) || r.now || now > a.start + (a.before - 5) * a.symbol || !same(r, a) || a.level < weakest(a)) return;
  if (r.air.some(b => b !== a && b.end > now && same(r, b, true) && b.level > a.level - 6)) return;   // a stronger one is louder
  r.now = a;
}
/** Two people who speak at the same time: only the louder one is understood, when it is 6 dB stronger. */
const disturb = (r, a) => { if (r.now && r.now !== a && same(r, a, true) && a.level > r.now.level - 6) r.now.broken = true; };
function arrived(p, r, api) {
  const a = r.now, { reg } = r, margin = a.level - weakest(a), snr = Math.min(10, a.level - noise(a.kHz)), data = Uint8Array.from(a.data);
  r.now = null;
  const bad = a.broken || Math.random() > 0.5 + margin / 4;
  if (bad) for (let i = 0; i < data.length; i += 1 + Math.floor(Math.random() * 6)) data[i] ^= 1 << Math.floor(Math.random() * 8);
  const checks = a.plain ? reg[0x1E] >> 2 & 1 : a.crc, length = a.plain ? reg[0x22] : data.length;
  reg[0x10] = r.place; for (let i = 0; i < length; i++) r.fifo[r.place + i & 255] = data[i] ?? 0;
  r.place = r.place + length & 255; reg[0x25] = r.place - 1 & 255; reg[0x13] = length; reg[0x1C] = a.crc << 6; reg[0x18] = a.coding << 5 | 0x10;
  reg[0x19] = Math.round(snr * 4); reg[0x1A] = Math.min(255, Math.max(0, Math.round(a.level - Math.min(0, snr) + (isLow(p) ? 164 : 157))));
  for (const [high, low] of [[0x14, 0x15], [0x16, 0x17]]) { const n = (reg[high] << 8 | reg[low]) + 1; reg[high] = n >> 8; reg[low] = n; }
  const failed = checks && (bad || a.plain && !a.crc);
  flag(r, GOT | HEADER | (failed ? WRONG : 0));
  const dbm = `${Math.round(a.level)} dBm`.replace('-', '−');
  p.mem.news = failed ? `Broken, ${dbm}` : `Got ${length} bytes, ${dbm}`; api.show();
  if (mode(r) === ONCE) rest(r);
}
function send(p, r, now, api) {
  const { reg } = r, s = setting(r), length = reg[0x22], ms = airtime(s, length), data = Array.from({ length }, (_, i) => r.fifo[reg[0x0E] + i & 255]);
  r.until = now + ms; r.sent = `Sent ${length} bytes in ${ms < 10 ? ms.toFixed(1) : Math.round(ms)} ms`; r.now = null;
  if (!p.input.antenna) api.hint('The LoRa radio sends without an antenna. Hardly anybody hears it, and on a real module this can break the radio. Always connect the antenna before you switch on.');
  if (s.sf === 6 && !s.plain) api.hint('Spreading factor 6 works only with messages that have a fixed length: LoRa.beginPacket(true), and LoRa.parsePacket(length) at the other board.');
  if (s.symbol > 16 && !s.slow) api.hint('With this spreading factor and bandwidth, one symbol takes more than 16 ms. Then the bit LowDataRateOptimize must be on.');
  p.mem.news = `Sends ${length} bytes ...`; api.changed();
  // A message ends for all radios at the same moment. The clock of an emulated chip can be late, and without this the others would answer while this radio still sends.
  const turn = r.turn = {};
  api.air({ kind: 'lora', going: () => p.mem.on && p.mem.radio === r && r.turn === turn && mode(r) === SEND, latest: Date.now() + 20 * ms + 10000, ...s, data, ms, turned: reg[0x33] & 1 ? 0 : 1, dbm: powerOf(r) + antenna(p, s.mhz), way: metres(p.input.way) });
}
/** A new mode in register 1. Between LoRa and FSK the chip changes only while it sleeps. */
function change(p, r, value, now, api) {
  const { reg } = r, was = mode(r), before = reg[1], next = value & 7;
  if ((value ^ before) & 0x80 && was !== SLEEP && next !== SLEEP) value = value & 0x7F | before & 0x80;
  reg[1] = value;
  if (!isLora(r)) return;
  if (next === SLEEP) { r.now = null; r.fifo.fill(0); reg.fill(0, 0x14, 0x18); }
  if (next === was && next !== SEND) return;
  if (was === SEND || next === SEND) api.changed();
  r.now = null; r.from = now;
  const s = setting(r);
  if ([SEND, LISTEN, ONCE].includes(next) && !fits(p, s.mhz)) api.hint(`This LoRa radio is made for ${isLow(p) ? '410 to 525' : '862 to 1020'} MHz, but the sketch uses ${Math.round(s.mhz)} MHz. A real one hears almost nothing then. Change the number in LoRa.begin(), or choose the other radio.`);
  if (next === SEND) { r.deaf = 0; send(p, r, now, api); }
  if (next === SEARCH) r.until = now + 2 * s.symbol;
  if (next === LISTEN || next === ONCE) {
    r.place = reg[0x0F]; r.until = now + ((reg[0x1E] & 3) << 8 | reg[0x1F]) * s.symbol;
    for (const a of r.air) hold(r, a, now);
    // A sketch that waits in loop() and asks only once in a while: the message came while the radio did not listen.
    if (next === ONCE && r.deaf && !r.now) { const lost = r.air.find(a => a.start > r.deaf && a.start < now && same(r, a) && a.level > weakest(a)); if (lost) api.hint(`A LoRa message is lost. After LoRa.parsePacket() the radio listens for about ${Math.round(r.until - now)} ms, and then it rests. Call parsePacket() again and again without long pauses in loop(), or use LoRa.receive().`); }
    r.deaf = 0;
  }
}
function read(p, r, a) {
  const { reg } = r;
  if (a === 0) return mode(r) === SLEEP ? 0 : r.fifo[reg[0x0D]];
  if (a === 0x1B) { const s = setting(r), loud = r.air.filter(b => b.end > r.at && b.start <= r.at && Math.abs(b.mhz - s.mhz) * 1000 < s.kHz / 2).map(b => b.level); return Math.max(0, Math.round(Math.max(noise(s.kHz) + Math.random() * 3 - 1.5, ...loud) + (isLow(p) ? 164 : 157))); }
  if (a === 0x2C) return Math.floor(Math.random() * 256);
  if (a === 0x18) return r.now ? 0x07 | reg[a] & 0xE0 : reg[a];
  return reg[a];
}
function write(p, r, a, value, now, api) {
  const { reg } = r;
  if (a === 0) { if (mode(r) !== SLEEP) { r.fifo[reg[0x0D]] = value; reg[0x0D]++; } }
  else if (a === 1) change(p, r, value, now, api);
  else if (a === 0x12) reg[a] &= ~value;   // a 1 clears the flag
  else if (!READ_ONLY.has(a)) reg[a] = value;
  if (a === 1 || a === 0x11 || a === 0x12 || a === 0x40) lines(p, r, api);
}
const draws = [1e6, 2060, 500, 38, 500, 290, 290, 290];   // ohms at 3.3 V: 1.6 mA at rest, 11.5 mA while it listens, 87 mA while it sends

export const lora = {
  type: 'lora', label: 'LoRa radio (SX1278)', group: 'Modules', size: [350, 246], pins, props: { band: { label: 'Frequency', options: ['433 MHz', '868 or 915 MHz'], value: '433 MHz' } }, input: { way: 1, antenna: true },
  outputs: ['dio0', 'dio1'], listens: ['rst'],
  solve(c, p) {
    const r = p.mem.radio; c.resistor('vcc', 'gnd', r ? draws[mode(r) === SEND ? SEND : mode(r) === SLEEP ? SLEEP : STANDBY] : 2060); c.resistor('rst', 'vcc', 50000);
    for (const q of ['dio0', 'dio1']) if (p.mem.out?.[q] != null && p.mem.on) c.source(q, 'gnd', p.mem.out[q] ? p.mem.volts : 0, 100);
  },
  after: (c, p) => power(c, p, 1.8),
  edge(p, pin, level, api) { if (pin !== 'rst') return; if (level === 0) { p.mem.radio = fresh(); p.mem.news = ''; p.mem.held = true; lines(p, p.mem.radio, api); } else p.mem.held = false; },
  spi: {
    answers: true, pins: { cs: 'nss' },
    select(p, on, api) { if (on && p.mem.on && !p.mem.held) { const now = clock(p, api), r = goOn(p, now, api); r.at = now; r.to = null; } return 0; },
    byte(p, value, api) {
      if (!p.mem.on || p.mem.held) return 0;
      const r = chip(p);
      if (r.to === null || r.to === undefined) { r.to = value & 127; r.writes = value >> 7; return r.writes ? 0 : read(p, r, r.to); }
      if (r.writes) write(p, r, r.to, value, r.at, api); else if (r.to === 0) r.reg[0x0D]++;
      if (r.to) r.to = r.to + 1 & 127;   // the next register, but the memory for messages stays at the same address
      return r.writes ? 0 : read(p, r, r.to);
    }
  },
  tick(p, api) { if (p.mem.on && !p.mem.held && p.mem.radio) goOn(p, clock(p, api, false), api); },
  /** Another radio begins to send. */
  hears(p, message, api) {
    if (message.kind !== 'lora' || !p.mem.on || p.mem.held || !p.mem.radio) return;
    const now = clock(p, api, false), r = goOn(p, now, api);
    const a = { ...message, start: now, end: now + message.ms, level: message.dbm + antenna(p, message.mhz) - loss(message.mhz, message.way + metres(p.input.way)) + Math.random() * 2 - 1 };
    r.air.push(a); disturb(r, a); hold(r, a, now);
  },
  measure: () => ({}),
  view(m, p) {
    const r = p.mem.radio, state = !p.mem.on || !r || !isLora(r) ? '' : { [SLEEP]: 'Sleeps', [SEND]: 'Sends', [LISTEN]: 'Listens', [ONCE]: 'Listens', [SEARCH]: 'Searches' }[mode(r)] || 'Rests';
    return { off: !p.mem.on, state, news: p.mem.news || '', sf: state ? setting(r).sf : 0, mhz: state ? Math.round(setting(r).mhz * 100) / 100 : 0, warn: weak(p, 1.8, 'The LoRa radio needs 3.3 V.') || (p.mem.volts > 3.9 ? 'More than 3.9 V breaks a real LoRa radio. Connect it with 3V3, not with 5 V.' : '') };
  },
  draw: () => `${pcb(350, 246, '#1c5a78', false)}<rect x="82" y="16" width="118" height="82" rx="5" fill="#b9c2c5" stroke="#8a9499" stroke-width="2"/>${text(141, 50, 'LoRa', { class: 'part-text strong' })}${text(141, 76, '', { id: 'band' })}
    <path d="M200 40H236" stroke="#d9a441" stroke-width="4"/>${press({ toggle: 'antenna' }, 'Antenna: connect it or take it off', `<rect x="206" y="10" width="136" height="92" rx="8" fill="transparent"/><circle cx="240" cy="40" r="10" fill="#d9a441" stroke="#8f6a1d" stroke-width="2"/><g data-id="rod"><path d="M240 40V22H256" fill="none" stroke="#1b2023" stroke-width="7"/><rect x="254" y="15" width="78" height="13" rx="6" fill="#1b2023"/></g><g data-id="waves" fill="none" stroke="#ffd65c" stroke-width="3"><path d="M282 36a14 9 0 0 0 28 0M274 38a22 17 0 0 0 44 0"/></g>${text(276, 90, '', { id: 'antenna', class: 'part-text light' })}`)}
    ${text(212, 128, '', { id: 'state', class: 'part-text strong light' })}${text(212, 152, '', { id: 'news', class: 'part-text light' })}${text(212, 190, '', { id: 'far', class: 'part-text light' })}${slider('way', { min: 0, max: 4, step: 0.1, x: 106, y: 216, w: 212, label: 'How far away this radio is: 0 is 1 meter, 2 is 100 meters, 4 is 10 kilometers' })}${pads(pins)}`,
  update(root, p) {
    const v = p.view || {}, on = p.input.antenna;
    set(root, 'band', p.props.band.replace(' or ', '/')); set(root, 'antenna', on ? 'Antenna' : 'No antenna'); set(root, 'far', `${far(p.input.way)} away`); moveSlider(root, 'way', p.input.way);
    set(root, 'state', v.state ? `${v.state}, SF${v.sf}` : ''); set(root, 'news', v.news || '');
    root.querySelector('[data-id=rod]').style.display = on ? '' : 'none'; root.querySelector('[data-id=waves]').style.display = v.state === 'Sends' ? '' : 'none';
  }
};
