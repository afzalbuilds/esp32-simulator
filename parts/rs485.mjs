import { SENSORS, moveSlider, pads, pcb, power, row, set, slider, text, weak } from './shared.mjs';
// RS485: a serial line over two wires, A and B, for long cables and many devices.
// The module translates between a serial port of the board and the two wires. The probe answers questions in Modbus RTU.
//
// What comes too early or too late is measured with the time of the board. The emulated chip and a busy computer can both be slow,
// so the clock of the computer would find mistakes that are not there.

/** The checksum of Modbus: two bytes, the low one first. */
export const crc16 = bytes => { let c = 0xFFFF; for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = c & 1 ? c >> 1 ^ 0xA001 : c >> 1; } return [c & 255, c >> 8]; };

const left = row({ tx: 'RO', re: 'RE', de: 'DE', rx: 'DI' }, 'left', 8, 34, 30), right = row({ vcc: 'VCC', b: 'B', a: 'A', gnd: 'GND' }, 'right', 212, 34, 30), mp = { ...left, ...right };
const least = p => p.props.chip.startsWith('MAX3485') ? 2.9 : 4.4;
/** How long so many bytes need, in microseconds. One byte has ten bits: a start bit, eight bits, a stop bit. */
const timeOf = (count, baud) => count * 1e7 / baud;
/** The emulated chip tells what it has sent up to 1.9 ms later, see uart() in server/real/core.mjs. A short message can come after its own "DE is LOW". */
const LATE = 2500;
/** After so many microseconds without a byte, the next byte belongs to a new message. */
const SILENCE = 100000;

/** The message is complete. What the board had not sent when DE went LOW is lost. */
function finish(p, api) {
  const m = p.mem, { waiting } = m;
  clearTimeout(m.timer); m.timer = null; m.waiting = null;
  if (!waiting) return;
  const over = m.low !== undefined, sent = over ? Math.max(0, Math.floor((m.low - m.high) / timeOf(1, m.baud) + 0.2)) : waiting.length;
  if (sent < waiting.length) api.hint('DE went LOW too early, so the RS485 module did not send the whole message. Call flush() before you make DE LOW: it waits until the last bit is gone.');
  if (!sent) return;
  m.sent = Date.now(); api.show();
  api.bus(waiting.slice(0, sent), m.baud, over ? Math.max(0, (m.low - m.end) / 1000) : 0);
}

