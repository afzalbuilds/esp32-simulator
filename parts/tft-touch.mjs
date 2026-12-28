import { glass, lying, pads, power, row, screen, showFinger, turned, usualPosition } from './shared.mjs';
import tft from './tft.mjs';
// A color display with a touch panel. The display is the ILI9341 of tft.mjs. The panel is two thin foils: a finger presses them together, and the chip
// XPT2046 measures where. It has its own pins for the SPI bus: a sketch can use the same bus for both chips, or a second one.
// Pins: the module "2.8inch SPI Module ILI9341" (MSP2807), http://www.lcdwiki.com/2.8inch_SPI_Module_ILI9341_SKU:MSP2807
// Commands of the chip: data sheet XPT2046, https://www.buydisplay.com/download/ic/XPT2046.pdf
const W = 240, H = 320, big = 1.5;
/** Where the finger is, in points of the upright picture, or null. */
const finger = p => { const m = /^(\d+)[ ,]+(\d+)$/.exec(p.input.finger); return m && m[1] < W && m[2] < H ? [+m[1], +m[2]] : null; };
/** What the chip measures, from 0 to 4095. The three address bits of the command choose it: 1 is the place along the long side, 5 along the short side (from the right to the left),
    3 and 4 are for the pressure. No real panel uses the whole range, and every one has other numbers. These are common ones, and the finger always presses with the same force. */
function measure(p, what) {
  const at = finger(p);
  return Math.round({ 1: at ? 200 + 3500 * (at[1] + 0.5) / H : 0, 5: at ? 240 + 3560 * (W - 0.5 - at[0]) / W : 4095, 3: at ? 900 : 0, 4: at ? 3500 : 4095 }[what] ?? 0);
}
/** T_IRQ is LOW while a finger is there, and while the chip measures. After a command with the lowest bit 1 it stays HIGH, until a command with a 0 there. */
const irq = (p, api) => { const t = p.mem.touch ||= {}; if (p.mem.on) api.out('tirq', t.left || (!t.off && finger(p)) ? 0 : 1); };
const panel = {
  pins: { sck: 'tclk', mosi: 'tdin', miso: 'tdo', cs: 'tcs' }, answers: true,
  select(p, on, api) { Object.assign(p.mem.touch ||= {}, { left: 0, low: 0 }); irq(p, api); return 0; },
  /** A byte with a 1 at the front is a command. The answer has 12 bits (or 8). It begins one clock later, so it comes with the next two bytes. The second one can already be a new command. */
  byte(p, b, api) {
    if (!p.mem.on) return 0;
    const t = p.mem.touch ||= {}, low = t.low || 0;
    t.low = 0;
    if (t.left && !--t.left) irq(p, api);
    if (!(b & 0x80)) return low;
    const v = measure(p, b >> 4 & 7), answer = b & 8 ? v >> 4 << 7 : v << 3;
    Object.assign(t, { left: 2, low: answer & 255, off: !!(b & 1) }); irq(p, api);
    return answer >> 8;
  }
};
const pins = row({ tirq: 'T_IRQ', tdo: 'T_DO', tdin: 'T_DIN', tcs: 'T_CS', tclk: 'T_CLK', miso: 'SDO(MISO)', led: 'LED', sck: 'SCK', mosi: 'SDI(MOSI)', dc: 'DC', reset: 'RESET', cs: 'CS', gnd: 'GND', vcc: 'VCC' }, 'right', 654, 33, 26);
const long = 662, short = 404, positions = Object.fromEntries(Object.entries(lying).map(([name, quarters]) => [name, turned(quarters, long, short, pins)]));
const place = p => positions[p.props.position] || positions[usualPosition];
/** The picture and the glass over it, in points of the upright picture. */
const face = `${screen(0, 0, W, H, '#10171a')}<rect width="${W}" height="${H}" fill="#0b1114" data-id="dark" pointer-events="none"/>${glass('finger', W, H, 'Touch display: touch it with the mouse. Or move the finger with the arrow keys and press the space bar')}`;

const touch = {
  ...tft, type: 'tft-touch', label: 'Touch display (TFT, SPI)', size: p => place(p).size, pins: p => place(p).pins, turnIt: 'Click the red edge of the display and choose this position.',
  props: { position: { label: 'Position', options: Object.keys(positions), value: usualPosition } }, input: { finger: '' },
  solve(c, p) { tft.solve(c, p); this.panel(c, p); },
  panel(c, p) {
    const { on, volts, out } = p.mem, v = Math.min(3.3, volts);
    if (on) c.source('tirq', 'gnd', out?.tirq === 0 ? 0 : v, out?.tirq === 0 ? 500 : 50000);
    if (on && out?.tdo != null) c.source('tdo', 'gnd', out.tdo ? v : 0, 100);
  },
  after: (c, p) => power(c, p, 2.9),
  quiet: ['miso', 'tirq'], spi: [tft.spi, panel],
  onInput: (p, key, api) => irq(p, api),
  /** The sketch has told the display which way it lies. When that is another way than here, the picture is upside down or on its side. */
  view(m, p, tools) {
    const v = tft.view.call(this, m, p, tools), way = { 0x40: 0, 0x20: 1, 0x80: 2, 0xE0: 3 }[p.mem.d?.turn & 0xE0];
    return v.image && !v.warn && way !== undefined && (p.props.position || usualPosition) !== `for setRotation(${way})` ? { ...v, warn: `The sketch uses setRotation(${way}). ${this.turnIt}`, turn: `for setRotation(${way})` } : v;
  },
  draw(p) {
    return `<g transform="${place(p).transform}"><rect x="3" y="3" width="${long - 6}" height="${short - 6}" rx="8" fill="#b3252e"/>${[[18, 18], [18, short - 18], [long - 14, 14], [long - 14, short - 14]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="7" fill="#0004"/>`).join('')}${[0, 1, 2, 3].map(i => `<circle cx="16" cy="${163 + i * 26}" r="5" class="pad"/>`).join('')}
      <rect x="30" y="12" width="522" height="380" rx="3" fill="#d9dddb"/><rect x="34" y="18" width="514" height="368" fill="#0b1114"/><g transform="translate(38 382) rotate(-90) scale(${big})">${face}</g></g>${pads(place(p).pins)}`;
  },
  update(root, p) { tft.update(root, p); showFinger(root, 'finger', p.input.finger); }
};
export default touch;
/** The same display without its module, for a board that carries it. There a transistor switches its light, so the pin LED takes no current. A resistor to GND keeps the light off while nobody says anything. It lies as the board lies. */
export const display = {
  ...touch, type: 'display', label: 'Display of the board', group: null, turnIt: 'Click "Turn".', dark: 'The light of the display is off. The sketch must switch it on, see "About" in the settings of the board.', size: [W, H],
  pins: Object.fromEntries(['vcc', 'gnd', 'cs', 'reset', 'dc', 'mosi', 'sck', 'led', 'miso', 'tclk', 'tcs', 'tdin', 'tdo', 'tirq'].map(name => [name, { x: 0, y: 0, hidden: true }])),
  solve(c, p) { c.resistor('vcc', 'gnd', p.mem.on ? 330 : 5000); c.resistor('reset', 'vcc', 10000); c.resistor('led', 'gnd', 10000); this.panel(c, p); },
  measure: c => ({ mA: c.volts('led', 'gnd') > 1.5 ? 20 : 0 }),
  draw: () => face
};
