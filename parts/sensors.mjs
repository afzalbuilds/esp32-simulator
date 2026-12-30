import { legs, moveSlider, pads, pcb, power, round, row, SENSORS, set, slider, text, weak } from './shared.mjs';
// Sensors with a simple output: a time, a voltage or a resistance.

/** The sensor sends the time that sound needs, see runtime/src/devices/hcsr04.cpp. The older type answers with 5 V, too much for a pin of a board with 3.3 V. */
export const hcsr04 = {
  type: 'hcsr04', label: 'Distance sensor (HC-SR04)', group: SENSORS.move, size: [250, 172], pins: row({ vcc: 'VCC', trig: 'TRIG', echo: 'ECHO', gnd: 'GND' }, 'bottom', 59, 164, 44),
  props: { model: { label: 'Type', options: ['HC-SR04 (5 V)', 'HC-SR04P (3.3 V)'], value: 'HC-SR04 (5 V)' } },
  input: { distance: 50 },
  solve(c, p) { c.resistor('vcc', 'gnd', 330); c.resistor('trig', 'gnd', 100000); if (p.mem.on) c.source('echo', 'gnd', 0, 200); },
  after(c, p) { const changed = power(c, p, p.props.model.startsWith('HC-SR04P') ? 2.9 : 4.4); p.mem.direct = p.mem.volts > 3.8 && c.high < 4 && c.gpio('echo').length > 0; return changed; },
  device: (c, p) => p.mem.on ? c.gpio('trig').flatMap(trigger => c.gpio('echo', true).map(echo => ({ kind: 'hcsr04', trigger, echo, centimeters: p.input.distance }))) : [],
  measure: () => ({}),
  view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 4.4, p.mem.on ? '' : 'This type needs 5 V. Use the VIN pin.') || (p.mem.direct ? 'ECHO gives 5 V. Use two resistors (1 kΩ and 2 kΩ), or the type HC-SR04P with 3V3.' : '') }),
  draw: () => `${pcb(250, 172, '#1b5fa8')}${[62, 188].map(x => `<circle cx="${x}" cy="54" r="41" fill="#c7ced1"/><circle cx="${x}" cy="54" r="33" fill="#3c4448"/><path d="M${x - 22} 32l44 44M${x + 22} 32l-44 44M${x - 31} 54h62M${x} 23v62" stroke="#7d888d" stroke-width="2"/>`).join('')}
    ${text(125, 118, '', { class: 'part-text light strong', id: 'value' })}${slider('distance', { min: 2, max: 420, x: 26, y: 100, w: 198, label: 'Distance in centimeters' })}${pads(hcsr04.pins)}`,
  update(root, p) { moveSlider(root, 'distance', p.input.distance); set(root, 'value', p.input.distance > 400 ? 'nothing in reach' : `${p.input.distance} cm`); }
};

/** Every sensor of this kind has its own number. Here it comes from the name in the circuit. */
export const serialNumber = id => { let a = 0x811C9DC5, b = 0x1234; for (const c of id) { a = Math.imul(a ^ c.charCodeAt(0), 0x01000193) >>> 0; b = (b * 31 + c.charCodeAt(0)) & 0xFFFF; } return a.toString(16).padStart(8, '0') + b.toString(16).padStart(4, '0'); };
export const ds18b20 = {
  type: 'ds18b20', label: 'DS18B20 temperature', group: SENSORS.air, size: [190, 128], pins: row({ gnd: 'GND', dq: 'DATA', vcc: 'VCC' }, 'bottom', 55, 120, 40),
  props: {}, input: { celsius: 21 },
  solve(c) { c.resistor('vcc', 'gnd', 5000); },
  after(c, p) { const changed = power(c, p, 2.9); p.mem.pull = c.pullUp('dq'); return changed; },
  device: (c, p) => p.mem.on && p.mem.pull < 20000 ? c.gpio('dq').map(pin => ({ kind: 'ds18b20', pin, id: serialNumber(p.id), celsius: p.input.celsius })) : [],
  measure: () => ({}),
  view: (m, p) => ({ off: !p.mem.on, warn: p.mem.on && !(p.mem.pull < 20000) ? 'DATA needs a resistor of 4.7 kΩ to VCC.' : '' }),
  draw: () => `${legs(ds18b20.pins, 34)}<path d="M4 88V22Q4 4 24 4H166Q186 4 186 22V88Z" fill="#22282b"/>${text(20, 34, 'DS18B20', { anchor: 'start', class: 'part-text light small' })}${text(172, 34, '', { anchor: 'end', class: 'part-text light strong', id: 'value' })}${slider('celsius', { min: -30, max: 100, step: 0.5, x: 24, y: 56, w: 142, label: 'Temperature in degrees Celsius' })}
    ${Object.values(ds18b20.pins).map(q => text(q.x, 83, q.label, { class: 'part-text light small' })).join('')}`,
  update(root, p) { moveSlider(root, 'celsius', p.input.celsius); set(root, 'value', `${Number(p.input.celsius).toFixed(1)} °C`); }
};

