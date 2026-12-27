import { moveSlider, pads, pcb, power, press, row, set, slider, text, weak } from './shared.mjs';
// Modules that talk: card reader, memory card, satellite receiver, remote control, and a terminal for a serial port.

/** A second Serial Monitor, for Serial1 and Serial2. */
const tp = row({ rx: 'RX', tx: 'TX', gnd: 'GND' }, 'left', 8, 48, 34);
export const terminal = {
  type: 'terminal', label: 'Serial terminal', group: 'Modules', size: [360, 230], pins: tp, props: { baud: { label: 'Baud', options: ['9600', '19200', '38400', '57600', '115200'], value: '9600' } }, input: { line: '' }, sends: 'line',
  solve() {}, measure: () => ({}),
  uart: { baud: p => +p.props.baud, receive(p, bytes) { p.mem.text = ((p.mem.text || '') + Buffer.from(bytes).toString('latin1')).replace(/\r/g, '').slice(-600); } },
  onInput(p, key, api) { if (p.input.line) { api.uart([...Buffer.from(`${p.input.line}\n`, 'utf8')]); p.input.line = ''; } },
  view: (m, p) => ({ text: p.mem.text || '' }),
  draw: () => `${pcb(360, 230, '#39424a', false)}<rect x="64" y="12" width="284" height="206" rx="6" fill="#0d1518"/>${[0, 1, 2, 3, 4, 5, 6, 7].map(i => text(74, 38 + i * 24, '', { anchor: 'start', class: 'part-text screen-text', id: `line${i}` })).join('')}${pads(tp)}`,
  update(root, p) { const lines = (p.view.text || '').split('\n').flatMap(l => l.match(/.{1,32}/g) || ['']), last = lines.at(-1) === '' ? lines.slice(-9, -1) : lines.slice(-8); for (let i = 0; i < 8; i++) set(root, `line${i}`, last[i] || ''); }
};

const gp = row({ vcc: 'VCC', rx: 'RX', tx: 'TX', gnd: 'GND' }, 'left', 8, 40, 30);
const nmea = (name, ...fields) => { const s = [name, ...fields].join(','); return `$${s}*${[...s].reduce((x, c) => x ^ c.charCodeAt(0), 0).toString(16).toUpperCase().padStart(2, '0')}\r\n`; };
const angle = (v, digits) => { const a = Math.abs(v), d = Math.floor(a); return `${String(d).padStart(digits, '0')}${((a - d) * 60).toFixed(5).padStart(8, '0')}`; };
export const gps = {
  type: 'gps', label: 'GPS receiver (NEO-6M)', group: 'Modules', size: [290, 172], pins: gp,
  props: { latitude: { label: 'Latitude', value: 48.8584 }, longitude: { label: 'Longitude', value: 2.2945 }, height: { label: 'Height m', value: 35 } }, input: { sky: true, speed: 0 },
  solve(c, p) { c.resistor('vcc', 'gnd', 75); if (p.mem.on) c.source('tx', 'gnd', 3.3, 200); },
  after: (c, p) => power(c, p, 2.9),
  uart: { baud: () => 9600, receive() {} },
  tick(p, api) {
    const now = new Date(), second = Math.floor(now / 1000);
    if (!p.mem.on || p.mem.second === second) return;
    p.mem.second = second;
    const time = `${now.toISOString().slice(11, 19).replaceAll(':', '')}.00`, day = `${now.toISOString().slice(8, 10)}${now.toISOString().slice(5, 7)}${now.toISOString().slice(2, 4)}`, { latitude: la, longitude: lo, height } = p.props;
    const place = p.input.sky ? [angle(la, 2), la < 0 ? 'S' : 'N', angle(lo, 3), lo < 0 ? 'W' : 'E'] : ['', '', '', ''];
    api.uart([...Buffer.from(nmea('GPRMC', time, p.input.sky ? 'A' : 'V', ...place, p.input.sky ? (p.input.speed / 1.852).toFixed(2) : '', p.input.sky ? '90.00' : '', day, '', '', p.input.sky ? 'A' : 'N')
      + nmea('GPGGA', time, ...place, p.input.sky ? 1 : 0, p.input.sky ? '08' : '00', p.input.sky ? '0.95' : '99.99', p.input.sky ? (+height).toFixed(1) : '', 'M', p.input.sky ? '46.9' : '', 'M', '', ''))]);
    api.show();
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, blink: p.mem.on && p.input.sky && !!((p.mem.second || 0) % 2), warn: weak(p, 2.9, '') }),
  draw: () => `${pcb(290, 172, '#1f5f9e')}<rect x="72" y="18" width="78" height="70" rx="4" fill="#cfd6d8"/>${text(111, 50, 'NEO-6M', { class: 'part-text small' })}${text(111, 70, 'GPS', { class: 'part-text small' })}<circle cx="166" cy="28" r="6" class="lamp" data-id="lamp"/>
    ${press({ toggle: 'sky' }, 'Can see the sky', `<rect x="164" y="48" width="114" height="34" rx="17" class="pill" data-id="pill"/>${text(221, 70, '', { class: 'part-text strong', id: 'sky' })}`)}
    ${text(72, 118, 'Speed', { anchor: 'start', class: 'part-text light small' })}${text(274, 118, '', { anchor: 'end', class: 'part-text light strong', id: 'speed' })}${slider('speed', { min: 0, max: 130, x: 84, y: 140, w: 178, label: 'Speed in kilometers per hour' })}${pads(gp)}`,
  update(root, p) { moveSlider(root, 'speed', p.input.speed); set(root, 'speed', `${p.input.speed} km/h`); set(root, 'sky', p.input.sky ? 'Open sky' : 'No sky'); root.querySelector('[data-id=pill]').classList.toggle('on', !!p.input.sky); root.querySelector('[data-id=lamp]').classList.toggle('on', !!p.view.blink); }
};

