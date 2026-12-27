import { legs, pads, pcb, power, press, row, set, text, weak } from './shared.mjs';
// Things that a hand moves: switch, joystick, keypad, rotary encoder, touch field.

const sw = row({ a: '1', com: '2', b: '3' }, 'bottom', 35, 100, 30);
export const slideSwitch = {
  type: 'slide-switch', label: 'Slide switch', group: 'Inputs', size: [130, 106], pins: sw, props: { name: { label: 'Name', value: 'Switch' } }, input: { on: false },
  solve(c, p) { c.resistor('com', p.input.on ? 'b' : 'a', 0.05); },
  measure: () => ({}), view: (m, p) => ({ on: !!p.input.on }),
  draw: p => `${legs(sw, 30)}${text(65, 15, p.props.name)}<rect x="10" y="38" width="110" height="38" rx="5" fill="#cfd6d8" stroke="#8f9a9e"/>${press({ toggle: 'on' }, `${p.props.name}: move`, '<rect x="24" y="46" width="82" height="22" rx="4" fill="#2a3135"/><rect data-id="knob" x="26" y="26" width="38" height="40" rx="4" fill="#4d585d" stroke="#0005" stroke-width="2"/>')}`,
  update(root, p) { root.querySelector('[data-id=knob]').setAttribute('x', p.input.on ? 66 : 26); }
};

const joy = row({ gnd: 'GND', vcc: '+5V', vrx: 'VRx', vry: 'VRy', sw: 'SW' }, 'left', 8, 34, 28);
export const joystick = {
  type: 'joystick', label: 'Joystick', group: 'Inputs', size: [220, 180], pins: joy, props: {}, input: { x: 0, y: 0, pressed: false },
  solve(c, p) { for (const [pin, v] of [['vrx', p.input.x], ['vry', p.input.y]]) { const share = 0.5 + v / 200; c.resistor('vcc', pin, 10000 * (1 - share) + 1); c.resistor(pin, 'gnd', 10000 * share + 1); } if (p.input.pressed) c.resistor('sw', 'gnd', 0.1); },
  measure: () => ({}), view: (m, p) => ({ x: p.input.x, y: p.input.y, pressed: !!p.input.pressed }),
  draw: () => `${pcb(220, 180, '#22282b')}${pads(joy)}<circle cx="142" cy="78" r="56" fill="#0d1113" stroke="#4d585d" stroke-width="4"/>
    <g data-pad="x y" data-x="142" data-y="78" data-r="34" role="slider" tabindex="0" aria-label="Joystick: move it with the mouse or the arrow keys" aria-valuenow="0" aria-valuetext="middle"><circle cx="142" cy="78" r="56" fill="transparent"/><g data-id="stick"><circle cx="142" cy="78" r="32" fill="#59666c" stroke="#7d8b92" stroke-width="3"/><circle cx="142" cy="78" r="15" fill="#6d7b82"/></g></g>
    ${press({ hold: 'pressed' }, 'Joystick: press', `<rect x="104" y="144" width="76" height="26" rx="13" class="pill" data-id="pill"/>${text(142, 162, 'Press', { class: 'part-text strong' })}`)}`,
  update(root, p) { root.querySelector('[data-id=stick]').setAttribute('transform', `translate(${p.input.x * 0.22} ${p.input.y * 0.22})`); root.querySelector('[data-id=pill]').classList.toggle('on', !!p.input.pressed); root.querySelector('[data-pad]').setAttribute('aria-valuetext', `x ${p.input.x}, y ${p.input.y}`); }
};

const keys = ['123A', '456B', '789C', '*0#D'], kp = row({ r1: 'R1', r2: 'R2', r3: 'R3', r4: 'R4', c1: 'C1', c2: 'C2', c3: 'C3', c4: 'C4' }, 'bottom', 24, 252, 28);
export const keypad = {
  type: 'keypad', label: 'Keypad 4×4', group: 'Inputs', size: [244, 260], pins: kp, props: {}, input: { key: '' },
  solve(c, p) { const r = p.input.key ? keys.findIndex(k => k.includes(p.input.key)) : -1; if (r >= 0) c.resistor(`r${r + 1}`, `c${keys[r].indexOf(p.input.key) + 1}`, 100); },
  measure: () => ({}), view: (m, p) => ({ key: p.input.key }),
  draw: () => `<rect x="3" y="3" width="238" height="222" rx="10" fill="#22282b"/><rect x="8" y="225" width="228" height="26" fill="#3b4245"/>${keys.flatMap((line, r) => [...line].map((k, c) => press({ hold: 'key', value: k }, `Key ${k}`, `<rect data-key="${k}" x="${16 + c * 55}" y="${14 + r * 52}" width="47" height="44" rx="6" fill="${/[A-D*#]/.test(k) ? '#b3261e' : '#1f5f9e'}"/>${text(39.5 + c * 55, 43 + r * 52, k, { class: 'part-text light key' })}`))).join('')}${pads(kp)}`,
  update(root, p) { for (const e of root.querySelectorAll('[data-key]')) e.style.filter = e.dataset.key === p.input.key ? 'brightness(1.7)' : ''; }
};