/** Two legs, and a resistance that depends on something. */
const resistive = ({ type, label, group, face, key, start, range, ohms, value }) => ({
  type, label, group, size: [196, 118], pins: row({ a: '', b: '' }, 'bottom', 24, 112, 40), analog: ['a', 'b'], props: {}, input: { [key]: start },
  solve(c, p) { c.resistor('a', 'b', ohms(p.input[key])); },
  measure: () => ({}), view: () => ({}),
  draw: () => `${legs(row({ a: '', b: '' }, 'bottom', 24, 112, 40), 60)}<g transform="translate(-31 4)">${face}</g>${slider(key, { ...range, x: 90, y: 66, w: 92, label })}${text(136, 40, '', { class: 'part-text strong', id: 'value' })}`,
  update(root, p) { moveSlider(root, key, p.input[key]); set(root, 'value', value(p.input[key])); }
});
/** 0 to 100 of the slider are 0.1 to 10000 lux, as the eye sees it. */
export const lux = v => 10 ** (v / 20 - 1);
export const luxText = v => { const l = lux(v); return `${l < 10 ? round(l, 1) : Math.round(l / 10 ** Math.floor(Math.log10(l) - 1)) * 10 ** Math.floor(Math.log10(l) - 1)} lux`; };
const lightOhms = v => Math.min(1e6, 15000 * (lux(v) / 10) ** -0.7);
export const ldr = resistive({ type: 'ldr', label: 'Light resistor (LDR)', group: SENSORS.more, key: 'light', start: 50, range: { min: 0, max: 100 }, ohms: lightOhms, value: luxText,
  face: '<circle cx="75" cy="30" r="27" fill="#c9793a"/><path d="M57 22h30q6 0 6 5t-6 5H63q-6 0-6 5t6 5h30" fill="none" stroke="#7a3d12" stroke-width="4"/>' });
export const ntc = resistive({ type: 'ntc', label: 'Thermistor 10 kΩ (NTC)', group: SENSORS.air, key: 'celsius', start: 25, range: { min: -20, max: 100 }, ohms: t => 10000 * Math.exp(3950 * (1 / (t + 273.15) - 1 / 298.15)), value: v => `${v} °C`,
  face: '<circle cx="75" cy="30" r="24" fill="#2a3a33"/><text x="75" y="36" class="part-text light small" text-anchor="middle">103</text>' });

/** Boards with an analog output (AO), and a digital one (DO) that changes at a limit. Its small screw is the setting "Limit". */
const board = ({ type, label, group, color, face, start, least, volts, over, value, name }) => ({
  type, label, group, size: [210, 156], pins: row({ vcc: 'VCC', gnd: 'GND', do: 'DO', ao: 'AO' }, 'bottom', 45, 148, 40), analog: ['ao'],
  props: { limit: { label: 'Limit in %', value: 50 } }, input: { value: start },
  solve(c, p) { c.resistor('vcc', 'gnd', least > 4 ? 40 : 1500); if (p.mem.on) { c.source('ao', 'gnd', volts(p.input.value) * p.mem.volts, 2000); c.source('do', 'gnd', over(p.input.value, p.props.limit) ? 0 : p.mem.volts, 2000); } },
  after: (c, p) => power(c, p, least),
  measure: () => ({}),
  view: (m, p) => ({ off: !p.mem.on, on: p.mem.on && over(p.input.value, p.props.limit), warn: weak(p, least, 'This sensor needs 5 V. Use the VIN pin.') }),
  draw() { return `${pcb(210, 156, color)}${face}${text(196, 32, '', { anchor: 'end', class: 'part-text light strong', id: 'value' })}<circle cx="190" cy="54" r="6" class="lamp" data-id="lamp"/>${text(178, 59, 'DO', { anchor: 'end', class: 'part-text light small' })}${slider('value', { min: 0, max: 100, x: 24, y: 96, w: 162, label: name })}${pads(this.pins)}`; },
  update(root, p) { moveSlider(root, 'value', p.input.value); set(root, 'value', value(p.input.value)); root.querySelector('[data-id=lamp]').classList.toggle('on', !!p.view.on); }
});
export const lightSensor = board({ type: 'light-sensor', label: 'Light sensor board', group: SENSORS.more, color: '#1f5f9e', least: 2.9, start: 60, name: 'Light',
  volts: v => lightOhms(v) / (lightOhms(v) + 10000), over: (v, limit) => v > limit, value: luxText,
  face: '<circle cx="48" cy="46" r="24" fill="#c9793a"/><path d="M34 39h26q5 0 5 4t-5 4H39q-5 0-5 4t5 4h26" fill="none" stroke="#7a3d12" stroke-width="3.5"/>' });
