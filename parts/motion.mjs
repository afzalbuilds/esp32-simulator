import { body, dip } from './chips.mjs';
import { legs, pads, pcb, power, row, set, text, weak } from './shared.mjs';
// Motors and what they need: servo, stepper motors, DC motor, driver, transistor, diode.

/** The length of the pulse is the angle. It turns 60 degrees in about 0.12 seconds. */
const sv = row({ gnd: 'GND', vcc: '5V', sig: 'PWM' }, 'left', 8, 48, 30);
export const servo = {
  type: 'servo', label: 'Servo motor', group: 'Motors', size: [250, 160], pins: sv, props: { horn: { label: 'Arm', options: ['one side', 'two sides', 'cross'], value: 'one side' } },
  solve: (c, p) => c.resistor('vcc', 'gnd', p.mem.moving ? 25 : 500),
  after(c, p) { const changed = power(c, p, 4); const us = c.pulse('sig'), hz = c.frequency('sig'); if (hz >= 30 && hz <= 400 && us > 300 && us < 2800) p.mem.goal = Math.max(0, Math.min(180, Math.round((us - 544) / (2400 - 544) * 180))); else if (!us) p.mem.goal = null; p.mem.wrong = hz > 400; return changed; },
  tick(p, api) {
    const m = p.mem, now = m.angle ?? 90, way = m.on && m.goal != null ? m.goal - now : 0;
    if (!way) { if (m.moving) { m.moving = false; api.changed(); } return; }
    m.angle = Math.abs(way) <= 25 ? m.goal : now + Math.sign(way) * 25;
    if (!m.moving) { m.moving = true; api.changed(); } else api.show();
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, angle: p.mem.angle ?? 90, warn: weak(p, 4, 'The servo needs 5 V. Use the VIN pin.') || (p.mem.wrong ? 'A servo needs 50 pulses in a second. This signal is too fast.' : '') }),
  draw: p => `<path d="M8 48H70M8 78H70M8 108H70" stroke-width="5" fill="none" stroke="#7a4a21"/><path d="M8 78H70" stroke-width="5" stroke="#d8352a"/><path d="M8 108H70" stroke-width="5" stroke="#ee8a1d"/><rect x="66" y="38" width="150" height="80" rx="6" fill="#2563b8"/><rect x="52" y="50" width="178" height="12" fill="#1c4d91"/><circle cx="172" cy="78" r="32" fill="#1c4d91"/>
    ${text(20, 38, 'GND', { anchor: 'start', class: 'part-text small' })}${text(20, 68, '5V', { anchor: 'start', class: 'part-text small' })}${text(20, 98, 'PWM', { anchor: 'start', class: 'part-text small' })}
    <g data-id="horn" style="transform-origin:172px 78px">${{ 'one side': '<path d="M160 78a12 12 0 0 0 24 0L179 12a7 7 0 0 0-14 0Z" fill="#f4f6f5" stroke="#9aa5a8" stroke-width="2"/>', 'two sides': '<path d="M160 78L165 12a7 7 0 0 1 14 0L184 78L179 144a7 7 0 0 1-14 0Z" fill="#f4f6f5" stroke="#9aa5a8" stroke-width="2"/>', cross: '<path d="M164 70V12h16v58h46v16h-46v58h-16V86h-46V70Z" fill="#f4f6f5" stroke="#9aa5a8" stroke-width="2"/>' }[p.props.horn]}<circle cx="172" cy="78" r="5" fill="#59666c"/></g>${text(112, 100, '', { class: 'part-text light strong', id: 'angle' })}`,
  update(root, p) { root.querySelector('[data-id=horn]').style.transform = `rotate(${(p.view.angle ?? 90) - 90}deg)`; set(root, 'angle', `${Math.round(p.view.angle ?? 90)}°`); }
};

