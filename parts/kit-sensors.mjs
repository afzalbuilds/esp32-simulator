import { legs, moveSlider, pads, pcb, power, press, row, SENSORS, set, slider, text, weak } from './shared.mjs';
// The simple sensors of starter kits. Many of them only say yes or no. Names and order of the pins are the ones of the real boards.
// docs/LIMITS.md says which numbers come from a data sheet, and which are only typical.

const show = (root, id, on) => { root.querySelector(`[data-id="${id}"]`).style.opacity = on ? 1 : 0; };
const lamp = (root, on) => root.querySelector('[data-id=lamp]').classList.toggle('on', !!on);
const enough = 'It gets too little voltage. Use the 3V3 pin.';

// ---------- contacts: two legs and no electronics ----------

/** SW-520D. Two small balls close the contact while the legs look down. Its data sheet: open above 45 degrees at the latest. */
const TIPS = 45;
export const tilt = {
  type: 'tilt', label: 'Tilt switch (SW-520D)', group: SENSORS.move, size: [214, 124], pins: row({ a: '', b: '' }, 'bottom', 26, 118, 40),
  props: {}, input: { angle: 0 },
  solve(c, p) { if (p.input.angle <= TIPS) c.resistor('a', 'b', 5); },
  measure: () => ({}), view: (m, p) => ({ closed: p.input.angle <= TIPS }),
  draw: () => `${legs(tilt.pins, 46)}<circle cx="46" cy="42" r="38" fill="#eef2ef" stroke="#8b9a94" stroke-width="2"/>
    <g data-id="tube"><path d="M39 64v7M53 64v7" class="leg"/><rect x="32" y="16" width="28" height="48" rx="6" fill="#3a464c"/><rect x="36" y="20" width="20" height="40" rx="4" fill="#aebbc0"/><path d="M39 60v-6M53 60v-6" stroke="#c8a951" stroke-width="4"/><g data-id="balls" fill="#f4f7f8" stroke="#59666c" stroke-width="1.5"><circle cx="46" cy="50" r="6.5"/><circle cx="46" cy="37" r="6.5"/></g></g>
    ${text(154, 24, '', { class: 'part-text strong', id: 'value' })}${slider('angle', { min: 0, max: 180, step: 5, x: 106, y: 50, w: 96, label: 'Angle: 0 is upright, 90 is on its side' })}${text(154, 84, '', { id: 'state' })}`,
  update(root, p) {
    const { angle } = p.input;
    moveSlider(root, 'angle', angle); set(root, 'value', angle ? `${angle}°` : '0° upright'); set(root, 'state', p.view.closed ? 'contact closed' : 'contact open');
    root.querySelector('[data-id=tube]').setAttribute('transform', `rotate(${angle} 46 42)`);
    root.querySelector('[data-id=balls]').setAttribute('transform', p.view.closed ? '' : 'translate(0 -9)');
  }
};

/** MC-38: the magnet on the door closes the contact in the frame. */
export const reed = {
  type: 'reed', label: 'Door sensor (reed switch)', group: SENSORS.move, size: [262, 118], pins: row({ a: '', b: '' }, 'bottom', 36, 112, 40),
  props: {}, input: { open: false },
  solve(c, p) { if (!p.input.open) c.resistor('a', 'b', 0.2); },
  measure: () => ({}), view: (m, p) => ({ open: !!p.input.open }),
  draw: () => `${legs(reed.pins, 62)}<rect x="6" y="8" width="102" height="44" rx="6" fill="#f2f4f2" stroke="#8b9a94" stroke-width="2"/><circle cx="18" cy="30" r="5" fill="#b9c2be"/><circle cx="96" cy="30" r="5" fill="#b9c2be"/>${text(57, 35, 'Switch', { class: 'part-text small' })}
    ${press({ toggle: 'open' }, 'Door: open or close', `<rect x="114" y="8" width="142" height="96" fill="transparent"/><g data-id="magnet"><rect x="114" y="8" width="102" height="44" rx="6" fill="#f2f4f2" stroke="#8b9a94" stroke-width="2"/><circle cx="126" cy="30" r="5" fill="#b9c2be"/><circle cx="204" cy="30" r="5" fill="#b9c2be"/>${text(165, 35, 'Magnet', { class: 'part-text small' })}</g>
    <rect x="114" y="68" width="142" height="36" rx="10" class="pill" data-id="pill"/>${text(185, 91, '', { class: 'part-text strong', id: 'state' })}`)}`,
  update(root, p) { set(root, 'state', p.view.open ? 'Door open' : 'Door closed'); root.querySelector('[data-id=pill]').classList.toggle('on', !!p.view.open); root.querySelector('[data-id=magnet]').setAttribute('transform', p.view.open ? 'translate(40 0)' : ''); }
};

