import { set, text } from './shared.mjs';
export default {
  type: 'buzzer', label: 'Buzzer', group: 'Lights and sound', size: [110, 128],
  pins: { plus: { x: 40, y: 122, side: 'bottom', label: '+' }, minus: { x: 70, y: 122, side: 'bottom', label: '−' } },
  props: { kind: { label: 'Kind', options: ['active', 'passive'], value: 'active' } },
  solve(c, p) { c.resistor('plus', 'minus', p.props.kind === 'active' ? 160 : 100); },
  measure: (c, p) => ({ v: c.volts('plus', 'minus'), hz: c.frequency('plus') || (p.props.kind === 'passive' ? c.frequency('minus') : 0) }),
  view(m, p) {
    // An active buzzer makes its own tone. A passive one only repeats what the pin does, if people can hear it.
    const active = p.props.kind === 'active', heard = m.hz > (active ? 100 : 20) && m.hz < 20000, v = active ? m.v : Math.abs(m.v), on = active ? v > 1 : v > 0.2 && heard;   // a passive one works both ways around
    return { on, hz: on ? (heard ? m.hz : 2300) : 0, warn: !active && v > 1 && !(m.hz > 20) ? 'A passive buzzer needs tone(), not digitalWrite().' : '' };
  },
  draw: () => `<path d="M40 88V122M70 88V122" class="leg"/><circle cx="55" cy="48" r="44" fill="#262b2e"/><circle cx="55" cy="48" r="33" fill="none" stroke="#434b4f" stroke-width="3"/><circle cx="55" cy="48" r="8" fill="#0d0f10"/>
    <g data-id="waves" class="waves"><path d="M100 26a34 34 0 0 1 0 44M10 26a34 34 0 0 0 0 44" /></g>${text(55, 82, 'quiet', { class: 'part-text light small', id: 'state' })}${text(26, 118, '+')}${text(84, 118, '−')}`,
  update(root, p) { root.querySelector('[data-id=waves]').classList.toggle('on', !!p.view.on); set(root, 'state', p.view.on ? 'BEEP' : 'quiet'); }
};