const turnText = steps => { const a = ((steps % 360) + 360) % 360; return `${a.toFixed(a % 1 ? 1 : 0)}°`; };
const wheel = (x, y, r) => `<g data-id="wheel" style="transform-origin:${x}px ${y}px"><circle cx="${x}" cy="${y}" r="${r}" fill="#e3e8e6" stroke="#8f9a9e" stroke-width="3"/><path d="M${x} ${y}V${y - r + 5}" stroke="#d8352a" stroke-width="6" stroke-linecap="round"/><circle cx="${x}" cy="${y}" r="7" fill="#59666c"/></g>`;
const showWheel = (root, p) => { root.querySelector('[data-id=wheel]').style.transform = `rotate(${p.view.angle || 0}deg)`; set(root, 'angle', turnText(p.view.angle || 0)); };

/** Four coils. The pattern of the coils is the position inside of the motor, eight of them follow each other. A gear makes 4096 half steps to one turn. */
const phase = { 8: 0, 12: 1, 4: 2, 6: 3, 2: 4, 3: 5, 1: 6, 9: 7 }, inputs = ['in1', 'in2', 'in3', 'in4'];
const st = row({ in1: 'IN1', in2: 'IN2', in3: 'IN3', in4: 'IN4', gnd: '−', vcc: '+' }, 'left', 8, 34, 25);
export const stepper = {
  type: 'stepper', label: 'Stepper motor 28BYJ-48 with driver', group: 'Motors', size: [330, 184], pins: st, props: {},
  solve: (c, p) => { c.resistor('vcc', 'gnd', p.mem.coils ? 45 / p.mem.coils : 3000); for (const pin of inputs) c.resistor(pin, 'gnd', 10000); },
  after: (c, p) => power(c, p, 4.3),
  listens: inputs,
  edge(p, pin, level, api) {
    const m = p.mem, bits = inputs.reduce((s, q) => s << 1 | (api.level(q) === 1 ? 1 : 0), 0), now = phase[bits], coils = (bits & 1) + (bits >> 1 & 1) + (bits >> 2 & 1) + (bits >> 3);
    if (coils !== m.coils) { m.coils = coils; api.changed(); }
    m.pattern = bits;
    if (now === undefined || !m.on) return;
    if (m.phase !== undefined && now !== m.phase) {
      const way = ((now - m.phase + 12) & 7) - 4, time = api.time - (m.stepped || 0);
      if (way === -4) { m.phase = now; return; }   // the opposite coil pulls to both sides
      if (time < 900 * Math.abs(way) && time > 60) { m.fast = (m.fast || 0) + 1; if (m.fast > 20) { m.lost = true; api.hint('The stepper motor gets its steps too fast and stands still. Wait at least 2 milliseconds between two steps.'); } } else { m.fast = 0; m.lost = false; }
      if (!m.lost) m.steps = (m.steps || 0) + way;
      if (time > 60) m.stepped = api.time;
    }
    m.phase = now;
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, angle: Math.round((p.mem.steps || 0) * 3600 / 4096) / 10, steps: p.mem.steps || 0, coils: p.mem.on ? p.mem.pattern || 0 : 0, warn: weak(p, 4.3, 'The motor needs 5 V. Use the VIN pin.') }),
  draw: () => `${pcb(150, 184, '#1d7a4a')}<rect x="62" y="30" width="32" height="92" rx="3" fill="#15191b"/>${[0, 1, 2, 3].map(i => `<circle cx="120" cy="${42 + i * 22}" r="7" class="lamp" data-lamp="${i}"/>`).join('')}<path d="M140 70h40M140 80h40M140 90h40M140 100h40" stroke="#ee8a1d" stroke-width="3"/><circle cx="244" cy="84" r="76" fill="#c9d1d4"/><circle cx="244" cy="84" r="66" fill="#d8dfe1"/>${wheel(244, 84, 46)}${text(244, 178, '', { class: 'part-text strong', id: 'angle' })}${pads(st)}`,
  update(root, p) { showWheel(root, p); for (const e of root.querySelectorAll('[data-lamp]')) e.classList.toggle('on', !!((p.view.coils || 0) >> (3 - e.dataset.lamp) & 1)); }
};

