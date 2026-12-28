import { pads, pcb, power, row, screen, showScreen, weak } from './shared.mjs';
// Color display on the SPI bus. Three common chips understand nearly the same commands.
// mirror: which way the glass is glued on. good: the bits of the color order and the inversion that give true colors.
const models = {
  'ILI9341 240×320': { w: 240, h: 320, rows: 320, up: false, bgr: 8, invert: false },
  'ST7789 240×240': { w: 240, h: 240, rows: 320, up: true, bgr: 0, invert: true },
  'ST7735 128×160': { w: 128, h: 160, rows: 160, up: true, bgr: 0, invert: false }
};
const usual = 'ILI9341 240×320', modelOf = p => models[p.props.model] || models[usual];   // a display with a touch panel has no choice, see tft-touch.mjs
const pins = row({ vcc: 'VCC', gnd: 'GND', cs: 'CS', reset: 'RST', dc: 'DC', mosi: 'MOSI', sck: 'SCK', led: 'LED', miso: 'MISO' }, 'left', 8, 40, 30);
const start = p => { const m = modelOf(p); return { model: m, frame: new Uint16Array(m.w * m.rows), now: 0, args: [], x0: 0, x1: m.w - 1, y0: 0, y1: m.rows - 1, x: 0, y: 0, turn: 0, three: false, lit: false, awake: false, invert: false, scroll: 0, half: [] }; };
/** Where a point of the sketch is in the frame, for the direction that the sketch has set. */
function geometry(d) {
  const { w, rows } = d.model, mx = d.turn & 0x40, my = d.turn & 0x80, swap = d.turn & 0x20;
  const col = mx ? [w - 1, -1] : [0, 1], line = my ? [rows - 1, -w] : [0, w];   // start and step
  return { base: col[0] + (my ? (rows - 1) * w : 0), dx: swap ? line[1] : col[1], dy: swap ? col[1] : line[1], maxX: swap ? rows : w, maxY: swap ? w : rows };
}
function finish(d) {   // a command has all its bytes
  const a = d.args, pair = i => a[i] << 8 | a[i + 1];
  if (d.now === 0x2A && a.length === 4) { d.x0 = d.x = pair(0); d.x1 = pair(2); }
  else if (d.now === 0x2B && a.length === 4) { d.y0 = d.y = pair(0); d.y1 = pair(2); }
  else if (d.now === 0x36 && a.length === 1) { d.turn = a[0]; d.place = geometry(d); }
  else if (d.now === 0x3A && a.length === 1) d.three = (a[0] & 7) === 6;
  else if (d.now === 0x37 && a.length === 2) d.scroll = pair(0);
}
function command(d, c) {
  d.now = c; d.args = [];
  if (c === 0x2C) { d.x = d.x0; d.y = d.y0; d.half = []; }
  else if (c === 0x01) { Object.assign(d, { lit: false, awake: false, invert: false, turn: 0, scroll: 0 }); d.place = geometry(d); }
  else if (c === 0x11 || c === 0x10) d.awake = c === 0x11;
  else if (c === 0x28 || c === 0x29) d.lit = c === 0x29;
  else if (c === 0x20 || c === 0x21) d.invert = c === 0x21;
}
function pixels(d, bytes) {
  const size = d.three ? 3 : 2, g = d.place ||= geometry(d), { frame } = d;
  let i = 0;
  if (d.half.length) { while (d.half.length < size && i < bytes.length) d.half.push(bytes[i++]); if (d.half.length < size) return; put(d.half, 0); d.half = []; }
  for (; i + size <= bytes.length; i += size) put(bytes, i);
  while (i < bytes.length) d.half.push(bytes[i++]);
  function put(b, at) {
    if (d.x < g.maxX && d.y < g.maxY) frame[g.base + d.x * g.dx + d.y * g.dy] = size === 2 ? b[at] << 8 | b[at + 1] : (b[at] & 0xF8) << 8 | (b[at + 1] & 0xFC) << 3 | b[at + 2] >> 3;
    if (++d.x > d.x1) { d.x = d.x0; if (++d.y > d.y1) d.y = d.y0; }
  }
}
export default {
  type: 'tft', label: 'TFT color display (SPI)', group: 'Displays', dark: 'The light is off. Connect LED with 3V3.', size: p => { const m = modelOf(p); return m.w === 128 ? [330, 372] : m.h === 240 ? [350, 312] : [350, 392]; }, pins,
  props: { model: { label: 'Type', options: Object.keys(models), value: usual } },
  solve(c, p) { c.resistor('vcc', 'gnd', p.mem.on ? 330 : 5000); c.diode('light', 'led', 'gnd', 2.7, 30); c.resistor('reset', 'vcc', 10000); },
  after: (c, p) => power(c, p, 2.9),
  measure: c => ({ mA: c.current('light') * 1000 }),
  listens: ['dc', 'reset'], quiet: ['miso'],
  edge(p, pin, level) { if (pin === 'reset' && level === 0) p.mem.d = null; },
  spi: {
    byte(p, b, api) { this.bytes(p, [b], api); },
    bytes(p, bytes, api) {
      if (!p.mem.on || api.level('reset') === 0) return;
      const d = p.mem.d ||= start(p), dc = api.level('dc');
      if (dc === undefined) return api.hint('The DC pin of the display is not connected.');
      if (!dc) for (const b of bytes) command(d, b);
      else if (d.now === 0x2C || d.now === 0x3C) pixels(d, bytes);
      else for (const b of bytes) { d.args.push(b); finish(d); }
      p.mem.image = null;
    }
  },
  view(m, p, { png }) {
    const d = p.mem.d, light = Math.min(1, Math.sqrt(m.mA / 12)), warn = weak(p, 2.9, 'The display needs 3.3 V.');
    if (!p.mem.on || !d?.lit || !d.awake) return { off: !p.mem.on, light, warn };
    if (!p.mem.image) {
      const { w, h, rows, up, bgr, invert } = d.model, out = Buffer.alloc(w * h * 3), swap = (d.turn & 8) !== bgr, flip = d.invert !== invert ? 0xFFFF : 0;
      for (let y = 0, o = 0; y < h; y++) for (let x = 0, line = ((up ? h - 1 - y : (y + d.scroll) % rows)) * w + w - 1; x < w; x++) {
        const v = d.frame[line - x] ^ flip, r = (v >> 11) * 255 / 31, g = (v >> 5 & 63) * 255 / 63, b = (v & 31) * 255 / 31;
        out[o++] = swap ? b : r; out[o++] = g; out[o++] = swap ? r : b;
      }
      p.mem.points = out;
      p.mem.image = png(w, h, out);
    }
    return { image: p.mem.image, light, warn: warn || (light < 0.05 ? this.dark : '') };
  },
  /** For the tests: the color of one point, as the eye sees it. */
  pixel(p, x, y) { const at = (y * modelOf(p).w + x) * 3; return p.view.image ? `#${p.mem.points.toString('hex', at, at + 3)}` : ''; },
  draw(p) {
    const [w, h] = this.size(p), m = modelOf(p), big = m.w === 128 ? 2 : 1, sw = m.w * big, sh = m.h * big, x = w - sw - 12, y = m.w === 128 ? 26 : (h - sh) / 2;
    return `${pcb(w, h, '#9b2226')}<rect x="${x - 6}" y="${y - 10}" width="${sw + 12}" height="${sh + 20}" rx="3" fill="#e9ecea"/>${screen(x, y, sw, sh, '#10171a')}<rect x="${x}" y="${y}" width="${sw}" height="${sh}" fill="#0b1114" data-id="dark" pointer-events="none"/>${pads(pins)}`;
  },
  update(root, p) { showScreen(root, p.view.image); root.querySelector('[data-id=dark]').style.opacity = 1 - (p.view.image ? p.view.light ?? 0 : 0.12); }
};
