import { text } from './shared.mjs';
const digits = ['#1b1b1b', '#7a4a21', '#d23a2e', '#ee8a1d', '#f2cf1d', '#2f9e4c', '#2f63d6', '#8a4bc9', '#8b9297', '#f4f4f0'];
export const ohmText = v => v >= 1e6 ? `${v / 1e6} MΩ` : v >= 1000 ? `${v / 1000} kΩ` : `${v} Ω`;
export default {
  type: 'resistor', label: 'Resistor', group: 'Basics', size: [110, 44],
  pins: { a: { x: 4, y: 16, side: 'left', label: '' }, b: { x: 106, y: 16, side: 'right', label: '' } },
  props: { ohms: { label: 'Value in Ω', options: ['47', '100', '220', '330', '470', '560', '1000', '2200', '4700', '10000', '22000', '47000', '100000', '1000000'], value: '220' } },
  solve(c, p) { c.resistor('a', 'b', Number(p.props.ohms) || 220); },
  draw(p) {
    const v = String(Math.round(Number(p.props.ohms) || 220));
    const bands = [digits[v[0]], digits[v[1] || 0], digits[Math.max(0, v.length - 2)], '#c9a227'];
    return `<path d="M4 16H106" class="leg"/><rect x="24" y="4" width="62" height="24" rx="9" fill="#e3cfa4" stroke="#b79f6d"/>
      ${bands.map((b, i) => `<rect x="${[34, 45, 56, 71][i]}" y="4" width="6" height="24" fill="${b}"/>`).join('')}${text(55, 43, ohmText(+v))}`;
  }
};