// ---------- boards with the chip LM393 ----------
// It compares the voltage of the sensor with the voltage of the small blue screw. Its output can only pull the pin LOW. A resistor of
// 10 kΩ on the board makes it HIGH again. The lamp is between this output and VCC, so it is on while the pin is LOW.

const output = (c, p, pin, low) => { c.resistor(pin, 'vcc', 10000); if (p.mem.on && low) c.resistor(pin, 'gnd', 40); };
const screw = (x, y) => `<rect x="${x}" y="${y}" width="26" height="26" rx="3" fill="#4a8df0" stroke="#17458f"/><circle cx="${x + 13}" cy="${y + 13}" r="8" fill="#dfe5e8"/><path d="M${x + 13} ${y + 7}v12M${x + 7} ${y + 13}h12" stroke="#5a676d" stroke-width="2.5"/>`;
const chip = (x, y) => `<path d="M${x + 6} ${y - 4}v28M${x + 14} ${y - 4}v28M${x + 22} ${y - 4}v28M${x + 30} ${y - 4}v28" stroke="#c3cacc" stroke-width="3"/><rect x="${x}" y="${y}" width="36" height="20" rx="2" fill="#14181a"/>`;
const light = (x, y, name) => `<circle cx="${x}" cy="${y}" r="6" class="lamp" data-id="lamp"/>${text(x - 12, y + 5, name, { anchor: 'end', class: 'part-text light small' })}`;

/** With a pin AO: the sensor and 10 kΩ share the voltage. ohms(value) is the resistance of the sensor. The more it feels, the lower is AO. */
const both = ({ ohms, look, words, name, x = 24, y, w = 176, ...kind }) => ({
  group: SENSORS.more, analog: ['ao'], props: { limit: { label: 'Limit in %', value: 50 } }, input: { value: 0 },
  solve(c, p) { c.resistor('vcc', 'gnd', 1500); c.resistor('ao', 'vcc', 10000); if (p.input.value > 0) c.resistor('ao', 'gnd', ohms(p.input.value)); output(c, p, 'do', p.input.value > p.props.limit); },
  after: (c, p) => power(c, p, 2.9),
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, on: !!p.mem.on && p.input.value > p.props.limit, warn: weak(p, 2.9, enough) }),
  update(root, p) { moveSlider(root, 'value', p.input.value); set(root, 'value', words(p.input.value)); lamp(root, p.view.on); look(root, p.input.value); },
  slide: () => slider('value', { min: 0, max: 100, x, y, w, label: name }),
  ...kind
});
const order = { ao: 'AO', do: 'DO', gnd: 'GND', vcc: 'VCC' };

export const flame = both({
  type: 'flame', label: 'Flame sensor', size: [224, 176], pins: row(order, 'bottom', 52, 168, 40), name: 'Fire', y: 122,
  ohms: v => 10000 * (100 / (0.96 * v) - 1), words: v => v ? `Fire ${v} %` : 'No fire',
  draw() { return `<path d="M42 46V22a14 14 0 0 1 28 0V46Z" fill="#14181a" stroke="#3a464c" stroke-width="2"/><g transform="translate(0 40)">${pcb(224, 136, '#1f5f9e')}</g>${screw(24, 62)}${chip(62, 65)}
    <g data-id="fire"><path d="M0 0C-17 0-23-14-15-27-13-20-9-18-6-20-10-33 0-42 4-47 4-36 17-30 17-15 17-6 10 0 0 0Z" fill="#ff8a1f"/><path d="M0-2C-8-2-11-9-7-16-5-11-2-11-1-14 0-19 3-22 4-25 6-18 10-15 9-9 8-4 5-2 0-2Z" fill="#ffe066"/></g>
    ${text(210, 78, '', { anchor: 'end', class: 'part-text light strong', id: 'value' })}${light(200, 97, 'DO')}${this.slide()}${pads(this.pins)}`; },
  look(root, v) { const e = root.querySelector('[data-id=fire]'); e.setAttribute('transform', `translate(106 44) scale(${0.4 + 0.5 * v / 100})`); e.style.opacity = v ? 1 : 0; }
});

