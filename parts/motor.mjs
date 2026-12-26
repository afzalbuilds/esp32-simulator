import { set, text } from './shared.mjs';
// Fan and pump are the same thing for the circuit: a 5 V motor.
const motor = (type, label, body, name) => ({
  type, label, group: 'Outputs', size: [120, 142],
  pins: { plus: { x: 42, y: 136, side: 'bottom', label: '+' }, minus: { x: 78, y: 136, side: 'bottom', label: '−' } },
  props: {},
  solve(c) { c.resistor('plus', 'minus', 33); },
  measure: c => ({ v: Math.abs(c.volts('plus', 'minus')) }),
  view: m => ({ on: m.v > 3, warn: m.v > 0.4 && m.v <= 3 ? 'Too little voltage. A motor needs its own 5 V, not a GPIO pin.' : '' }),
  draw: () => `<path d="M42 112V136" stroke="#d8352a" stroke-width="4"/><path d="M78 112V136" stroke="#30363a" stroke-width="4"/>${body}${text(60, 107, `${name} OFF`, { class: 'part-text strong', id: 'state' })}${text(29, 133, '+')}${text(91, 133, '−')}`,
  update(root, p) { root.querySelector('[data-id=turn]').classList.toggle('turning', !!p.view.on); set(root, 'state', `${name} ${p.view.on ? 'ON' : 'OFF'}`); }
});
export const fan = motor('fan', 'Fan 5 V', `<rect x="12" y="2" width="96" height="112" rx="10" fill="#dce3e0" stroke="#9eaaa5" stroke-width="2"/><circle cx="60" cy="48" r="40" fill="#f7f9f8" stroke="#9eaaa5" stroke-width="2"/>
  <g data-id="turn" style="transform-origin:60px 48px">${[0, 120, 240].map(a => `<path d="M60 48C48 34 50 14 62 12c12 0 14 20-2 36Z" fill="#33475b" transform="rotate(${a} 60 48)"/>`).join('')}<circle cx="60" cy="48" r="8" fill="#22303d"/></g>`, 'Fan');
export const pump = motor('pump', 'Water pump 5 V', `<rect x="12" y="2" width="96" height="112" rx="10" fill="#dbe8f2" stroke="#8fa8bb" stroke-width="2"/><rect x="28" y="30" width="64" height="54" rx="12" fill="#2f5f86"/><rect x="50" y="10" width="20" height="24" fill="#2f5f86"/>
  <g data-id="turn" style="transform-origin:60px 57px"><path d="M60 40V74M43 57H77M48 45L72 69M72 45L48 69" stroke="#cfe6f7" stroke-width="5" stroke-linecap="round"/></g>`, 'Pump');