/** One pulse on STEP is one step. The driver has its own supply for the motor. */
const dr = row({ en: 'EN', step: 'STEP', dir: 'DIR', vdd: 'VDD', gnd: 'GND', vmot: 'VMOT' }, 'left', 8, 34, 25);
export const stepDriver = {
  type: 'step-driver', label: 'Stepper motor with driver A4988', group: 'Motors', size: [330, 184], pins: dr, props: { micro: { label: 'Steps', options: ['1/1', '1/2', '1/4', '1/8', '1/16'], value: '1/1' } },
  solve: (c, p) => { c.resistor('vdd', 'gnd', 2000); c.resistor('vmot', 'gnd', p.mem.power ? 24 : 5000); c.resistor('en', 'gnd', 100000); },
  after(c, p) { const changed = power(c, p, 2.9, 'vdd', 'gnd'), v = c.volts('vmot', 'gnd'), on = p.mem.on && v > 7.4 && c.volts('en', 'gnd') < 1; p.mem.vmot = v; if (on === !!p.mem.power) return changed; p.mem.power = on; return true; },
  listens: ['step', 'dir'],
  edge(p, pin, level, api) {
    const m = p.mem;
    if (pin !== 'step' || level !== 1 || !m.power) return;
    if (api.level('dir') === undefined) api.hint('The DIR pin of the stepper driver is not connected.');
    const part = 1 / Number(p.props.micro.slice(2)), time = api.time - (m.stepped || 0);
    m.stepped = api.time;
    if (time < 500 * part) { if (++m.fast > 20) api.hint('The stepper motor gets its steps too fast and stands still. Use a longer pause between the pulses.'); if (m.fast > 20) return; } else m.fast = 0;
    m.steps = (m.steps || 0) + (api.level('dir') === 1 ? part : -part);
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.power, angle: Math.round((p.mem.steps || 0) * 1800) / 1000, warn: weak(p, 2.9, '') || (p.mem.on && p.mem.vmot < 7.4 ? 'The motor needs its own supply of 8 V or more at VMOT.' : '') }),
  draw: () => `${pcb(120, 184, '#8f1d24')}<rect x="66" y="52" width="38" height="38" rx="3" fill="#15191b"/><path d="M110 66h44M110 78h44M110 90h44M110 102h44" stroke="#59666c" stroke-width="3"/><rect x="152" y="10" width="164" height="150" rx="10" fill="#30383c"/><circle cx="234" cy="85" r="62" fill="#c9d1d4"/>${wheel(234, 85, 46)}${text(234, 180, '', { class: 'part-text strong', id: 'angle' })}${pads(dr)}`,
  update: showWheel
};

const two = row({ a: 'A', b: 'B' }, 'bottom', 48, 146, 34);
export const dcMotor = {
  type: 'dc-motor', label: 'DC motor', group: 'Motors', size: [130, 154], pins: two, props: { volts: { label: 'Made for (V)', options: ['3', '5', '6', '12'], value: '5' } },
  solve: c => c.resistor('a', 'b', 24),
  measure: c => ({ v: c.volts('a', 'b') }),
  view(m, p) { const share = Math.max(-1.5, Math.min(1.5, m.v / p.props.volts)); return { speed: Math.abs(share) < 0.15 ? 0 : Math.round(share * 100), warn: Math.abs(share) > 1.4 ? 'Too much voltage. The motor gets hot.' : '' }; },
  draw: () => `${legs(two, 36)}<rect x="10" y="4" width="110" height="110" rx="12" fill="#c9d1d4" stroke="#8f9a9e" stroke-width="2"/><g data-id="turn" style="transform-origin:65px 50px"><circle cx="65" cy="50" r="38" fill="#30383c"/>${[0, 90].map(a => `<rect x="59" y="16" width="12" height="68" rx="3" fill="#ffd24a" transform="rotate(${a} 65 50)"/>`).join('')}</g>${text(65, 107, 'stands still', { class: 'part-text small', id: 'state' })}`,
  update(root, p) { const v = p.view.speed || 0, e = root.querySelector('[data-id=turn]'); e.classList.toggle('turning', v !== 0); e.style.animationDuration = v ? `${Math.max(0.25, 60 / Math.abs(v))}s` : ''; e.style.animationDirection = v < 0 ? 'reverse' : ''; set(root, 'state', v ? `${v < 0 ? '↺' : '↻'} ${Math.abs(v)} %` : 'stands still'); }
};

