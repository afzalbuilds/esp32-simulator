import { SENSORS, text } from './shared.mjs';
export default {
  type: 'pir', label: 'Motion sensor (PIR)', group: SENSORS.move, size: [150, 162],
  pins: { vcc: { x: 33, y: 156, side: 'bottom', label: 'VCC' }, out: { x: 75, y: 156, side: 'bottom', label: 'OUT' }, gnd: { x: 117, y: 156, side: 'bottom', label: 'GND' } },
  props: { hold: { label: 'Seconds on after motion', value: 5 } },
  input: { motion: false },
  solve(c, p) { c.resistor('vcc', 'gnd', 100000); if (p.mem.powered) c.source('out', 'gnd', p.input.motion ? 3.3 : 0, 1000); },
  after(c, p) { const on = c.volts('vcc', 'gnd') > 4.4, changed = on !== !!p.mem.powered; p.mem.powered = on; p.mem.low = !on && c.volts('vcc', 'gnd') > 2; return changed; },
  measure: () => ({}),
  view: (m, p) => ({ motion: !!p.input.motion && !!p.mem.powered, off: !p.mem.powered, warn: p.mem.low ? 'This sensor needs 5 V. Use the VIN pin.' : '' }),
  draw: () => `<path d="M33 128V156M75 128V156M117 128V156" class="leg"/><rect x="6" y="18" width="138" height="112" rx="8" fill="#2b7a53"/>
    <g data-pulse="motion" role="button" tabindex="0" aria-label="Simulate motion"><circle cx="75" cy="62" r="42" fill="#f6f7f4" stroke="#c9d0cc" stroke-width="2"/>
    <path d="M75 20v84M33 62h84M45 32l60 60M105 32L45 92" stroke="#d5dbd8" stroke-width="2"/><rect x="33" y="50" width="84" height="25" rx="12" class="pill" data-id="pill"/>${text(75, 67, 'Move', { class: 'part-text strong', id: 'state' })}</g>
    ${text(33, 124, 'VCC', { class: 'part-text light small' })}${text(75, 124, 'OUT', { class: 'part-text light small' })}${text(117, 124, 'GND', { class: 'part-text light small' })}`,
  update(root, p) { set2(root, p.view.motion ? 'Motion!' : 'Move'); root.querySelector('[data-id=pill]').classList.toggle('on', !!p.view.motion); }
};
const set2 = (root, s) => { const e = root.querySelector('[data-id=state]'); if (e.textContent !== s) e.textContent = s; };