/** Turning gives two signals, one a little later than the other. Which one comes first shows the direction. */
const enc = row({ gnd: 'GND', vcc: '+', sw: 'SW', dt: 'DT', clk: 'CLK' }, 'left', 8, 34, 28);
export const encoder = {
  type: 'encoder', label: 'Rotary encoder', group: 'Inputs', size: [230, 180], pins: enc, props: {}, input: { turn: 0, pressed: false },
  solve(c, p) { for (const pin of ['clk', 'dt', 'sw']) c.resistor(pin, 'vcc', 10000); if (p.input.pressed) c.resistor('sw', 'gnd', 0.1); },
  after(c, p) { const changed = power(c, p, 2.9); p.mem.last ??= p.input.turn; return changed; },
  quiet: ['clk', 'dt'],
  onInput(p, key, api) {
    const steps = p.input.turn - (p.mem.last ?? 0);
    p.mem.last = p.input.turn;
    if (!p.mem.on) return;
    for (let i = 0; i < Math.min(20, Math.abs(steps)); i++) {
      const now = Date.now(), start = Math.max(now, p.mem.free || 0), wait = (start - now) * 1000;
      p.mem.free = start + 22;
      api.pulses('clk', [10000], wait + (steps > 0 ? 0 : 5000)); api.pulses('dt', [10000], wait + (steps > 0 ? 5000 : 0));
    }
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, turn: p.input.turn, pressed: !!p.input.pressed, warn: weak(p, 2.9, '') }),
  draw: () => `${pcb(230, 180, '#22282b')}${pads(enc)}${press({ hold: 'pressed' }, 'Encoder: press the knob', `<circle cx="148" cy="72" r="46" fill="#8b979c" stroke="#59666c" stroke-width="4"/><g data-id="knob" style="transform-origin:148px 72px"><circle cx="148" cy="72" r="36" fill="#b9c2c6"/><path d="M148 42v22" stroke="#22282b" stroke-width="6" stroke-linecap="round"/></g>`)}
    ${press({ add: 'turn', by: -1 }, 'Turn left', `<rect x="96" y="132" width="48" height="34" rx="8" class="pill"/>${text(120, 156, '◀', { class: 'part-text strong' })}`)}${press({ add: 'turn', by: 1 }, 'Turn right', `<rect x="152" y="132" width="48" height="34" rx="8" class="pill"/>${text(176, 156, '▶', { class: 'part-text strong' })}`)}`,
  update(root, p) { root.querySelector('[data-id=knob]').style.transform = `rotate(${p.input.turn * 18}deg) scale(${p.input.pressed ? 0.92 : 1})`; }
};

const tp = { pad: { x: 55, y: 96, side: 'bottom', label: '' } };
export const touch = {
  type: 'touch', label: 'Touch field (a wire or foil)', group: 'Inputs', size: [110, 104], pins: tp, props: {}, input: { touched: false },
  solve() {}, device: (c, p) => c.gpio('pad').map(pin => ({ kind: 'touch', pin, value: p.input.touched ? 12 : 66 })),
  measure: () => ({}), view: (m, p) => ({ touched: !!p.input.touched }),
  draw: () => `${legs(tp, 20)}${press({ hold: 'touched' }, 'Touch field: touch', `<rect data-id="foil" x="8" y="6" width="94" height="72" rx="10" fill="#d9b36a" stroke="#a07d35" stroke-width="3"/>${text(55, 48, 'Touch', { class: 'part-text strong', id: 'state' })}`)}`,
  update(root, p) { root.querySelector('[data-id=foil]').setAttribute('fill', p.input.touched ? '#ffe2a0' : '#d9b36a'); set(root, 'state', p.input.touched ? 'touched' : 'Touch'); }
};
