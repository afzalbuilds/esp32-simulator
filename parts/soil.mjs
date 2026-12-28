import { moveSlider, SENSORS, set, slider, text } from './shared.mjs';
// Capacitive soil sensor: about 2.6 V in dry air and 1.1 V in water, so a wet plant gives a LOW number.
export default {
  type: 'soil', label: 'Soil moisture sensor', group: SENSORS.more, size: [210, 176], analog: ['out'],
  pins: { gnd: { x: 60, y: 6, side: 'top', label: 'GND' }, vcc: { x: 105, y: 6, side: 'top', label: 'VCC' }, out: { x: 150, y: 6, side: 'top', label: 'AOUT' } },
  props: { dry: { label: 'Volts when dry', value: 2.6 }, wet: { label: 'Volts when wet', value: 1.1 } },
  input: { moisture: 30 },
  solve(c, p) {
    c.resistor('vcc', 'gnd', 660);
    if (p.mem.powered) c.source('out', 'gnd', p.props.dry - (p.props.dry - p.props.wet) * p.input.moisture / 100, 1000);
  },
  after(c, p) { const on = c.volts('vcc', 'gnd') > 2.9, changed = on !== !!p.mem.powered; p.mem.powered = on; return changed; },
  measure: () => ({}),
  view: (m, p) => ({ moisture: p.input.moisture, off: !p.mem.powered }),
  draw: () => `<rect x="34" y="2" width="142" height="62" rx="6" fill="#20272a"/><path d="M82 64h46v82l-23 24-23-24Z" fill="#20272a"/><path d="M92 74v70M118 74v70M105 74v78" stroke="#5e6b6f" stroke-width="2"/>
    ${text(60, 27, 'GND', { class: 'part-text light small' })}${text(105, 27, 'VCC', { class: 'part-text light small' })}${text(150, 27, 'AOUT', { class: 'part-text light small' })}${text(105, 52, 'SOIL', { class: 'part-text light' })}
    <path d="M4 112Q55 100 105 112T206 112V166a8 8 0 0 1-8 8H12a8 8 0 0 1-8-8Z" fill="#7b5638" data-id="soil"/>
    ${slider('moisture', { min: 0, max: 100, x: 30, y: 136, w: 150, label: 'Soil moisture' })}${text(105, 165, '', { class: 'part-text light', id: 'value' })}`,
  update(root, p) { moveSlider(root, 'moisture', p.input.moisture); set(root, 'value', `Soil ${p.input.moisture} % wet`); const k = p.input.moisture / 100; root.querySelector('[data-id=soil]').setAttribute('fill', `rgb(${[156, 118, 82].map((v, i) => Math.round(v + ([70, 50, 40][i] - v) * k))})`); }
};
