import { boardOf, boards, usual } from './boards/index.mjs';
import { text } from './shared.mjs';
// The ESP32 board. Its setting "model" says which one it is: see parts/boards. This file has what all of them share.

/** Real hardware mode: how the flash memory of 4 MB is shared between the program and its files. The names are from the menu "Partition Scheme" of
 *  the Arduino IDE. Behind them: the table of the ESP32 package, and the most bytes for the program. */
export const schemes = {
  'Default 4MB with spiffs (1.2MB APP/1.5MB SPIFFS)': ['default', 0x140000],
  'Default 4MB with ffat (1.2MB APP/1.5MB FATFS)': ['default_ffat', 0x140000],
  'Minimal SPIFFS (1.9MB APP with OTA/128KB SPIFFS)': ['min_spiffs', 0x1E0000],
  'No OTA (2MB APP/2MB SPIFFS)': ['no_ota', 0x200000],
  'Huge APP (3MB No OTA/1MB SPIFFS)': ['huge_app', 0x300000]
};

export default {
  type: 'board', label: usual, group: null, size: p => boardOf(p).size, pins: p => boardOf(p).pins, title: p => boardOf(p).name,
  // Without a value: a project that says nothing has the usual board, and its circuit.json stays as it is.
  props: { model: { label: 'Board', options: [...boards.keys()] }, scheme: { label: 'Partition Scheme', options: Object.keys(schemes) } }, input: { boot: false },
  solve(c, p) {
    const b = boardOf(p), plus = p.volts ?? 3.3, [ground, ...more] = b.grounds, light = b.led && b.printed.get(b.led.gpio), button = b.printed.get(b.boot);   // plus: less with an empty battery, see server/faults.mjs
    for (const pin of more) c.resistor(ground, pin, 0.01);
    for (const pin of b.plus3) c.source(pin, ground, plus, 0.2);
    for (const pin of b.plus5) c.source(pin, ground, p.volts ? plus + 0.5 : 5, 0.3);
    if (b.pins.EN) c.source('EN', ground, plus, 10000);
    c.source(button, ground, plus, 10000);
    if (p.input.boot) c.resistor(button, ground, 0.1);
    for (const name of Object.keys(b.pins)) {
      const n = b.gpio[name], io = n === null ? null : p.gpio[n];
      if (!io) continue;
      if (io.volts !== undefined) c.source(name, ground, io.volts, 50);
      else if (io.drive !== null) c.source(name, ground, io.drive ? plus : 0, 25);
      else if (io.pull === 'up') c.source(name, ground, plus, 45000);
      else if (io.pull === 'down') c.resistor(name, ground, 45000);
      c.probe(name);
    }
    if (light && p.gpio[b.led.gpio]) c.diode('led', b.led.on ? light : b.plus3[0], b.led.on ? ground : light, b.led.volts, b.led.ohms);   // the light on the board
  },
  measure(c, p) { const { led } = boardOf(p), io = led && p.gpio[led.gpio]; return { led: io && io.drive !== null ? c.current('led') * 1000 : 0 }; },
  view(m, p) { const { led } = boardOf(p); return led ? { led: Math.min(1, Math.sqrt(Math.max(0, m.led) / (led.full ?? 920 * (3.3 - led.volts) / led.ohms))) } : {}; },
  draw(p) {
    const b = boardOf(p);
    return `${b.draw()}${Object.entries(b.pins).filter(([, q]) => !q.hidden).map(([n, q]) => `<circle cx="${q.x}" cy="${q.y}" r="6.5" class="pad" data-level="${n}"/>${text(q.side === 'left' ? 25 : b.width - 25, q.y + 5, q.label, { anchor: q.side === 'left' ? 'start' : 'end', class: 'part-text light pin-name' })}`).join('')}`;
  },
  update(root, p) {
    const { led } = boardOf(p), light = p.view.led || 0;
    if (led) {
      root.querySelector('[data-id=led]').setAttribute('fill', led.colors[+(light > 0.05)]);
      root.querySelector('[data-id=glow]').style.opacity = light * 0.75;
    }
    for (const pad of root.querySelectorAll('[data-level]')) pad.dataset.state = p.levels?.[pad.dataset.level] ?? '';
  }
};
