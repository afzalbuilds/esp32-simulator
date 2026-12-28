import { text } from './shared.mjs';
const colors = { green: '#23a352', red: '#d8352a', blue: '#2f6fed', black: '#33383b' };
export default {
  type: 'button', label: 'Push button', group: 'Inputs', size: [100, 104], joins: ['1a', '2a'],
  pins: { '1a': { x: 6, y: 24, side: 'left', label: '1' }, '1b': { x: 94, y: 24, side: 'right', label: '1' }, '2a': { x: 6, y: 64, side: 'left', label: '2' }, '2b': { x: 94, y: 64, side: 'right', label: '2' } },
  props: { color: { label: 'Color', options: Object.keys(colors), value: 'green' }, name: { label: 'Name', value: 'Button' } },
  input: { pressed: false },
  solve(c, p) { c.resistor('1a', '1b', 0.05); c.resistor('2a', '2b', 0.05); if (p.input.pressed) c.resistor('1a', '2a', 0.1); },
  measure: () => ({}),
  view: (m, p) => ({ pressed: !!p.input.pressed }),
  draw: p => `<path d="M6 24H20M80 24H94M6 64H20M80 64H94" class="leg"/><rect x="16" y="10" width="68" height="68" rx="7" fill="#3b4245"/><rect x="21" y="15" width="58" height="58" rx="5" fill="#dfe4e2"/>
    <g data-hold="pressed" role="button" tabindex="0" aria-label="${p.props.name}: press"><circle cx="50" cy="44" r="23" fill="${colors[p.props.color]}" stroke="#0004" stroke-width="2" data-id="cap"/></g>
    ${text(50, 98, p.props.name)}`,
  update(root, p) { root.querySelector('[data-id=cap]').setAttribute('r', p.view.pressed ? 19 : 23); }
};