/** Two half bridges for each motor. About 1.4 V get lost inside. EN without a wire has its jumper, so it is on. */
const ln = { ...row({ ena: 'ENA', in1: 'IN1', in2: 'IN2', in3: 'IN3', in4: 'IN4', enb: 'ENB' }, 'left', 8, 34, 27), ...row({ out1: 'OUT1', out2: 'OUT2', out3: 'OUT3', out4: 'OUT4' }, 'right', 242, 34, 45), ...row({ vs: '12V', gnd: 'GND', v5: '5V' }, 'bottom', 90, 200, 45) };
export const l298n = {
  type: 'l298n', label: 'Motor driver L298N', group: 'Motors', size: [250, 208], pins: ln, props: {},
  solve(c, p) {
    c.resistor('vs', 'gnd', 2000);
    for (const pin of ['ena', 'enb']) c.resistor(pin, 'v5', 20000);
    for (const pin of ['in1', 'in2', 'in3', 'in4']) c.resistor(pin, 'gnd', 40000);
    if (p.mem.volts > 6.5) c.source('v5', 'gnd', 5, 1);
    (p.mem.bridge || []).forEach((on, i) => { if (on !== null) c.source(`out${i + 1}`, 'gnd', on ? Math.max(0, p.mem.volts - 1.4) : 0, 1); });
  },
  after(c, p) {
    const v = c.volts('vs', 'gnd'), high = pin => c.volts(pin, 'gnd') > 1.7, on = v > 4.4, bridge = [1, 2, 3, 4].map(i => on && (i < 3 ? high('ena') || c.volts('v5', 'gnd') < 1 : high('enb') || c.volts('v5', 'gnd') < 1) ? high(`in${i}`) : null);
    const changed = String(bridge) !== String(p.mem.bridge) || Math.abs(v - (p.mem.volts || 0)) > 0.05;
    p.mem.bridge = bridge; p.mem.volts = v; p.mem.on = on;
    return changed;
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, warn: p.mem.volts > 1 && !p.mem.on ? 'The driver needs 5 V or more at 12V.' : '' }),
  draw: () => `${pcb(250, 208, '#b3261e')}<rect x="72" y="22" width="106" height="62" rx="4" fill="#30383c"/><path d="M84 22v62M98 22v62M112 22v62M126 22v62M140 22v62M154 22v62M168 22v62" stroke="#59666c" stroke-width="4"/><rect x="90" y="96" width="70" height="44" rx="3" fill="#15191b"/>${text(125, 123, 'L298N', { class: 'part-text light small' })}${pads(ln)}`
};

/** Two drivers for a motor, as every one of these chips has them. An output is HIGH, LOW, or off (null). high, low: what gets lost inside. */
const outputs = (c, p, names, high, low) => names.forEach((name, i) => { const on = p.mem.bridge?.[i]; if (on != null) c.source(name, 'gnd', on ? Math.max(0, p.mem.volts - high) : low, 1); });
const load = (c, p, names, high, low) => Math.max(0, ...names.map((name, i) => { const on = p.mem.bridge?.[i]; return on == null ? 0 : Math.abs((on ? Math.max(0, p.mem.volts - high) : low) - c.volts(name, 'gnd')); }));
const settle = (p, volts, bridge) => { const changed = String(bridge) !== String(p.mem.bridge) || Math.abs(volts - (p.mem.volts || 0)) > 0.05; p.mem.bridge = bridge; p.mem.volts = volts; return changed; };