/** An infrared receiver, and a remote control for it. NEC code: a long start, then address and command, each one twice, the second time turned around. */
const remote = { 'CH−': 0x45, CH: 0x46, 'CH+': 0x47, '⏮': 0x44, '⏭': 0x40, '⏯': 0x43, '−': 0x07, '+': 0x15, EQ: 0x09, 0: 0x16, '100+': 0x19, '200+': 0x0D, 1: 0x0C, 2: 0x18, 3: 0x5E, 4: 0x08, 5: 0x1C, 6: 0x5A, 7: 0x42, 8: 0x52, 9: 0x4A };
const names = ['CH−', 'CH', 'CH+', '⏮', '⏭', '⏯', '−', '+', 'EQ', '0', '100+', '200+', '1', '2', '3', '4', '5', '6', '7', '8', '9'], say = { '⏮': 'back', '⏭': 'next', '⏯': 'play', '−': 'minus', '+': 'plus' };
const irPins = row({ out: 'OUT', gnd: 'GND', vcc: 'VCC' }, 'left', 8, 52, 34);
export const infrared = {
  type: 'infrared', label: 'Infrared receiver with remote', group: 'Modules', size: [310, 306], pins: irPins, props: {}, input: { key: '' },
  solve(c) { c.resistor('vcc', 'gnd', 3000); c.resistor('out', 'vcc', 30000); },
  after: (c, p) => power(c, p, 2.6),
  onInput(p, key, api) {
    if (!p.input.key || !p.mem.on) return;
    const bytes = [0x00, 0xFF, remote[p.input.key], remote[p.input.key] ^ 0xFF];
    api.pulses({ out: [0, 9000, 4500, ...bytes.flatMap(b => Array.from({ length: 8 }, (_, i) => [560, b >> i & 1 ? 1690 : 560]).flat()), 560] });
    p.mem.sent = Date.now();
  },
  tick(p, api) { if (p.input.key && p.mem.on && Date.now() - p.mem.sent >= 108) { p.mem.sent = Date.now(); api.pulses({ out: [0, 9000, 2250, 560] }); } },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, key: p.input.key, warn: weak(p, 2.6, '') }),
  draw: () => `${pcb(118, 160, '#22282b')}<rect x="68" y="50" width="40" height="52" rx="6" fill="#0b0f11"/><circle cx="88" cy="76" r="13" fill="#2b3236"/>${pads(irPins)}<path data-id="beam" d="M132 70q-10 6 0 14M138 62q-18 15 0 30" fill="none" stroke="#d8352a" stroke-width="4" stroke-linecap="round"/>
    <rect x="150" y="3" width="156" height="300" rx="14" fill="#f4f6f5" stroke="#9aa5a8" stroke-width="2"/>${names.map((k, i) => { const x = 178 + i % 3 * 50, y = 30 + Math.floor(i / 3) * 41; return press({ hold: 'key', value: k }, `Remote: ${say[k] || k}`, `<circle cx="${x}" cy="${y}" r="18" fill="${i < 3 ? '#b3261e' : i < 9 ? '#2f6fed' : '#22282b'}" data-key="${k}"/>${text(x, y + 5, k, { class: 'part-text light small' })}`); }).join('')}`,
  update(root, p) { root.querySelector('[data-id=beam]').style.opacity = p.view.key ? 1 : 0; for (const e of root.querySelectorAll('[data-key]')) e.style.filter = p.view.key && e.dataset.key === p.view.key ? 'brightness(1.6)' : ''; }
};

