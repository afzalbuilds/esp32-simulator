import { moveSlider, set, slider, text } from './shared.mjs';
import { lux, luxText } from './sensors.mjs';
// Small parts that some boards carry. Nobody can put them into a circuit: see "carries" in parts/boards. A display for a board is in tft-touch.mjs.
const hidden = names => Object.fromEntries(names.split(' ').map(name => [name, { x: 0, y: 0, hidden: true }]));

/** A light sensor between a GPIO and GND, with 1 MΩ to 3.3 V and 1 MΩ to GND, as on the Cheap Yellow Display. So more light gives less voltage, and in a normal room it is nearly 0.
    The sensor GT36516, as its catalog pages say (lcsc.com, C2904880): 5 to 10 kΩ in light, 300 kΩ in the dark, gamma 0.5. They do not say how much light. The maker measures its other sensors at 10 lux. */
const ohms = v => Math.min(3e5, 7500 * (lux(v) / 10) ** -0.5);
export const photocell = {
  type: 'photocell', label: 'Light sensor of the board', group: null, size: [430, 40], pins: hidden('vcc gnd out'), analog: ['out'], props: {}, input: { light: 50 },
  solve(c, p) { c.resistor('vcc', 'out', 1e6); c.resistor('out', 'gnd', 1e6); c.resistor('out', 'gnd', ohms(p.input.light)); },
  measure: () => ({}), view: () => ({}),
  draw: () => `${text(0, 24, 'Light on the sensor', { anchor: 'start' })}${slider('light', { min: 0, max: 100, x: 162, y: 19, w: 170, label: 'Light on the light sensor' })}${text(352, 24, '', { anchor: 'start', class: 'part-text strong', id: 'value' })}`,
  update(root, p) { moveSlider(root, 'light', p.input.light); set(root, 'value', luxText(p.input.light)); }
};

/** The amplifier for a small speaker (SC8002B). A capacitor in front of it lets only a sound pass: a pin that stays HIGH gives nothing. On the real board both outputs move, one against the other. Here the second one stays at 0 V. */
export const amplifier = {
  type: 'amplifier', label: 'Amplifier of the board', group: null, size: [0, 0], pins: hidden('in a b gnd'), props: {}, input: {}, passes: { a: 'in', b: 'in' },
  solve(c, p) { c.resistor('in', 'gnd', 50000); c.source('a', 'gnd', p.mem.high ? 3.3 : 0, 8); c.resistor('b', 'gnd', 8); },
  after(c, p) { const high = c.frequency('in') > 20 && c.volts('in', 'gnd') > 1.6, changed = high !== !!p.mem.high; p.mem.high = high; return changed; },
  measure: () => ({}), view: () => ({}), draw: () => ''
};
