// How a part file works. This one is a good start for a new part.
//
//   type, label, group   name in circuit.json, name in the page, menu group
//   size                 width and height of the drawing
//   pins                 x and y in the drawing, `side` is where a wire leaves, `label` is what the real part shows
//   analog               names of the pins that need an analog pin of the board. The page uses it when the user chooses another board.
//   props                settings of the part, changed in the panel "Part"
//   input                values that the user changes while the sketch runs, such as "pressed"
//   solve(c, p)          adds the electrical behaviour. Pins are used by name:
//                          c.resistor(a, b, ohms)   c.source(plus, minus, volts, ohms)   c.diode(name, a, k, volts, ohms)
//   after(c, p)          looks at the result: c.volts(a, b), c.gpio(pin). Changes p.mem if the part has a state.
//                          Return true if the circuit must be solved again.
//   measure(c, p)        numbers for the page. With PWM they are averaged over one period.
//   view(m, p)           turns the numbers into what draw() needs. `warn` is shown to the user.
//   draw(p)              the SVG, once.  update(root, p) changes it when p.view changes.
import { text } from './shared.mjs';

const colors = { red: ['#e5322d', 1.8], green: ['#1fa34a', 2.1], yellow: ['#e0a800', 2.0], blue: ['#2f6fed', 2.9], white: ['#f4f4ef', 2.9] };

export default {
  type: 'led', label: 'LED', group: 'Lights and sound', size: [70, 110],
  pins: { anode: { x: 26, y: 104, side: 'bottom', label: '+' }, cathode: { x: 46, y: 104, side: 'bottom', label: '−' } },
  props: { color: { label: 'Color', options: Object.keys(colors), value: 'red' } },
  solve(c, p) { c.diode('light', 'anode', 'cathode', colors[p.props.color][1], 15); },
  measure: (c, p) => ({ mA: c.current('light') * 1000, reverse: c.volts('cathode', 'anode') }),
  view(m) {
    return {
      light: m.mA < 0.001 ? 0 : Math.min(1, Math.sqrt(m.mA / 6)),   // dark below one microampere
      warn: m.mA > 24 ? 'Too much current. Add a 220 Ω resistor.' : m.reverse > 2.5 ? 'The LED is the wrong way round.' : ''
    };
  },
  draw(p) {
    const c = colors[p.props.color][0];
    return `<circle cx="36" cy="36" r="34" class="glow" fill="${c}" data-id="glow"/>
      <path d="M26 66V104M46 62V104" class="leg"/>
      <path d="M16 58V32a20 20 0 0 1 40 0V58Z" fill="${c}" class="bulb"/><rect x="12" y="56" width="48" height="9" rx="2" fill="${c}" class="bulb-foot"/>
      <path d="M24 34a12 12 0 0 1 9-11" class="shine"/>${text(15, 100, '+')}${text(58, 100, '−')}`;
  },
  update(root, p) {
    const light = p.view.light || 0;
    root.querySelector('[data-id=glow]').style.opacity = light * 0.55;
    root.querySelector('.bulb').style.filter = `brightness(${0.62 + light * 0.75})`;
  }
};
