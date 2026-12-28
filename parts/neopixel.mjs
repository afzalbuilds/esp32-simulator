import { pads, power, row, text } from './shared.mjs';
// LEDs with a chip inside (WS2812). Each one takes the first three bytes and gives the rest to the next.
const shapes = { 'strip of 8': 8, 'ring of 12': 12, 'ring of 16': 16, 'matrix 8×8': 64, 'one LED': 1 };
const count = p => shapes[p.props.shape] ?? 8, ring = p => p.props.shape.startsWith('ring'), matrix = p => count(p) === 64;
const size = p => matrix(p) ? [300, 330] : ring(p) ? [270, 300] : count(p) === 1 ? [190, 130] : [396, 116];
const pins = { gnd: { x: 40, y: 0, side: 'bottom', label: 'GND' }, vcc: { x: 80, y: 0, side: 'bottom', label: '5V' }, din: { x: 120, y: 0, side: 'bottom', label: 'DIN' }, dout: { x: 164, y: 0, side: 'bottom', label: 'DOUT' } };
const place = (p, i) => {
  if (matrix(p)) return [31 + i % 8 * 34, 26 + (i >> 3) * 34, 12];
  if (ring(p)) { const n = count(p), a = i / n * 2 * Math.PI - Math.PI / 2; return [135 + 92 * Math.cos(a), 122 + 92 * Math.sin(a), n === 12 ? 17 : 14]; }
  return count(p) === 1 ? [95, 42, 24] : [30 + i * 48, 34, 16];
};
/** The eye sees weak light much brighter than its number says. */
const seen = v => Math.round(255 * (v / 255) ** 0.45);
/** Shows light number i of the colors "rrggbbrrggbb…" in the drawing. Some boards have such a light, too: see board.mjs. */
export function shine(led, glow, colors, i = 0) {
  const [r, g, b] = [0, 2, 4].map(k => parseInt(colors.slice(i * 6 + k, i * 6 + k + 2) || '0', 16)), most = Math.max(r, g, b);
  const full = v => most ? Math.round(255 * v / most) : 0, share = seen(most) / 255, mix = v => Math.round(full(v) * share + 201 * (1 - share));
  led.setAttribute('fill', most ? `rgb(${mix(r)},${mix(g)},${mix(b)})` : '#c9cfcc');
  glow.setAttribute('fill', `rgb(${full(r)},${full(g)},${full(b)})`); glow.style.opacity = most ? 0.75 * share : 0;
}
export default {
  type: 'neopixel', label: 'NeoPixel LEDs (WS2812)', group: 'Lights and sound', size,
  pins: p => { const [w, h] = p ? size(p) : [396, 116]; return Object.fromEntries(Object.entries(pins).map(([k, q], i) => [k, { ...q, x: w / 2 - 66 + i * 44, y: h - 8 }])); },
  props: { shape: { label: 'Shape', options: Object.keys(shapes), value: 'strip of 8' } },
  solve(c, p) { const mA = (p.mem.colors || []).reduce((s, v) => s + v / 255 * 12, count(p) * 0.6); c.resistor('vcc', 'gnd', 5000 / mA); },
  after: (c, p) => power(c, p, 3),
  quiet: ['din', 'dout'],
  colors(p, data, api) {
    const own = Math.min(data.length, count(p) * 3), before = p.mem.colors || [];
    p.mem.colors = [...data.subarray(0, own), ...before.slice(own)].map((v, i) => i % 3 === 0 ? (i < own ? data[i + 1] ?? 0 : v) : i % 3 === 1 ? (i < own ? data[i - 1] : v) : v);   // the order on the wire is green, red, blue
    api.changed();
    return data.subarray(own);
  },
  view: (m, p) => ({ off: !p.mem.on, colors: p.mem.on && p.mem.colors ? Buffer.from(p.mem.colors).toString('hex') : '', warn: p.mem.volts < -0.5 ? 'Plus and minus are swapped.' : '' }),
  draw(p) {
    const [w, h] = size(p), leds = Array.from({ length: count(p) }, (_, i) => { const [x, y, r] = place(p, i); return `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx="3" fill="#e8ebe8"/><circle cx="${x}" cy="${y}" r="${r * 1.9}" class="glow" data-glow="${i}"/><circle cx="${x}" cy="${y}" r="${r * 0.78}" fill="#c9cfcc" data-led="${i}"/>`; }).join('');
    const body = ring(p) ? `<circle cx="135" cy="122" r="118" fill="#14191c"/><circle cx="135" cy="122" r="66" fill="var(--mat)"/><rect x="${w / 2 - 92}" y="${h - 46}" width="184" height="43" rx="6" fill="#14191c"/>` : `<rect x="3" y="3" width="${w - 6}" height="${h - 6}" rx="8" fill="#14191c"/>`;
    return body + leds + pads(this.pins(p));
  },
  update(root, p) {
    const c = p.view.colors || '';
    if (root.last === c) return;
    root.last = c;
    for (const led of root.querySelectorAll('[data-led]')) shine(led, root.querySelector(`[data-glow="${led.dataset.led}"]`), c, +led.dataset.led);
  }
};
