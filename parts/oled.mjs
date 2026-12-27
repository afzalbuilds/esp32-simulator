import { pads, pcb, power, row, screen, showScreen, weak } from './shared.mjs';
// OLED display with an SSD1306 or SH1106 chip on the I2C bus. A message starts with a control byte: commands or picture data.
const pins = row({ gnd: 'GND', vcc: 'VCC', scl: 'SCL', sda: 'SDA' }, 'left', 8, 44, 28);
const extra = { 0x20: 1, 0x21: 2, 0x22: 2, 0x26: 6, 0x27: 6, 0x29: 5, 0x2A: 5, 0x81: 1, 0x8D: 1, 0xA3: 2, 0xA8: 1, 0xD3: 1, 0xD5: 1, 0xD9: 1, 0xDA: 1, 0xDB: 1, 0xAD: 1 };   // commands with more bytes
const start = sh => ({ ram: new Uint8Array(132 * 8), mode: 2, col: 0, page: 0, from: 0, to: 127, top: 0, bottom: 7, line: 0, offset: 0, sh, lit: false, pump: sh, all: false, invert: false, mirror: true, flip: true, args: [], contrast: 127 });

function command(d, b) {
  if (d.want) { d.args.push(b); if (--d.want) return; } else { d.now = b; d.args = []; d.want = extra[b] || 0; if (d.want) return; }
  const c = d.now, [x, y] = d.args;
  if (c < 0x10) d.col = d.col & 0xF0 | c;
  else if (c < 0x20) d.col = d.col & 0x0F | (c & 15) << 4;
  else if (c === 0x20) d.mode = x & 3;
  else if (c === 0x21) { d.from = d.col = x & 127; d.to = y & 127; }
  else if (c === 0x22) { d.top = d.page = x & 7; d.bottom = y & 7; }
  else if (c >= 0x40 && c < 0x80) d.line = c & 63;
  else if (c === 0x81) d.contrast = x;
  else if (c === 0x8D) d.pump = !!(x & 4);
  else if (c === 0xA0 || c === 0xA1) d.mirror = c === 0xA1;
  else if (c === 0xA4 || c === 0xA5) d.all = c === 0xA5;
  else if (c === 0xA6 || c === 0xA7) d.invert = c === 0xA7;
  else if (c === 0xAE || c === 0xAF) d.lit = c === 0xAF;
  else if (c >= 0xB0 && c < 0xB8) d.page = c & 7;
  else if (c === 0xC0 || c === 0xC8) d.flip = c === 0xC8;
  else if (c === 0xD3) d.offset = x & 63;
}
function data(d, b) {
  if (d.col < 132) d.ram[d.page * 132 + d.col] = b;
  if (d.sh || d.mode === 2) { d.col = d.sh ? Math.min(d.col + 1, 132) : (d.col + 1) & 127; return; }
  if (d.mode === 0) { if (d.col++ >= d.to) { d.col = d.from; d.page = d.page >= d.bottom ? d.top : d.page + 1; } } else if (d.page++ >= d.bottom) { d.page = d.top; d.col = d.col >= d.to ? d.from : d.col + 1; }
}
const palettes = { white: [[5, 9, 11], [238, 246, 255]], blue: [[5, 9, 11], [86, 178, 255]], yellow: [[5, 9, 11], [255, 214, 64]] };

export default {
  type: 'oled', label: 'OLED display 128×64 (I2C)', group: 'Displays', size: [342, 172], pins,
  props: { address: { label: 'Address', options: ['0x3C', '0x3D'], value: '0x3C' }, height: { label: 'Lines', options: ['64', '32'], value: '64' }, chip: { label: 'Chip', options: ['SSD1306', 'SH1106'], value: 'SSD1306' }, color: { label: 'Color', options: Object.keys(palettes), value: 'white' } },
  solve(c, p) { c.resistor('vcc', 'gnd', p.mem.d?.lit ? 220 : 6000); c.resistor('sda', 'vcc', 10000); c.resistor('scl', 'vcc', 10000); },
  after: (c, p) => power(c, p, 2.7),
  i2c: {
    address: p => Number(p.props.address),
    write(p, bytes) {
      const d = p.mem.d ||= start(p.props.chip === 'SH1106');
      for (let i = 0; i < bytes.length;) {
        const control = bytes[i++], pictures = control & 0x40;
        if (control & 0x80) { if (i < bytes.length) (pictures ? data : command)(d, bytes[i++]); continue; }
        for (; i < bytes.length; i++) (pictures ? data : command)(d, bytes[i]);
      }
      p.mem.image = null;
    },
    read: (p, count) => Array(count).fill(p.mem.d?.lit ? 0 : 0x40)
  },
  view(m, p, { png }) {
    const d = p.mem.d, lines = +p.props.height, warn = weak(p, 2.7, 'The display needs 3.3 V.');
    if (!p.mem.on || !d?.lit || !d.pump) return { off: !p.mem.on, warn };
    if (!p.mem.image) {
      const rows = Buffer.alloc(16 * lines);
      for (let y = 0; y < lines; y++) for (let x = 0; x < 128; x++) {
        const line = ((d.flip ? y : lines - 1 - y) + d.line + d.offset) & 63, col = (d.mirror ? x : 127 - x) + (d.sh ? 2 : 0);
        if (d.all || (d.ram[(line >> 3) * 132 + col] >> (line & 7) & 1) !== +d.invert) rows[y * 16 + (x >> 3)] |= 128 >> (x & 7);
      }
      p.mem.rows = rows;   // the tests read it
      p.mem.image = png(128, lines, rows, palettes[p.props.color]);
    }
    return { image: p.mem.image, warn };
  },
  /** For the tests: is this point lit? */
  pixel: (p, x, y) => !!(p.view.image && p.mem.rows?.[y * 16 + (x >> 3)] & 128 >> (x & 7)),
  draw: p => { const low = +p.props.height === 32; return `${pcb(342, 172, '#153a63')}<rect x="62" y="${low ? 48 : 14}" width="268" height="${low ? 76 : 144}" rx="4" fill="#0b1418"/>${screen(68, low ? 54 : 22, 256, low ? 64 : 128)}${pads(pins)}`; },
  update(root, p) { showScreen(root, p.view.image); }
};
