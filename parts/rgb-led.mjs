import { text } from './shared.mjs';
export default {
  type: 'rgb-led', label: 'RGB LED', group: 'Lights and sound', size: [100, 116],
  pins: { r: { x: 20, y: 110, side: 'bottom', label: 'R' }, gnd: { x: 40, y: 110, side: 'bottom', label: '−' }, g: { x: 60, y: 110, side: 'bottom', label: 'G' }, b: { x: 80, y: 110, side: 'bottom', label: 'B' } },
  props: {},
  solve(c) { c.diode('red', 'r', 'gnd', 1.8, 15); c.diode('green', 'g', 'gnd', 2.6, 15); c.diode('blue', 'b', 'gnd', 2.7, 15); },
  measure: c => ({ r: c.current('red') * 1000, g: c.current('green') * 1000, b: c.current('blue') * 1000 }),
  view(m) {
    // Green and blue get less current at 3.3 V, so each color has its own full brightness (with 220 ohms).
    const level = (mA, full) => Math.round(255 * Math.min(1, Math.max(0, mA) / full) ** 0.45);
    const rgb = [level(m.r, 5.7), level(m.g, 2.6), level(m.b, 2.2)];
    return { rgb, light: Math.max(...rgb) / 255, warn: Math.max(m.r, m.g, m.b) > 24 ? 'Too much current. Add a 220 Ω resistor to each color.' : '' };
  },
  draw: () => `<circle cx="50" cy="40" r="40" class="glow" data-id="glow"/><path d="M20 72V110M40 72V110M60 72V110M80 72V110" class="leg"/>
    <path d="M28 64V36a22 22 0 0 1 44 0V64Z" class="bulb" data-id="bulb"/><path d="M16 62h68v10H16Z" class="bulb-foot" fill="#cfd6d4"/><path d="M36 38a14 14 0 0 1 10-13" class="shine"/>
    ${text(20, 88, 'R', { class: 'part-text chip' })}${text(40, 88, '−', { class: 'part-text chip' })}${text(60, 88, 'G', { class: 'part-text chip' })}${text(80, 88, 'B', { class: 'part-text chip' })}`,
  update(root, p) {
    const { rgb = [0, 0, 0], light = 0 } = p.view, mix = rgb.map(v => Math.round(v * light + 214 * (1 - light)));
    root.querySelector('[data-id=bulb]').setAttribute('fill', `rgb(${mix})`);
    const glow = root.querySelector('[data-id=glow]');
    glow.setAttribute('fill', `rgb(${rgb})`);
    glow.style.opacity = light * 0.6;
  }
};