/** A plate with open copper lines, and the board that measures it. Water between the lines lets the current through. */
const drops = [[34, 26], [92, 42], [58, 70], [108, 78], [30, 58], [74, 22], [84, 88], [46, 90]];
export const rain = both({
  type: 'rain', label: 'Rain sensor', size: [306, 172], pins: row(order, 'bottom', 174, 164, 36), name: 'Rain', x: 18, y: 126, w: 100,
  ohms: v => 500000 / v, words: v => v ? `Wet ${v} %` : 'Dry',
  draw() { return `<path d="M130 44h24M130 60h24" stroke="#14181a" stroke-width="4"/><rect x="3" y="3" width="130" height="104" rx="5" fill="#1c2325"/><path d="M12 12H124M12 98H124M${Array.from({ length: 11 }, (_, i) => `${18 + 10 * i} ${i % 2 ? 12 : 22}V${i % 2 ? 88 : 98}`).join('M')}" stroke="#d29058" stroke-width="4" fill="none"/>
    ${drops.map(([x, y], i) => `<path data-id="drop${i}" transform="translate(${x} ${y})" d="M0-12C6-4 9 0 9 5a9 9 0 0 1-18 0C-9 0-6-4 0-12Z" fill="#7cc8ff" stroke="#1f6fae" stroke-width="1.5"/>`).join('')}${text(68, 158, '', { class: 'part-text strong', id: 'value' })}
    <g transform="translate(150 0)">${pcb(156, 172, '#1f5f9e')}</g>${screw(172, 34)}${chip(214, 37)}${light(282, 92, 'DO')}${this.slide()}${pads(this.pins)}`; },
  look(root, v) { drops.forEach((_, i) => show(root, `drop${i}`, v > i * 100 / drops.length)); }
});

/** SW-420. At rest its contact is closed, and DO is LOW. When something shakes it, the contact opens for some milliseconds, again and again.
 *  These lengths (microseconds: HIGH, LOW, HIGH ...) are typical, not measured. Always the same, so that a test gives the same result again. */
const shakes = [4000, 6000, 1500, 9000, 8000, 5000, 2500, 7000, 11000, 4000, 900, 8000, 6000];
const shake = (p, api) => { if (!p.mem.on) return; p.mem.sent = Date.now(); api.pulses({ do: [0, ...shakes] }, 1); };
export const vibration = {
  type: 'vibration', label: 'Vibration sensor (SW-420)', group: SENSORS.move, size: [196, 150], pins: row({ do: 'DO', gnd: 'GND', vcc: 'VCC' }, 'bottom', 58, 142, 40),
  props: {}, input: { shaken: false },
  solve(c, p) { c.resistor('vcc', 'gnd', 1500); output(c, p, 'do', true); },
  after: (c, p) => power(c, p, 2.9),
  onInput(p, key, api) { if (p.input.shaken) shake(p, api); },
  tick(p, api) { if (p.input.shaken && Date.now() - (p.mem.sent || 0) >= 90) shake(p, api); },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, shaken: !!p.input.shaken, warn: weak(p, 2.9, enough) }),
  draw: () => `${pcb(196, 150, '#1f5f9e')}${press({ hold: 'shaken' }, 'Vibration sensor: shake it', `<rect x="24" y="24" width="152" height="78" fill="transparent"/><rect x="24" y="24" width="34" height="78" rx="10" fill="#5fb0ff" stroke="#17458f" stroke-width="2"/><path d="M25 38h32M25 88h32" stroke="#2f76c4" stroke-width="3"/><path data-id="waves" d="M16 44q-6 9 0 18t0 18M66 44q6 9 0 18t0 18" fill="none" stroke="#ffd55c" stroke-width="4" stroke-linecap="round"/><rect x="84" y="26" width="92" height="36" rx="12" class="pill" data-id="pill"/>${text(130, 49, 'Shake', { class: 'part-text strong' })}`)}
    ${light(170, 90, 'DO')}${pads(vibration.pins)}`,
  update(root, p) { lamp(root, !p.view.off && !p.view.shaken); show(root, 'waves', p.view.shaken); root.querySelector('[data-id=pill]').classList.toggle('on', p.view.shaken); }
};