/** The chip alone. An open input or enable pin is HIGH, because a small current flows out of it. */
const namesL293 = [['en1', 'EN1'], ['in1', 'IN1'], ['out1', 'O1'], ['gnd', 'GND'], ['gnd2', 'GND'], ['out2', 'O2'], ['in2', 'IN2'], ['vs', 'VS'], ['en2', 'EN2'], ['in3', 'IN3'], ['out3', 'O3'], ['gnd3', 'GND'], ['gnd4', 'GND'], ['out4', 'O4'], ['in4', 'IN4'], ['vcc', 'VCC']];
const l2 = dip(namesL293), outL2 = ['out1', 'out2', 'out3', 'out4'];
export const l293d = {
  type: 'l293d', label: 'Motor driver chip L293D', group: 'Motors', size: [292, 132], pins: l2, props: {},
  solve(c, p) {
    c.resistor('vcc', 'gnd', 150); c.resistor('vs', 'gnd', 3000); for (const pin of ['gnd2', 'gnd3', 'gnd4']) c.resistor(pin, 'gnd', 0.05);
    for (const pin of ['en1', 'en2']) c.resistor(pin, 'vcc', 50000); for (const pin of ['in1', 'in2', 'in3', 'in4']) c.resistor(pin, 'vcc', 350000);
    outputs(c, p, outL2, 1.4, 1.2);
  },
  after(c, p) {
    const vs = c.volts('vs', 'gnd'), logic = c.volts('vcc', 'gnd'), on = logic > 4.4 && vs > 4.4, high = pin => c.volts(pin, 'gnd') > 1.9;
    p.mem.logic = logic; p.mem.on = on; p.mem.load = load(c, p, outL2, 1.4, 1.2);
    return settle(p, vs, [1, 2, 3, 4].map(i => on && high(i < 3 ? 'en1' : 'en2') ? high(`in${i}`) : null));
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, warn: p.mem.logic < 4.4 && (p.mem.logic > 1 || p.mem.volts > 1) ? 'VCC (leg 16) needs 5 V.' : p.mem.logic > 4.4 && p.mem.volts < 4.4 ? 'VS (leg 8) needs 4.5 V or more, for the motors.' : p.mem.load > 0.6 ? 'Too much current. The L293D gives 0.6 A.' : '' }),
  draw: () => body(l2, 'L293D')
};

/** A small board with two chips, one for each motor. Each output follows its input. Both HIGH is a brake, too: both outputs go LOW. */
const l9 = { ...row({ bia: 'B-IA', bib: 'B-IB', gnd: 'GND', vcc: 'VCC', aia: 'A-IA', aib: 'A-IB' }, 'left', 8, 34, 25), ...row({ boa: 'MOTOR B', bob: '', aoa: 'MOTOR A', aob: '' }, 'right', 222, 40, 34) }, outL9 = ['aoa', 'aob', 'boa', 'bob'];
export const l9110s = {
  type: 'l9110s', label: 'Motor driver L9110S (HG7881)', group: 'Motors', size: [230, 184], pins: l9, props: {},
  solve(c, p) { c.resistor('vcc', 'gnd', 5000); for (const pin of ['aia', 'aib', 'bia', 'bib']) c.resistor(pin, 'gnd', 20000); outputs(c, p, outL9, 1.4, 0.45); },
  after(c, p) {
    const v = c.volts('vcc', 'gnd'), on = v > 2.4, high = pin => c.volts(pin, 'gnd') > 1.6, two = k => { const a = high(`${k}ia`), b = high(`${k}ib`); return on ? [a && !b, b && !a] : [null, null]; };
    p.mem.on = on; p.mem.load = load(c, p, outL9, 1.4, 0.45);
    return settle(p, v, [...two('a'), ...two('b')]);
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, warn: p.mem.volts > 12.5 ? 'Too much voltage. This driver takes 12 V at most.' : p.mem.load > 0.8 ? 'Too much current. The L9110S gives 0.8 A.' : weak(p, 2.4, 'The driver needs 2.5 V or more at VCC.') }),
  draw: () => `${pcb(230, 184, '#1d7a4a')}<rect x="78" y="30" width="44" height="36" rx="3" fill="#15191b"/><rect x="78" y="112" width="44" height="36" rx="3" fill="#15191b"/>${text(100, 94, 'L9110S', { class: 'part-text light small' })}<rect x="196" y="26" width="30" height="62" rx="3" fill="#2f8f5b" stroke="#0004"/><rect x="196" y="94" width="30" height="62" rx="3" fill="#2f8f5b" stroke="#0004"/>${pads(l9)}`
};

