import { text } from './shared.mjs';
export default {
  type: 'supply', label: 'Power supply', group: 'Basics', size: [130, 86],
  pins: { plus: { x: 45, y: 80, side: 'bottom', label: '+' }, minus: { x: 85, y: 80, side: 'bottom', label: '−' } },
  props: { volts: { label: 'Volts', options: ['3', '5', '6', '7.4', '9', '12'], value: '5' } },
  solve(c, p) { c.source('plus', 'minus', +p.props.volts, 0.3); },
  measure: (c, p) => ({ v: c.volts('plus', 'minus') / p.props.volts }),
  view: m => ({ warn: m.v < 0.7 ? 'Short circuit at the power supply. Check the wires.' : '' }),
  draw: p => `<path d="M45 60V80" stroke="#d8352a" stroke-width="4"/><path d="M85 60V80" stroke="#30363a" stroke-width="4"/><rect x="4" y="4" width="122" height="60" rx="8" fill="#39424a"/>${text(65, 30, `${p.props.volts} V supply`, { class: 'part-text light strong' })}${text(45, 56, '+', { class: 'part-text light' })}${text(85, 56, '−', { class: 'part-text light' })}`
};