/** An infrared light, and an eye for the light that comes back. */
const far = 50, reach = p => Math.min(30, Math.max(2, +p.props.reach || 0));
export const obstacle = {
  type: 'obstacle', label: 'Obstacle sensor (infrared)', group: SENSORS.move, size: [224, 190], pins: row({ out: 'OUT', gnd: 'GND', vcc: 'VCC' }, 'bottom', 72, 182, 40),
  props: { reach: { label: 'Reach in cm (2 to 30)', value: 15 } }, input: { distance: far },
  solve(c, p) { c.resistor('vcc', 'gnd', 140); output(c, p, 'out', p.input.distance <= reach(p)); },   // most of the current is for its light
  after: (c, p) => power(c, p, 2.9),
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, on: !!p.mem.on && p.input.distance <= reach(p), warn: weak(p, 2.9, enough) }),
  draw: () => `<g data-id="wall"><rect x="24" y="-12" width="96" height="12" rx="2" fill="#a06a3f" stroke="#6d4526" stroke-width="2"/></g><path data-id="beam" fill="none" stroke="#e0402f" stroke-width="2.5" stroke-dasharray="5 4"/>
    <path d="M40 72V50a10 10 0 0 1 20 0V72Z" fill="#e6edf0" stroke="#8fa0a8" stroke-width="2"/><path d="M84 72V50a10 10 0 0 1 20 0V72Z" fill="#14181a" stroke="#3a464c" stroke-width="2"/><g transform="translate(0 62)">${pcb(224, 128, '#1f5f9e')}</g>${screw(24, 84)}${chip(62, 87)}
    ${text(210, 94, '', { anchor: 'end', class: 'part-text light strong', id: 'value' })}${light(200, 114, 'OUT')}${slider('distance', { min: 2, max: far, x: 24, y: 138, w: 176, label: 'Obstacle: distance in centimeters' })}${pads(obstacle.pins)}`,
  update(root, p) {
    const { distance } = p.input, free = distance >= far, y = 36 - Math.round(20 * Math.min(distance, far) / far);
    moveSlider(root, 'distance', distance); set(root, 'value', free ? 'nothing' : `${distance} cm`); lamp(root, p.view.on);
    root.querySelector('[data-id=wall]').setAttribute('transform', `translate(0 ${y})`); show(root, 'wall', !free);
    root.querySelector('[data-id=beam]').setAttribute('d', `M50 40L72 ${y + 2}L94 40`); show(root, 'beam', p.view.on);
  }
};

/** TCRT5000: white paper sends the infrared light back, a black line does not. The board lies on the floor, seen from above. */
export const line = {
  type: 'line', label: 'Line sensor (TCRT5000)', group: SENSORS.move, size: [196, 176], pins: row({ gnd: 'G', vcc: 'V+', s: 'S' }, 'bottom', 48, 168, 36),
  props: {}, input: { black: false },
  solve(c, p) { c.resistor('vcc', 'gnd', 200); output(c, p, 's', !p.input.black); },
  after: (c, p) => power(c, p, 2.9),
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, on: !!p.mem.on && !p.input.black, black: !!p.input.black, warn: weak(p, 2.9, enough) }),
  draw: () => `<rect x="2" y="2" width="192" height="172" rx="6" fill="#fbfbf7" stroke="#b9c2be" stroke-width="2"/><rect data-id="track" y="3" width="26" height="170" fill="#14181a"/>
    ${press({ toggle: 'black' }, 'Line sensor: move the black line', `<rect x="28" y="34" width="112" height="140" rx="6" fill="#26313a"/><rect x="60" y="44" width="48" height="26" rx="3" fill="#0b0e10" stroke="#59666c"/><circle cx="74" cy="57" r="8" fill="#5f86d8"/><circle cx="95" cy="57" r="8" fill="#22282b" stroke="#59666c"/><rect x="40" y="82" width="88" height="30" rx="10" class="pill" data-id="pill"/>${text(84, 102, '', { class: 'part-text strong', id: 'state' })}`)}
    ${light(122, 130, 'S')}${pads(line.pins)}`,
  update(root, p) { root.querySelector('[data-id=track]').setAttribute('x', p.view.black ? 71 : 155); set(root, 'state', p.view.black ? 'Black' : 'White'); lamp(root, p.view.on); }
};

// ---------- sensors with an analog output ----------