/** MAX3485 (3.3 V) or MAX485 (5 V). DE HIGH: it sends. RE LOW: it listens. */
export const rs485 = {
  type: 'rs485', label: 'RS485 module', group: 'Modules', size: [220, 158], pins: mp, listens: ['de', 're'], quiet: ['a', 'b'],
  props: { chip: { label: 'Chip', options: ['MAX3485 (3.3 V)', 'MAX485 (5 V)'], value: 'MAX3485 (3.3 V)' } }, input: {},
  // Without a wire at DE and RE it does not send and does not listen.
  solve(c, p) { c.resistor('vcc', 'gnd', 3000); c.resistor('de', 'gnd', 100000); c.resistor('re', 'vcc', 100000); if (p.mem.on) c.source('tx', 'gnd', p.mem.volts, 200); },
  after: (c, p) => power(c, p, least(p)),
  uart: {
    baud: () => 0,
    receive(p, bytes, api, baud, time) {
      const m = p.mem, on = api.level('de') === 1, late = !on && time >= m.low && time - m.low < LATE;
      if (!on && !late) return api.hint('The RS485 module sends nothing, because DE is LOW. Make DE and RE HIGH, send, call flush(), and then make them LOW.');
      if (on && api.level('re') === 0) api.uart(bytes, baud);   // it hears itself
      if (m.waiting && time - m.end > SILENCE) finish(p, api);   // DE stays HIGH between two messages
      if (!m.waiting) { m.waiting = []; m.first = Date.now(); }
      m.waiting.push(...bytes); m.baud = baud;
      m.end = Math.max(m.end || 0, time) + timeOf(bytes.length, baud);
      if (late) m.timer ||= setTimeout(finish, 10, p, api);
    }
  },
  edge(p, pin, level, api) {
    const m = p.mem;
    if (pin !== 'de') return;
    if (level === 1) { finish(p, api); m.high = api.time; m.low = undefined; m.end = 0; return; }
    if (m.high === undefined && !m.waiting) return;   // DE was never HIGH: there is nothing that could be too late
    m.low = api.time; m.high ??= -Infinity;
    if (!m.waiting) return;
    if (timeOf(m.waiting.length, m.baud) > 2 * LATE) finish(p, api); else m.timer ||= setTimeout(finish, 10, p, api);
  },
  bus(p, bytes, api, baud, ago) {
    if (!p.mem.on) return;
    if (ago > 0 || api.level('de') === 1 || api.level('re') === 1) return api.hint('An answer came, but the RS485 module did not listen. Make DE and RE LOW right after flush().');
    p.mem.heard = Date.now(); api.uart(bytes, baud); api.show();
  },
  tick(p, api) {
    const m = p.mem, now = Date.now(), sent = now - m.sent < 150, heard = now - m.heard < 150;
    // A sketch that only talks can leave DE HIGH for ever, and nothing tells the time of the board while it is silent. So this is the clock of the computer.
    // It waits long: a busy computer can stop the board for a moment in the middle of a question.
    if (m.waiting && now - m.first > 3000 + 3 * timeOf(m.waiting.length, m.baud) / 1000) finish(p, api);
    if (sent !== !!m.lamp1 || heard !== !!m.lamp2) { m.lamp1 = sent; m.lamp2 = heard; api.show(); }
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, sent: !!p.mem.lamp1, heard: !!p.mem.lamp2, warn: weak(p, least(p), 'The MAX485 needs 5 V. The MAX3485 works with 3.3 V.') }),
  draw: p => `${pcb(220, 158, '#1f5f9e', false)}<rect x="70" y="50" width="78" height="40" rx="3" fill="#20272a"/>${text(109, 75, p.props.chip.split(' ')[0], { class: 'part-text light small' })}${text(109, 30, 'RS485', { class: 'part-text light strong' })}
    <circle cx="88" cy="112" r="5" class="lamp" data-id="sent"/>${text(98, 117, 'send', { anchor: 'start', class: 'part-text light small' })}<circle cx="88" cy="134" r="5" class="lamp" data-id="heard"/>${text(98, 139, 'receive', { anchor: 'start', class: 'part-text light small' })}${pads(mp)}`,
  update(root, p) { root.querySelector('[data-id=sent]').classList.toggle('on', !!p.view.sent); root.querySelector('[data-id=heard]').classList.toggle('on', !!p.view.heard); }
};

