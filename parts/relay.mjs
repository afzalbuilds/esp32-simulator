import { set, text } from './shared.mjs';
export default {
  type: 'relay', label: 'Relay module 5 V', group: 'Outputs', size: [180, 120],
  pins: {
    vcc: { x: 6, y: 34, side: 'left', label: 'VCC' }, gnd: { x: 6, y: 62, side: 'left', label: 'GND' }, in: { x: 6, y: 90, side: 'left', label: 'IN' },
    no: { x: 174, y: 34, side: 'right', label: 'NO' }, com: { x: 174, y: 62, side: 'right', label: 'COM' }, nc: { x: 174, y: 90, side: 'right', label: 'NC' }
  },
  props: { active: { label: 'Switches on when IN is', options: ['HIGH', 'LOW'], value: 'HIGH' } },
  solve(c, p) {
    c.resistor('in', p.props.active === 'HIGH' ? 'gnd' : 'vcc', 10000);
    c.resistor('vcc', 'gnd', p.mem.on ? 70 : 5000);
    c.resistor('com', p.mem.on ? 'no' : 'nc', 0.05);
  },
  after(c, p) {
    const supply = c.volts('vcc', 'gnd'), v = c.volts('in', 'gnd');
    const wanted = supply > 3.9 && (p.props.active === 'HIGH' ? v > 2 : v < 1.2), changed = wanted !== !!p.mem.on;
    p.mem.on = wanted; p.mem.off = supply < 3.9; p.mem.low = supply > 2 && supply < 3.9;
    return changed;
  },
  measure: () => ({}),
  view: (m, p) => ({ on: !!p.mem.on, off: p.mem.off, warn: p.mem.low ? 'The relay needs 5 V. Use the VIN pin.' : '' }),
  draw: () => `<rect x="4" y="4" width="172" height="112" rx="8" fill="#1f5f9e"/><rect x="54" y="16" width="66" height="60" rx="4" fill="#3aa0e8"/><rect x="128" y="18" width="16" height="88" rx="3" fill="#184a7c"/>
    ${text(87, 42, 'RELAY', { class: 'part-text light small' })}${text(87, 60, '5 V', { class: 'part-text light small' })}<circle cx="64" cy="96" r="7" class="lamp" data-id="lamp"/>${text(78, 101, 'OFF', { anchor: 'start', class: 'part-text light strong', id: 'state' })}
    ${text(15, 39, 'VCC', { anchor: 'start', class: 'part-text light small' })}${text(15, 67, 'GND', { anchor: 'start', class: 'part-text light small' })}${text(15, 95, 'IN', { anchor: 'start', class: 'part-text light small' })}
    ${text(165, 39, 'NO', { anchor: 'end', class: 'part-text light small' })}${text(167, 67, 'COM', { anchor: 'end', class: 'part-text light small' })}${text(165, 95, 'NC', { anchor: 'end', class: 'part-text light small' })}`,
  update(root, p) { root.querySelector('[data-id=lamp]').classList.toggle('on', !!p.view.on); set(root, 'state', p.view.on ? 'ON' : 'OFF'); }
};
