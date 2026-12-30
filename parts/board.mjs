import { boardOf, boards, numberings, usbModes, usual } from './boards/index.mjs';
import { highOf } from './boards/chips.mjs';
import { everyScheme } from './boards/schemes.mjs';
import neopixel, { shine } from './neopixel.mjs';
import { lying, press, text } from './shared.mjs';
// The ESP32 board. Its setting "model" says which one it is: see parts/boards. This file has what all of them share.
const three = ['red', 'green', 'blue'];
/** The light behind a transistor is on while its pin is HIGH, whoever makes it HIGH. The pull-down resistor there is so weak that nobody else feels it. */
const weak = 976000;
/** What a pin adds to the resistor behind it, when it gives a level. */
const inside = 25;
/** The colors of a red light in the matrix of the Uno R4 WiFi, from dark to bright. */
const glow = Array.from({ length: 16 }, (_, i) => { const share = Math.sqrt(i / 15); return `#${[[92, 255], [58, 70], [54, 48]].map(([off, on]) => Math.round(off + (on - off) * share).toString(16).padStart(2, '0')).join('')}`; });

export default {
  type: 'board', label: usual, group: null, size: p => boardOf(p).size, pins: p => boardOf(p).pins, title: p => boardOf(p).name,
  // Without a value: a project that says nothing has the usual board, and its circuit.json stays as it is.
  props: { model: { label: 'Board', options: [...boards.keys()] }, scheme: { label: 'Partition Scheme', options: everyScheme }, numbering: { label: 'Pin Numbering', options: numberings }, usb: { label: 'USB Mode', options: usbModes }, position: { label: 'Position', options: Object.keys(lying) } }, input: { boot: false },
  solve(c, p) {
    const b = boardOf(p), plus = p.volts ?? 3.3, five = p.volts ? plus + 0.5 : 5, high = highOf(b.chip) > 4 ? five : plus, [ground, ...more] = b.grounds, light = b.led && b.printed.get(b.led.gpio), button = b.printed.get(b.boot), rail = high > 4 ? b.plus5[0] : b.plus3[0];   // plus: less with an empty battery, see server/faults.mjs
    for (const pin of more) c.resistor(ground, pin, 0.01);
    for (const pin of b.plus3) c.source(pin, ground, plus, 0.2);
    for (const pin of b.plus5) c.source(pin, ground, five, 0.3);
    if (b.reset) c.source(b.reset, ground, high, 10000);
    if (button) { c.source(button, ground, high, 10000); if (p.input.boot) c.resistor(button, ground, 0.1); }
    for (const [n, ohms] of Object.entries(b.pulls || {})) c.resistor(b.printed.get(+n), b.plus3[0], ohms);
    for (const [n, name] of b.printed) {
      const io = p.gpio[n];
      if (!io) continue;
      if (io.volts !== undefined) c.source(name, ground, io.volts, 50);
      else if (io.drive !== null) c.source(name, ground, io.drive ? high : 0, inside);
      else if (io.pull === 'up') c.source(name, ground, high, 45000);
      else if (io.pull === 'down') c.resistor(name, ground, 45000);
      c.probe(name);
    }
    if (light && b.led.transistor) c.resistor(light, ground, weak);
    else if (light && p.gpio[b.led.gpio]) c.diode('led', b.led.on ? light : b.plus3[0], b.led.on ? ground : light, b.led.volts, b.led.ohms);   // the light on the board
    if (b.trio) three.forEach((color, i) => { const n = b.trio[color], pin = b.printed.get(n); c.resistor(pin, rail, weak); if (p.gpio[n]) c.diode(color, rail, pin, b.trio.volts[i], b.trio.ohms); });
  },
  measure(c, p) {
    const { led, trio, printed, chip } = boardOf(p), io = led && p.gpio[led.gpio], mA = name => c.current(name) * 1000;
    return { led: led?.transistor ? io && c.volts(printed.get(led.gpio)) > 2 ? (highOf(chip) - led.volts) * 1000 / led.ohms : 0 : io && io.drive !== null ? mA('led') : 0, ...(trio ? Object.fromEntries(three.map(color => [color, mA(color)])) : {}) };
  },
  view(m, p) {
    const { led, trio, chip, matrix } = boardOf(p), dark = '0'.repeat(matrix ? matrix.across * matrix.down : 0), top = highOf(chip), share = (color, i) => Math.round(255 * Math.min(1, Math.max(0, m[color] || 0) * (trio.ohms + inside) / 995 / (top - trio.volts[i])));
    return { ...(led ? { led: Math.min(1, Math.sqrt(Math.max(0, m.led) / (led.full ?? 920 * (top - led.volts) / led.ohms))) } : {}), ...(p.rgb ? { colors: neopixel.view(null, p.rgb).colors } : trio ? { colors: three.map((color, i) => share(color, i).toString(16).padStart(2, '0')).join('') } : {}), ...(matrix ? { matrix: Array.from({ length: matrix.down }, (_, y) => (p.lights || dark).slice(y * matrix.across, (y + 1) * matrix.across)).join('\n') } : {}) };   // p.rgb: the light with a chip inside, see server/circuit.mjs
  },
  /** The matrix of lights on the Uno R4 WiFi: is this light on? x from the left, y from the top. */
  points: p => !!boardOf(p).matrix, pixel: (p, x, y) => parseInt(p.view.matrix?.split('\n')[y]?.[x] ?? '0', 16) > 2,
  draw(p) {
    const b = boardOf(p), look = `part-text ${b.dark ? '' : 'light '}pin-name`;
    const name = (q, gap = q.gap ?? 13) => q.upward ? `<g transform="translate(${q.x + 5} ${q.y + (q.side === 'top' ? gap : -gap)}) rotate(-90)">${text(0, 0, q.label, { anchor: q.side === 'top' ? 'end' : 'start', class: look })}</g>` : text(q.x + (q.side === 'left' ? gap : -gap), q.y + 5, q.label, { anchor: q.side === 'left' ? 'start' : 'end', class: look });
    const x = b.size[0] - 80, turn = press({ action: 'turn' }, 'Turn the board', `<rect x="${x}" y="3" width="78" height="31" rx="8" class="pill"/>${text(x + 39, 24, 'Turn')}`);
    return `${b.positions ? turn : ''}${b.transform ? `<g transform="${b.transform}">${b.draw(b.quarters)}</g>` : b.draw()}${Object.entries(b.pins).filter(([, q]) => !q.hidden).map(([n, q]) => `<circle cx="${q.x}" cy="${q.y}" r="6.5" class="pad" data-level="${n}"/>${name(q)}`).join('')}`;
  },
  update(root, p) {
    const { led, rgb, trio, matrix } = boardOf(p), light = p.view.led || 0;
    if (led) {
      root.querySelector('[data-id=led]').setAttribute('fill', led.colors[+(light > 0.05)]);
      root.querySelector('[data-id=glow]').style.opacity = light * 0.75;
    }
    if (rgb || trio) shine(root.querySelector('[data-id=rgb]'), root.querySelector('[data-id=rgb-glow]'), p.view.colors || '');
    if (matrix) [...(p.view.matrix || '').replaceAll('\n', '')].forEach((v, i) => root.querySelector(`[data-id=m${i}]`)?.setAttribute('fill', glow[parseInt(v, 16)]));
    for (const pad of root.querySelectorAll('[data-level]')) pad.dataset.state = p.levels?.[pad.dataset.level] ?? '';
  }
};