/** A memory card. Its files are a folder on this computer, see runtime/src/files.cpp. Here is only the check of the wires. */
const sdPins = row({ vcc: 'VCC', gnd: 'GND', miso: 'MISO', mosi: 'MOSI', sck: 'SCK', cs: 'CS' }, 'left', 8, 32, 25);
export const sdCard = {
  type: 'sd', label: 'microSD card', group: 'Modules', size: [230, 184], pins: sdPins, props: { size: { label: 'Size', options: ['1 GB', '4 GB', '16 GB', 'no card'], value: '4 GB' } },
  solve: c => { c.resistor('vcc', 'gnd', 2500); c.resistor('cs', 'vcc', 10000); }, after: (c, p) => power(c, p, 2.9), quiet: ['miso', 'mosi', 'sck', 'cs'],
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 2.9, '') }),
  draw: p => `${pcb(230, 184, '#1f5f9e')}<rect x="86" y="18" width="128" height="112" rx="5" fill="#c3cacc"/>${p.props.size === 'no card' ? text(150, 78, 'empty', { class: 'part-text small' }) : `<path d="M108 58h62l12 14v96h-74Z" fill="#22282b"/>${text(145, 112, 'microSD', { class: 'part-text light small' })}${text(145, 134, p.props.size, { class: 'part-text light strong' })}`}${pads(sdPins)}`
};