// A soil probe with the registers of the Seeed Studio S-Soil MT-02, from its user manual V2.1.
// The manual does not say how it refuses a question. Here it does what the Modbus standard says: 1 = unknown function, 2 = unknown register, 3 = wrong value.
const pp = row({ a: 'A', b: 'B', vcc: 'V+', gnd: 'GND' }, 'top', 54, 8, 44);
const speeds = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200];
const SOIL = 0x20, ADDRESS = 0x200, BAUD = 0x201, BITS = 0x204, DELAY = 0x206;
/** The registers for writing, each with its lowest and highest value. What the simulator cannot do (parity, Modbus ASCII, sending without a question) stays as it is. */
const limits = { [SOIL]: [0, 3], [ADDRESS]: [1, 247], [BAUD]: [0, 7], 0x202: [0, 0], 0x203: [0, 0], [BITS]: [1, 1], 0x205: [0, 0], [DELAY]: [0, 255], 0x207: [0, 0] };
const PAUSE = 30;   // milliseconds until it answers. The manual only says "less than 1 second"
/** The settings stay without power. A new address and a new speed count after the next start, as in the real probe. */
function settings(p) {
  const { address, baud } = p.props;
  if (p.kept?.address !== address || p.kept?.baud !== baud) { p.kept = { address, baud, saved: { [SOIL]: 0, [ADDRESS]: Math.min(247, Math.max(1, Math.round(+address) || 1)), [BAUD]: speeds.indexOf(+baud), 0x202: 0, 0x203: 0, [BITS]: 1, 0x205: 0, [DELAY]: 0, 0x207: 0 } }; p.mem.now = null; }
  const { saved } = p.kept;
  p.mem.now ||= { address: saved[ADDRESS], baud: speeds[saved[BAUD]] };
  return { saved, ...p.mem.now };
}
const word = v => [v >> 8 & 255, v & 255], at = (q, i) => q[i] << 8 | q[i + 1];
/** The answer to a question. Both without the checksum. */
function answer(p, q, saved) {
  const [who, what] = q, first = at(q, 2), no = why => [who, what | 0x80, why];
  if (what === 3 || what === 4) {
    const water = Math.round(p.input.moisture * 100), values = { 0: Math.round(p.input.celsius * 100), 1: water, 2: 0, 3: 0, 4: water, 5: 0, 6: 0, 7: 0, ...(what === 3 ? saved : {}) };
    const list = Array.from({ length: Math.min(at(q, 4), 125) }, (_, i) => values[first + i]);
    return !list.length || list.includes(undefined) ? no(2) : [who, what, list.length * 2, ...list.flatMap(word)];
  }
  if (what !== 6 && what !== 16) return no(1);
  const list = (what === 6 ? [at(q, 4)] : Array.from({ length: q[6] >> 1 }, (_, i) => at(q, 7 + 2 * i))).map((v, i) => [first + i, v]);
  if (!list.length || list.some(([n]) => !limits[n])) return no(2);
  if (list.some(([n, v]) => v < limits[n][0] || v > limits[n][1])) return no(3);
  for (const [n, v] of list) saved[n] = v;
  return q.slice(0, 6);
}
export const soilProbe = {
  type: 'soilprobe', label: 'Soil probe (RS485, Modbus)', group: SENSORS.more, size: [240, 300], pins: pp, quiet: ['a', 'b'],
  props: { address: { label: 'Address', value: 1 }, baud: { label: 'Baud', options: speeds.map(String), value: '9600' } }, input: { moisture: 30, celsius: 20 },
  solve(c) { c.resistor('vcc', 'gnd', 600); }, after: (c, p) => power(c, p, 3.6),
  bus(p, bytes, api, baud, ago) {
    if (!p.mem.on) return;
    const now = settings(p), q = bytes.slice(0, -2);
    if (baud !== now.baud) return api.hint(`The soil probe works with ${now.baud} baud, but the sketch uses ${baud}.`);
    // Broken, or a question to somebody else: silence
    if (q.length < 6 || q.length !== (q[1] === 16 ? 7 + q[6] : 6) || q[0] !== now.address || crc16(q).join() !== bytes.slice(-2).join()) return;
    const say = answer(p, q, now.saved), wait = PAUSE + now.saved[DELAY] * 10 - ago;
    setTimeout(() => { if (p.mem.on) api.bus([...say, ...crc16(say)], baud, Math.max(0, -wait)); }, Math.max(0, wait));
  },
  measure: () => ({}), view: (m, p) => { const now = settings(p); return { off: !p.mem.on, address: p.mem.on ? now.address : now.saved[ADDRESS], warn: weak(p, 3.6, 'The probe needs 3.6 V or more. Use the VIN pin.') }; },
  draw: () => `<rect x="34" y="32" width="172" height="104" rx="12" fill="#22282b"/>${text(120, 82, 'RS485 soil probe', { class: 'part-text light strong' })}${text(120, 106, '', { class: 'part-text light small', id: 'address' })}
    ${Object.values(pp).map(({ x }, i) => `<path d="M${x} 10V34" stroke="${['#e0b000', '#f4f6f5', '#d8352a', '#111'][i]}" stroke-width="6"/>`).join('')}
    <path d="M76 136v96M120 136v112M164 136v96" stroke="#b9c2c5" stroke-width="8" stroke-linecap="round"/><path d="M4 152Q60 140 120 152T236 152V288a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8Z" fill="#7b5638" fill-opacity=".88" data-id="soil"/>
    ${text(120, 180, '', { class: 'part-text light strong', id: 'water' })}${slider('moisture', { min: 0, max: 60, x: 40, y: 202, w: 160, label: 'Water in the soil in percent' })}
    ${text(120, 244, '', { class: 'part-text light strong', id: 'warm' })}${slider('celsius', { min: -10, max: 50, x: 40, y: 266, w: 160, label: 'Soil temperature in degrees Celsius' })}
    ${Object.values(pp).map(({ x, y, label }) => `<circle cx="${x}" cy="${y}" r="6" class="pad"/>${text(x, 48, label, { class: 'part-text small light' })}`).join('')}`,
  update(root, p) {
    moveSlider(root, 'moisture', p.input.moisture); moveSlider(root, 'celsius', p.input.celsius);
    set(root, 'water', `${p.input.moisture} % water`); set(root, 'warm', `${p.input.celsius} °C`); set(root, 'address', `address ${p.view.address ?? p.props.address}`);
    const k = p.input.moisture / 60; root.querySelector('[data-id=soil]').setAttribute('fill', `rgb(${[156, 118, 82].map((v, i) => Math.round(v - k * [66, 54, 40][i])).join(',')})`);
  }
};