/** 49E: half of the supply without a magnet, and 1.6 mV more or less for every gauss at 5 V. The output ends 0.8 V before GND and VCC. */
export const hall = {
  type: 'hall', label: 'Magnet sensor (hall, 49E)', group: SENSORS.move, size: [204, 184], pins: row({ gnd: '−', vcc: '+', s: 'S' }, 'bottom', 62, 176, 40), analog: ['s'],
  props: {}, input: { field: 0 },
  solve(c, p) { c.resistor('vcc', 'gnd', 1000); if (p.mem.on) { const v = p.mem.volts; c.source('s', 'gnd', Math.min(v - 0.8, Math.max(0.8, v / 2 + p.input.field * 0.0016 * v / 5)), 50); } },
  after(c, p) { const was = p.mem.volts, changed = power(c, p, 2.9); return changed || Math.abs(p.mem.volts - was) > 0.001; },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 2.9, enough) }),
  draw: () => `<g data-id="bar"><rect x="0" y="12" width="44" height="28" rx="3" data-id="back"/><rect x="44" y="12" width="44" height="28" rx="3" data-id="front"/>${text(22, 32, '', { class: 'part-text light strong', id: 'backName' })}${text(66, 32, '', { class: 'part-text light strong', id: 'frontName' })}</g>
    <path d="M160 40V62M170 40V62M180 40V62" class="leg"/><path d="M152 14h32a4 4 0 0 1 4 4V42H152Z" fill="#14181a"/>${text(170, 34, '49E', { class: 'part-text light small' })}<g transform="translate(0 54)">${pcb(204, 130, '#22282b')}</g>
    ${text(102, 88, '', { class: 'part-text light strong', id: 'value' })}<path d="M102 102v24" stroke="#fff8" stroke-width="2"/>${slider('field', { min: -1000, max: 1000, step: 20, x: 24, y: 114, w: 156, label: 'Magnet in gauss: north pole below 0, south pole above 0' })}${text(24, 142, 'N', { class: 'part-text light small' })}${text(180, 142, 'S', { class: 'part-text light small' })}${pads(hall.pins)}`,
  update(root, p) {
    const { field } = p.input, near = Math.abs(field) / 1000, poles = field < 0 ? ['S', 'N'] : ['N', 'S'];
    moveSlider(root, 'field', field); set(root, 'value', field ? `${field > 0 ? 'South' : 'North'} pole, ${Math.abs(field)} G` : 'No magnet');
    for (const [i, id] of ['back', 'front'].entries()) { root.querySelector(`[data-id=${id}]`).setAttribute('fill', poles[i] === 'N' ? '#d8352a' : '#2f6fed'); set(root, `${id}Name`, poles[i]); }
    const bar = root.querySelector('[data-id=bar]'); bar.setAttribute('transform', `translate(${4 + Math.round(50 * near)} 0)`); bar.style.opacity = field ? 1 : 0.2;
  }
};

/** Ten copper lines in the water, and a transistor: 100 Ω to plus, water, base. The output is over 100 Ω to minus (circuit of SunFounder).
 *  The resistance of the water, 14 kΩ when all is covered, is typical for tap water. */
export const waterLevel = {
  type: 'water-level', label: 'Water level sensor', group: SENSORS.more, size: [196, 246], pins: row({ s: 'S', vcc: '+', gnd: '−' }, 'top', 58, 6, 40), analog: ['s'],
  props: {}, input: { level: 0 },
  solve(c, p) {
    const { level } = p.input, gain = 20100, v = p.mem.on && level > 0 ? Math.max(0, p.mem.volts - 0.7) * gain / (gain + 100 + 1400000 / level) : 0;
    c.resistor('vcc', 'gnd', 1500); c.source('s', 'gnd', v, 100); if (v > 0.001) c.resistor('vcc', 'gnd', p.mem.volts * 100 / v);   // the current of the output comes from plus
  },
  after(c, p) { const was = p.mem.volts, changed = power(c, p, 2.5); return changed || Math.abs(p.mem.volts - was) > 0.005; },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 2.5, enough) }),
  draw: () => `<path d="M37 2H159a6 6 0 0 1 6 6V52L146 72V188H50V72L31 52V8a6 6 0 0 1 6-6Z" fill="#b3282d"/><path d="M${Array.from({ length: 10 }, (_, i) => `${57 + 9.1 * i} 82V184`).join('M')}" stroke="#d8dee0" stroke-width="4"/><circle cx="148" cy="42" r="6" class="lamp" data-id="lamp"/>${text(98, 60, 'Water sensor', { class: 'part-text light small' })}
    ${Object.values(waterLevel.pins).map(q => `<circle cx="${q.x}" cy="${q.y}" r="6" class="pad"/>${text(q.x, 30, q.label, { class: 'part-text light strong' })}`).join('')}
    <rect data-id="water" x="14" width="168" fill="#3f9fe0" fill-opacity=".55"/><path d="M12 76V188a8 8 0 0 0 8 8H176a8 8 0 0 0 8-8V76" fill="none" stroke="#8b9a94" stroke-width="4"/>
    ${slider('level', { min: 0, max: 100, x: 24, y: 214, w: 148, label: 'Water level' })}${text(98, 240, '', { class: 'part-text strong', id: 'value' })}`,
  update(root, p) {
    const { level } = p.input, h = level ? 8 + Math.round(level * 1.02) : 0, water = root.querySelector('[data-id=water]');
    moveSlider(root, 'level', level); set(root, 'value', level ? `Water ${level} %` : 'No water'); lamp(root, !p.view.off);
    water.setAttribute('y', 194 - h); water.setAttribute('height', h);
  }
};
