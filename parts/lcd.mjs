import { pads, pcb, power, row, screen, showScreen, weak } from './shared.mjs';
// Character LCD with the HD44780 chip. Two parts: one with an I2C adapter on its back, and one with single wires.

// Letters from 32 to 126, five columns each, the lowest bit is the top.
const font = `0000000000 00005f0000 0007000700 147f147f14 242a7f2a12 2313086462 3649552250 0004030000 001c224100 0041221c00 14083e0814 08083e0808 0050300000 0808080808 0060600000 2010080402
3e5149453e 00427f4000 4261514946 2141454b31 1814127f10 2745454539 3c4a494930 0171090503 3649494936 064949291e 0036360000 0056360000 0814224100 1414141414 0041221408 0201510906
324979413e 7e1111117e 7f49494936 3e41414122 7f4141221c 7f49494941 7f09090901 3e4149497a 7f0808087f 00417f4100 2040413f01 7f08142241 7f40404040 7f020c027f 7f0408107f 3e4141413e
7f09090906 3e4151215e 7f09192946 4649494931 01017f0101 3f4040403f 1f2040201f 3f4038403f 6314081463 0708700807 6151494543 007f414100 0204081020 0041417f00 0402010204 4040404040
0001020400 2054545478 7f48444438 3844444420 384444487f 3854545418 087e090102 0c5252523e 7f08040478 00447d4000 2040443d00 7f10284400 00417f4000 7c04180478 7c08040478 3844444438
7c14141408 081414187c 7c08040408 4854545420 043f444020 3c4040207c 1c2040201c 3c4030403c 4428102844 0c5050503c 4464544c44 0008364100 00007f0000 0041360800 0804080408`.split(/\s+/).map(g => g.match(/../g).map(h => parseInt(h, 16)));
const glyph = code => code >= 32 && code < 127 ? font[code - 32] : code === 223 ? [0, 6, 9, 9, 6] : code === 255 ? [255, 255, 255, 255, 255] : code === 126 ? font[94] : null;   // 223 is the degree sign

class Hd44780 {
  constructor() { this.ram = new Uint8Array(128).fill(32); this.signs = new Uint8Array(64); this.at = 0; this.toSigns = false; this.wide = true; this.half = null; this.lit = this.cursor = this.blink = false; this.right = true; this.follow = false; this.shift = 0; this.lines = 1; }
  /** The E pin went LOW. bits: D7 to D0. In 4 bit mode only the upper four count, and two of them make one byte. */
  take(rs, bits) {
    if (!this.wide) { if (this.half === null) { this.half = bits & 0xF0; return; } bits = this.half | bits >> 4; this.half = null; }
    if (rs) { if (this.toSigns) { this.signs[this.at & 63] = bits; this.at = (this.at + 1) & 63; } else { this.ram[this.at & 127] = bits; this.step(this.right ? 1 : -1); if (this.follow) this.shift += this.right ? 1 : -1; } return; }
    if (bits & 0x80) { this.at = bits & 127; this.toSigns = false; }
    else if (bits & 0x40) { this.at = bits & 63; this.toSigns = true; }
    else if (bits & 0x20) { this.wide = !!(bits & 16); this.lines = bits & 8 ? 2 : 1; }
    else if (bits & 0x10) { const way = bits & 4 ? 1 : -1; if (bits & 8) this.shift -= way; else this.step(way); }
    else if (bits & 0x08) { this.lit = !!(bits & 4); this.cursor = !!(bits & 2); this.blink = !!(bits & 1); }
    else if (bits & 0x04) { this.right = !!(bits & 2); this.follow = !!(bits & 1); }
    else if (bits & 0x02) { this.at = 0; this.shift = 0; this.toSigns = false; }
    else if (bits & 0x01) { this.ram.fill(32); this.at = 0; this.shift = 0; this.toSigns = false; this.right = true; }
  }
  step(way) { let a = this.at + way; if (way > 0) { if (a === 40) a = 64; else if (a === 104) a = 0; } else if (a === 63) a = 39; else if (a < 0) a = 103; this.at = a; }
  address(x, y, columns) { return (y % 2) * 64 + (((y > 1 ? columns : 0) + x + this.shift) % 40 + 40) % 40; }
  text(columns, lines) { return Array.from({ length: lines }, (_, y) => Array.from({ length: columns }, (_, x) => { const c = this.lit ? this.ram[this.address(x, y, columns)] : 32; return c < 8 ? '#' : c === 223 ? '°' : String.fromCharCode(c); }).join('')); }
  /** One point per dot, with a gap between the signs. */
  picture(columns, lines) {
    const w = columns * 6 + 1, h = lines * 9 + 1, line = Math.ceil(w / 8), rows = Buffer.alloc(line * h), dot = (x, y) => { rows[y * line + (x >> 3)] |= 128 >> (x & 7); };
    if (this.lit) for (let y = 0; y < lines && y < (this.lines === 1 ? 1 : 4); y++) for (let x = 0; x < columns; x++) {
      const a = this.address(x, y, columns), code = this.ram[a], g = code < 16 ? null : glyph(code), here = a === this.at && !this.toSigns;
      const solid = here && this.blink && Date.now() % 1000 < 500;
      for (let r = 0; r < 8; r++) for (let c = 0; c < 5; c++) if (solid || (here && this.cursor && r === 7) || (code < 16 ? this.signs[(code & 7) * 8 + r] >> (4 - c) & 1 : g && g[c] >> r & 1)) dot(1 + x * 6 + c, 1 + y * 9 + r);
    }
    return { w, h, rows };
  }
}
const looks = { blue: [[29, 78, 216], [240, 247, 255], '#1d4ed8'], green: [[150, 190, 40], [28, 44, 18], '#96be28'] };
const sizeOf = p => (p.props.size || '16×2').split('×').map(Number);
function view(p, png, light, contrast = 1) {
  const [columns, lines] = sizeOf(p), lcd = p.mem.lcd, look = looks[p.props.color];
  if (!p.mem.on || !lcd) return { off: !p.mem.on, light: 0 };
  const pic = lcd.picture(columns, lines), key = pic.rows.toString('latin1');
  if (p.mem.key !== key || p.mem.look !== p.props.color) { p.mem.key = key; p.mem.look = p.props.color; p.mem.image = png(pic.w, pic.h, pic.rows, look); }
  return { image: p.mem.image, text: lcd.text(columns, lines), light, contrast };
}
const face = (p, x, y, w, h) => `<rect x="${x - 12}" y="${y - 12}" width="${w + 24}" height="${h + 24}" rx="4" fill="#12181b"/>${screen(x, y, w, h, looks[p.props.color][2])}<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#0b1418" data-id="dark" pointer-events="none"/>`;
function update(root, p) { showScreen(root, p.view.image); root.querySelector('[data-id=dark]').style.opacity = p.view.image ? 0.55 * (1 - (p.view.light ?? 0)) : 0.62; root.querySelector('[data-id=screen]').style.opacity = p.view.contrast ?? 1; }
const color = { label: 'Color', options: ['blue', 'green'], value: 'blue' };