export const gas = board({ type: 'gas', label: 'Gas and smoke sensor (MQ-2)', group: SENSORS.air, color: '#2b6cb0', least: 4.4, start: 5, name: 'Gas',
  volts: v => 0.04 + 0.6 * (v / 100) ** 0.6, over: (v, limit) => v > limit, value: v => `Gas ${v} %`,
  face: '<circle cx="54" cy="46" r="34" fill="#c5ccce"/><circle cx="54" cy="46" r="25" fill="#9aa5a8"/><path d="M34 34l40 24M34 58l40-24M54 22v48M30 46h48" stroke="#6c787c" stroke-width="2"/>' });

/** A scale: a bar of metal that bends a little, and the chip HX711 that measures it. 24 clocks bring the 24 bits of one value. The chip sleeps while
 *  its clock stays HIGH for more than 60 microseconds. After that, and after power on, the first value needs 400 ms, and DT is HIGH until then.
 *  A busy computer can make a short pulse of the sketch longer. So in the usual way only 50 ms are a sleep, and nothing in the middle of a value.
 *  After the first bit, the next pulse tells it: nobody asks a chip that still measures, so the sketch only goes on with its value. */
const hxPins = row({ gnd: 'GND', dt: 'DT', sck: 'SCK', vcc: 'VCC' }, 'left', 8, 34, 28);
export const hx711 = {
  type: 'hx711', label: 'Scale (load cell with HX711)', group: SENSORS.more, size: [300, 158], pins: hxPins,
  props: { counts: { label: 'Counts for 1 g', value: 420 }, zero: { label: 'Counts when empty', value: 8000 } }, input: { grams: 0 },
  solve(c, p) { c.resistor('vcc', 'gnd', 2200); if (p.mem.out?.dt != null) c.source('dt', 'gnd', p.mem.out.dt ? p.mem.volts : 0, 100); },
  after(c, p) { const changed = power(c, p, 2.7); if (changed && p.mem.on) { p.mem.out = { dt: 1 }; p.mem.next = Date.now() + 400; } return changed; },
  listens: ['sck'], outputs: ['dt'],
  edge(p, pin, level, api) {
    const m = p.mem;
    if (level === 1) { m.high = api.time; if (m.first && !m.ready) m.ready = true; m.first = false; }
    else if (m.on && api.time - m.high > (api.exact ? 60 : m.left > 0 && m.left < 23 ? Infinity : 50000)) { m.first = !api.exact && m.ready && m.left === 23; m.ready = false; m.next = Date.now() + 400; api.out('dt', 1); }
    if (!m.on || level !== 1 || !m.ready) return;
    if (m.left > 0) { m.left--; api.out('dt', m.raw >> m.left & 1); } else { m.ready = false; m.next = Date.now() + 100; api.out('dt', 1); }
  },
  tick(p, api) {
    const m = p.mem;
    if (!m.on || m.ready || Date.now() < (m.next || 0)) return;
    m.ready = true; m.left = 24; m.raw = Math.round(p.props.zero + p.input.grams * p.props.counts + Math.random() * 20 - 10) & 0xFFFFFF;
    api.out('dt', 0);
  },
  measure: () => ({}), view: (m, p) => ({ off: !p.mem.on, warn: weak(p, 2.7, '') }),
  draw: () => `${pcb(118, 158, '#1d7a4a', false)}<rect x="55" y="56" width="52" height="42" rx="3" fill="#15191b"/>${text(81, 82, 'HX711', { class: 'part-text light small' })}<path d="M116 40h16M116 56h16M116 72h16M116 88h16" stroke="#7d888d" stroke-width="3"/><rect x="130" y="62" width="164" height="30" rx="4" fill="#bcc5c8"/><circle cx="212" cy="77" r="9" fill="#e7ece6"/>
    <g data-id="load"><path d="M182 62l8-34h44l8 34Z" fill="#6b7780"/></g>${text(212, 116, '', { class: 'part-text strong', id: 'value' })}${slider('grams', { min: 0, max: 5000, step: 10, x: 146, y: 138, w: 134, label: 'Weight in grams' })}${pads(hxPins)}`,
  update(root, p) { moveSlider(root, 'grams', p.input.grams); set(root, 'value', `${p.input.grams} g`); root.querySelector('[data-id=load]').style.opacity = p.input.grams ? 1 : 0.15; }
};