/** RC522 card reader. The sketch writes and reads registers over SPI. The card answers as ISO 14443 says: call, number, choice, and then blocks of 16 bytes. */
const rf = row({ sda: 'SDA', sck: 'SCK', mosi: 'MOSI', miso: 'MISO', irq: 'IRQ', gnd: 'GND', rst: 'RST', vcc: '3.3V' }, 'left', 8, 30, 24);
rf.cs = rf.sda; delete rf.sda;
const crcA = bytes => { let c = 0x6363; for (const b of bytes) { let v = (b ^ c) & 255; v = (v ^ v << 4) & 255; c = (c >> 8 ^ v << 8 ^ v << 3 ^ v >> 4) & 0xFFFF; } return [c & 255, c >> 8]; };
const cards = { card: [0xDE, 0xAD, 0xBE, 0xEF], key: [0x5A, 0x31, 0xC4, 0x07] };
const uidOf = (p, which) => { const h = String(p.props[which]).replace(/[^\da-f]/gi, ''); return h.length === 8 ? h.match(/../g).map(x => parseInt(x, 16)) : cards[which]; };
const xor = a => a.reduce((x, b) => x ^ b, 0);
const memoryOf = (p, which, uid) => {
  const all = p.kept ||= {}, id = `${which}${uid}`;
  return all[id] ||= Array.from({ length: 64 }, (_, i) => i === 0 ? [...uid, xor(uid), 0x08, 0x04, 0x00, 0, 0, 0, 0, 0, 0, 0, 0] : i % 4 === 3 ? [255, 255, 255, 255, 255, 255, 0xFF, 0x07, 0x80, 0x69, 255, 255, 255, 255, 255, 255] : Array(16).fill(0));
};
/** What the card says to these bytes. null: nothing. A number: four bits, as good (10) or not (4). */
function cardAnswers(p, d, bits) {
  const m = p.mem, which = p.input.near;
  if (!which) { m.card = null; return null; }
  if (m.card?.which !== which) m.card = { which, state: 'idle' };
  const c = m.card, uid = uidOf(p, which);
  if (d.length === 1 && bits === 7) { if (d[0] === 0x52 || (d[0] === 0x26 && c.state !== 'halt')) { c.state = 'ready'; c.open = -1; return [0x04, 0x00]; } return null; }
  if (d[0] === 0x93 && d[1] === 0x20) return c.state === 'ready' ? [...uid, xor(uid)] : null;
  if (d[0] === 0x93 && d[1] === 0x70) { if (String(d.slice(2, 6)) !== String(uid)) return null; c.state = 'active'; return [0x08, ...crcA([0x08])]; }
  if (c.state !== 'active') return null;
  if (d[0] === 0x50) { c.state = 'halt'; return null; }
  const memory = memoryOf(p, which, uid);
  if (c.write !== undefined) { const at = c.write; c.write = undefined; if (d.length !== 18) return 4; memory[at] = d.slice(0, 16); return 10; }
  if ((d[0] === 0x30 || d[0] === 0xA0) && c.open !== d[1] >> 2) return 4;
  if (d[0] === 0x30) { const b = [...memory[d[1] & 63]]; if (d[1] % 4 === 3) b.fill(0, 0, 6); return [...b, ...crcA(b)]; }
  if (d[0] === 0xA0) { if (!d[1]) return 4; c.write = d[1] & 63; return 10; }
  return 4;
}
export const rfid = {
  type: 'rfid', label: 'RFID card reader (RC522)', group: 'Modules', size: [330, 222], pins: rf,
  props: { card: { label: 'Card number', value: 'DE AD BE EF' }, key: { label: 'Key ring number', value: '5A 31 C4 07' } }, input: { near: '' },
  solve(c) { c.resistor('vcc', 'gnd', 250); c.resistor('rst', 'vcc', 100000); },
  after(c, p) { const changed = power(c, p, 2.9); p.mem.high = c.volts('vcc', 'gnd') > 3.9; return changed; },
  quiet: ['irq'], listens: ['rst'],
  edge(p, pin, level) { if (pin === 'rst') { p.mem.reg = null; p.mem.down = level === 0; } },
  spi: {
    answers: true,
    select(p) { p.mem.first = true; return 0; },
    byte(p, b) {
      const m = p.mem;
      if (!m.on || m.down) return 0;
      if (m.first) { m.first = false; m.reading = b >> 7; m.at = b >> 1 & 63; return m.reading ? read(p, m.at) : 0; }
      if (!m.reading) { write(p, m.at, b); return 0; }
      m.at = b >> 1 & 63;
      return b & 0x80 ? read(p, m.at) : 0;
    }
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, near: p.input.near, warn: p.mem.high ? 'This reader needs 3.3 V. With 5 V it breaks.' : '' }),
  draw: () => `${pcb(330, 222, '#1f5f9e')}${pads(rf)}<path d="M84 18h222v110H84ZM94 28h202v90H94ZM104 38h182v70H104Z" fill="none" stroke="#cfd6d8" stroke-width="2.5"/>${text(195, 80, '', { class: 'part-text light strong', id: 'state' })}
    ${press({ hold: 'near', value: 'card' }, 'Hold the card to the reader', `<rect x="84" y="144" width="106" height="62" rx="8" fill="#f4f6f5" stroke="#9aa5a8" stroke-width="2" data-near="card"/>${text(137, 180, 'Card', { class: 'part-text strong' })}`)}
    ${press({ hold: 'near', value: 'key' }, 'Hold the key ring to the reader', `<circle cx="260" cy="175" r="33" fill="#2f6fed" stroke="#1c4d91" stroke-width="3" data-near="key"/>${text(260, 180, 'Key ring', { class: 'part-text light small' })}`)}`,
  update(root, p) { set(root, 'state', { card: 'reads the card', key: 'reads the key ring' }[p.view.near] || 'hold a card here'); for (const e of root.querySelectorAll('[data-near]')) e.style.filter = p.view.near === e.dataset.near ? 'brightness(.82)' : ''; }
};
const COMMAND = 0x01, IRQ = 0x04, DIVIRQ = 0x05, ERROR = 0x06, STATUS2 = 0x08, FIFO = 0x09, LEVEL = 0x0A, CONTROL = 0x0C, FRAMING = 0x0D, AUTOTEST = 0x36, VERSION = 0x37;
/** What a good chip of version 2 answers to its self test. From the data sheet MFRC522 of NXP, chapter 16.1.1. */
const selfTest = '00eb66ba57bf2395d0e30d3d27895cde9d3ba700215b8982513aeb020ca500497c844db3ccd21b815d4876d5716121a986968338cf9d5b6ddc15ba3e7d953b2f'.match(/../g).map(h => parseInt(h, 16));
const fresh = () => ({ r: new Uint8Array(64), fifo: [] });
function read(p, n) { const g = p.mem.reg ||= fresh(); return n === FIFO ? g.fifo.shift() ?? 0 : n === LEVEL ? g.fifo.length : n === VERSION ? 0x92 : g.r[n]; }
function write(p, n, v) {
  const g = p.mem.reg ||= fresh(), { r } = g;
  if (n === IRQ || n === DIVIRQ) { r[n] = v & 0x80 ? r[n] | v & 0x7F : r[n] & ~v; return; }
  if (n === FIFO) { if (g.fifo.length < 64) g.fifo.push(v); return; }
  if (n === LEVEL) { if (v & 0x80) g.fifo = []; return; }
  if (n !== VERSION) r[n] = v;
  if (n === COMMAND) {
    const command = v & 15;
    if (command === 15) { p.mem.reg = fresh(); return; }
    if (command === 3 && (r[AUTOTEST] & 15) === 9) g.fifo = [...selfTest];
    else if (command === 3) { const [low, high] = crcA(g.fifo); r[0x22] = low; r[0x21] = high; g.fifo = []; r[DIVIRQ] |= 4; }
    if (command === 14) {   // open a sector with its key
      const [which, block, ...rest] = g.fifo, c = p.mem.card, ok = p.input.near && c?.state === 'active' && c.which === p.input.near;
      g.fifo = [];
      const key = ok && memoryOf(p, c.which, uidOf(p, c.which))[block | 3], good = ok && String(rest.slice(0, 6)) === String(which === 0x60 ? key.slice(0, 6) : key.slice(10));
      if (good) { c.open = block >> 2; r[STATUS2] |= 8; r[IRQ] |= 0x10; } else { if (c) c.state = 'halt'; r[IRQ] |= 1; }
      r[COMMAND] = 0;
    }
  }
  if (n === FRAMING && v & 0x80 && (r[COMMAND] & 15) === 12) {
    const answer = cardAnswers(p, g.fifo, v & 7);
    g.fifo = []; r[ERROR] = 0; r[FRAMING] &= 0x7F; r[CONTROL] = 0;
    if (answer === null) r[IRQ] |= 1;
    else { g.fifo = typeof answer === 'number' ? [answer] : answer; r[CONTROL] = typeof answer === 'number' ? 4 : 0; r[IRQ] |= 0x30; }
  }
}