/** A small current switches a big one. */
const tr = { b: { x: 35, y: 102, side: 'bottom', label: 'B' }, c: { x: 60, y: 102, side: 'bottom', label: 'C' }, e: { x: 85, y: 102, side: 'bottom', label: 'E' } };
export const transistor = {
  type: 'transistor', label: 'Transistor', group: 'Basics', size: [120, 124], pins: tr, props: { kind: { label: 'Kind', options: ['NPN (2N2222)', 'MOSFET (IRLZ44N)'], value: 'NPN (2N2222)' } },
  solve(c, p) { if (p.props.kind.startsWith('NPN')) c.diode('base', 'b', 'e', 0.65, 15); else c.resistor('b', 'e', 1e7); c.resistor('c', 'e', p.mem.on ? 0.3 : 1e9); },
  after(c, p) {
    const npn = p.props.kind.startsWith('NPN'), base = npn ? c.current('base') : 0, on = npn ? base > 5e-5 : !c.floating('b') && c.volts('b', 'e') > 2, changed = on !== !!p.mem.on;
    p.mem.on = on; p.mem.base = base; p.mem.load = Math.abs(c.volts('c', 'e')) / (on ? 0.3 : 1e9);
    return changed;
  },
  measure: () => ({}), view: (m, p) => ({ on: !!p.mem.on, warn: p.mem.base > 0.04 ? 'The base needs a resistor of about 1 kΩ.' : p.props.kind.startsWith('NPN') && p.mem.load > 0.8 ? 'Too much current for this transistor.' : '' }),
  draw: p => `${legs(tr, 40)}<path d="M22 62V34a38 30 0 0 1 76 0V62Z" fill="#22282b"/>${text(60, 36, p.props.kind.startsWith('NPN') ? 'NPN' : 'MOSFET', { class: 'part-text light small' })}${[...(p.props.kind.startsWith('NPN') ? 'BCE' : 'GDS')].map((name, i) => text(35 + i * 25, 57, name, { class: 'part-text light strong' })).join('')}<circle cx="60" cy="15" r="5" class="lamp" data-id="lamp"/>`,
  update(root, p) { root.querySelector('[data-id=lamp]').classList.toggle('on', !!p.view.on); }
};
const di = row({ a: '', k: '' }, 'left', 4, 16, 0); di.k = { x: 106, y: 16, side: 'right', label: '' };
export const diode = {
  type: 'diode', label: 'Diode (1N4007)', group: 'Basics', size: [110, 44], pins: di, props: {},
  solve: c => c.diode('d', 'a', 'k', 0.7, 0.1), measure: c => ({ mA: c.current('d') * 1000 }), view: m => ({ on: m.mA > 0.1, warn: m.mA > 1500 ? 'Too much current for this diode.' : '' }),
  draw: () => `<path d="M4 16H106" class="leg"/><rect x="28" y="4" width="54" height="24" rx="4" fill="#22282b"/><rect x="68" y="4" width="7" height="24" fill="#dfe4e2"/>${text(20, 42, '+')}${text(90, 42, '−')}`
};