const back = row({ gnd: 'GND', vcc: 'VCC', sda: 'SDA', scl: 'SCL' }, 'left', 8, 40, 28);
export const lcd = {
  type: 'lcd', label: 'LCD 16×2 or 20×4 (I2C)', group: 'Displays', size: p => sizeOf(p)[1] === 4 ? [472, 210] : [420, 156], pins: back,
  props: { size: { label: 'Size', options: ['16×2', '20×4'], value: '16×2' }, address: { label: 'Address', options: ['0x27', '0x3F'], value: '0x27' }, color },
  solve(c, p) { c.resistor('vcc', 'gnd', p.mem.back ? 180 : 3000); c.resistor('sda', 'vcc', 4700); c.resistor('scl', 'vcc', 4700); },
  after: (c, p) => power(c, p, 4.3),
  i2c: {
    address: p => Number(p.props.address),
    // The adapter has eight outputs: RS, RW, E, light, D4 to D7.
    write(p, bytes, api) {
      const lcd = p.mem.lcd ||= new Hd44780();
      for (const b of bytes) {
        if ((p.mem.last & 4) && !(b & 4) && !(p.mem.last & 2)) lcd.take(p.mem.last & 1, p.mem.last & 0xF0);
        if (!!(b & 8) !== !!p.mem.back) { p.mem.back = !!(b & 8); api.changed(); }
        p.mem.last = b;
      }
    },
    read: (p, count) => Array(count).fill(p.mem.last & 0x0F)
  },
  view: (m, p, { png }) => ({ ...view(p, png, p.mem.back ? 1 : 0), warn: weak(p, 4.3, 'The LCD needs 5 V. Use the VIN pin.') }),
  draw(p) { const [w, h] = this.size(p), [columns, lines] = sizeOf(p); return pcb(w, h, '#1c6b43') + face(p, 74, 28, columns === 20 ? 370 : 318, lines === 4 ? 152 : 98) + pads(back); },
  update
};

const wires = { ...row({ vss: 'VSS', vdd: 'VDD', v0: 'V0', rs: 'RS', rw: 'RW', e: 'E', d0: 'D0', d1: 'D1', d2: 'D2', d3: 'D3', d4: 'D4', d5: 'D5', d6: 'D6', d7: 'D7', a: 'A', k: 'K' }, 'top', 24, 10, 34) };
const data = ['d7', 'd6', 'd5', 'd4', 'd3', 'd2', 'd1', 'd0'];
export const lcdWires = {
  type: 'lcd-wires', label: 'LCD 16×2 (single wires)', group: 'Displays', size: [560, 176], pins: wires,
  props: { color },
  solve(c, p) { c.resistor('vdd', 'vss', 4000); c.resistor('vdd', 'v0', 20000); c.diode('light', 'a', 'k', 3, 60); },
  after(c, p) { power(c, p, 4.3, 'vdd', 'vss'); p.mem.v0 = c.volts('vdd', 'v0'); return false; },
  measure: c => ({ mA: c.current('light') * 1000 }),
  listens: ['rs', 'rw', 'e', ...data],
  edge(p, pin, level, api) {
    if (pin !== 'e' || level || !p.mem.on || api.level('rw') === 1) return;
    if (api.level('rw') === undefined) api.hint('The RW pin of the LCD is not connected. Connect it with GND.');
    (p.mem.lcd ||= new Hd44780()).take(api.level('rs') === 1, data.reduce((sum, d) => sum << 1 | (api.level(d) === 1 ? 1 : 0), 0));
  },
  view: (m, p, { png }) => ({ ...view(p, png, Math.min(1, m.mA / 8), Math.max(0, Math.min(1, (p.mem.v0 - 3) / 1.2))), warn: weak(p, 4.3, 'The LCD needs 5 V. Use the VIN pin.') || (p.mem.lcd?.lit && p.mem.v0 < 3.2 ? 'The contrast is too low. V0 needs a voltage near 0 V.' : '') }),
  draw: p => pcb(560, 176, '#1c6b43') + face(p, 116, 56, 328, 98) + pads(wires), update
};
