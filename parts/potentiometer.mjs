import { moveSlider, set, slider, text } from './shared.mjs';
export default {
  type: 'potentiometer', label: 'Slider (potentiometer)', group: 'Inputs', size: [190, 92], analog: ['sig'],
  pins: { gnd: { x: 60, y: 86, side: 'bottom', label: 'GND' }, sig: { x: 95, y: 86, side: 'bottom', label: 'SIG' }, vcc: { x: 130, y: 86, side: 'bottom', label: 'VCC' } },
  props: { name: { label: 'Name', value: 'Slider' } },
  input: { value: 50 },
  solve(c, p) { const share = p.input.value / 100; c.resistor('vcc', 'sig', 10000 * (1 - share) + 1); c.resistor('sig', 'gnd', 10000 * share + 1); },
  measure: c => ({ v: c.volts('sig', 'gnd') }),
  view: (m, p) => ({ value: p.input.value, v: m.v }),
  draw: p => `<rect x="2" y="2" width="186" height="70" rx="9" fill="#2d4a63"/>${text(14, 20, p.props.name, { anchor: 'start', class: 'part-text light' })}${text(176, 20, '', { anchor: 'end', class: 'part-text light strong', id: 'value' })}
    ${slider('value', { min: 0, max: 100, x: 22, y: 38, w: 146, label: p.props.name })}${text(60, 66, 'GND', { class: 'part-text light small' })}${text(95, 66, 'SIG', { class: 'part-text light small' })}${text(130, 66, 'VCC', { class: 'part-text light small' })}`,
  update(root, p) { moveSlider(root, 'value', p.input.value); set(root, 'value', `${p.input.value} %`); }
};
