import { text } from './shared.mjs';
export default {
  type: 'supply', label: 'Power supply 5 V', group: 'Basics', size: [130, 86],
  pins: { plus: { x: 45, y: 80, side: 'bottom', label: '+' }, minus: { x: 85, y: 80, side: 'bottom', label: '−' } },
  props: {},
  solve(c) { c.source('plus', 'minus', 5, 0.3); },
  measure: c => ({ v: c.volts('plus', 'minus') }),
  view: m => ({ warn: m.v < 3.5 ? 'Short circuit at the power supply. Check the wires.' : '' }),
  draw: () => `<path d="M45 60V80" stroke="#d8352a" stroke-width="4"/><path d="M85 60V80" stroke="#30363a" stroke-width="4"/><rect x="4" y="4" width="122" height="60" rx="8" fill="#39424a"/>${text(65, 30, '5 V supply', { class: 'part-text light strong' })}${text(45, 56, '+', { class: 'part-text light' })}${text(85, 56, '−', { class: 'part-text light' })}`
};
