import { moveSlider, pads, pcb, power, press, row, set, slider, text, weak } from './shared.mjs';
// CAN: the network of cars and machines. The module puts the bits of the chip onto the two wires CANH and CANL. The rules of the bus are in server/can.mjs.
const name = f => `0x${f.id.toString(16).toUpperCase().padStart(f.ext ? 8 : 3, '0')}`;
const wires = row({ canh: 'CANH', canl: 'CANL' }, 'right', 212, 62, 44), mp = { ...row({ vcc: '3V3', gnd: 'GND', ctx: 'CTX', crx: 'CRX' }, 'left', 8, 36, 30), ...wires };

export const canModule = {
  type: 'canmodule', label: 'CAN module SN65HVD230', group: 'Modules', size: [220, 170], pins: mp, quiet: ['ctx', 'crx', 'canh', 'canl'], props: {}, input: {},
  solve(c, p) { c.resistor('vcc', 'gnd', 1000); if (p.mem.on) c.source('crx', 'gnd', p.mem.volts, 200); },   // a silent bus is HIGH at CRX
  after: (c, p) => power(c, p, 2.9),
  can: { way: 'module', pins: { h: 'canh', l: 'canl', tx: 'ctx', rx: 'crx' }, on: p => !!p.mem.on, news(p, frame, sent) { const m = p.mem; m[sent ? 'sent' : 'got'] = (m[sent ? 'sent' : 'got'] || 0) + 1; m.last = `${sent ? 'sent' : 'got'} ${name(frame)}`; } },
  measure: () => ({}),
  view: (m, p) => ({ off: !p.mem.on, last: p.mem.last || '', sent: p.mem.sent || 0, got: p.mem.got || 0, warn: weak(p, 2.9, 'The CAN module needs 3.3 V.') || (p.mem.volts > 3.9 ? 'More than 3.6 V can break a real SN65HVD230. Connect it with 3V3, not with 5 V.' : '') }),
  draw: () => `${pcb(220, 170, '#1f5f9e', false)}${text(112, 28, 'CAN', { class: 'part-text light strong' })}<rect x="66" y="48" width="86" height="34" rx="3" fill="#20272a"/>${text(109, 70, 'VP230', { class: 'part-text light small' })}
    ${text(112, 108, '', { id: 'last', class: 'part-text light' })}${text(112, 134, '', { id: 'sent', class: 'part-text light small' })}${text(112, 154, '', { id: 'got', class: 'part-text light small' })}${pads(mp)}`,
  update(root, p) { const v = p.view || {}; set(root, 'last', v.last || ''); set(root, 'sent', `${v.sent || 0} sent`); set(root, 'got', `${v.got || 0} received`); }
};

const cp = row({ canh: 'CANH', canl: 'CANL' }, 'left', 8, 40, 44);
export const canCable = {
  type: 'cancable', label: 'CAN cable to other boards', group: 'Modules', size: [230, 124], pins: cp, quiet: ['canh', 'canl'], props: {}, input: {}, can: { way: 'cable', pins: { h: 'canh', l: 'canl' } },
  measure: () => ({}), view: () => ({}),
  draw: () => `<rect x="3" y="10" width="96" height="104" rx="8" fill="#2a7a4b"/><path d="M99 44C130 44 130 80 160 80S196 44 227 44" fill="none" stroke="#e0b000" stroke-width="6"/><path d="M99 80C130 80 130 44 160 44S196 80 227 80" fill="none" stroke="#3b7a3f" stroke-width="6"/>${text(163, 26, 'to the boards in', { class: 'part-text' })}${text(163, 108, 'other windows', { class: 'part-text' })}${pads(cp)}`,
  update() {}
};

// A car with the socket for a tester (OBD-II). It answers questions as SAE J1979 describes them, in frames of ISO 15765-4 with an ID of 11 bits.
const ASK = 0x7DF, MOTOR = 0x7E0, ANSWER = 0x7E8, FILL = 0xAA, CODE = [0x03, 0x01];   // P0301
const byte = v => Math.max(0, Math.min(255, Math.round(v))), two = v => { const n = Math.max(0, Math.min(65535, Math.round(v))); return [n >> 8, n & 255]; };
const values = {
  0x05: p => [byte(p.input.coolant + 40)], 0x0C: p => two(p.input.rpm * 4), 0x0D: p => [byte(p.input.speed)], 0x2F: p => [byte(p.input.fuel * 2.55)], 0x42: p => two(p.input.rpm ? 14100 : 12400)
};
/** Which numbers exist: a bit for each of the 32 after the first one. The last bit says that there is another list. */
const list = first => { const known = Object.keys(values).map(Number); let bits = 0; for (const n of [...known, ...(known.some(k => k > first + 32) ? [first + 32] : [])]) if (n > first && n <= first + 32) bits += 2 ** (first + 32 - n); return [24, 16, 8, 0].map(at => Math.floor(bits / 2 ** at) % 256); };
/** What the car answers to a question, or null: it stays silent. */
export function answer(p, [length, mode, what]) {
  if (mode === 1 && length === 2) { const v = [0, 0x20, 0x40].includes(what) ? list(what) : values[what]?.(p); return v ? [0x41, what, ...v] : null; }
  if (mode === 3 && length === 1) return p.input.code ? [0x43, 1, ...CODE] : [0x43, 0];
  if (mode === 4 && length === 1) { p.input.code = false; return [0x44]; }
  return null;
}
const sp = row({ canh: 'CANH', canl: 'CANL' }, 'left', 8, 60, 44);
const dials = [['speed', 'km/h', 0, 220, 1, 'Speed of the car in kilometers per hour'], ['rpm', 'rpm', 0, 7000, 50, 'Engine speed in turns per minute'], ['coolant', '°C', -20, 130, 1, 'Temperature of the coolant in degrees Celsius'], ['fuel', '% fuel', 0, 100, 1, 'Fuel in the tank in percent']];
export const car = {
  type: 'car', label: 'Car with an OBD-II socket', group: 'Modules', size: [380, 290], pins: sp, quiet: ['canh', 'canl'],
  props: { rate: { label: 'Speed of the bus', options: ['500 kbit/s', '250 kbit/s'], value: '500 kbit/s' } }, input: { on: true, speed: 50, rpm: 2000, coolant: 88, fuel: 60, code: false },
  can: {
    way: 'device', pins: { h: 'canh', l: 'canl' }, on: p => !!p.input.on, rate: p => parseInt(p.props.rate) * 1000,
    hears(p, frame, api) {
      if (frame.rtr || frame.ext || ![ASK, MOTOR].includes(frame.id)) return;
      if (frame.dlc !== 8) return api.hint(`The car does not answer. A question for a car always has 8 bytes, but this frame has ${frame.dlc}. Set data_length_code = 8, and fill the rest with 0.`);
      const text = [...frame.data].slice(1, 1 + Math.min(7, frame.data[0])).map(b => b.toString(16).toUpperCase().padStart(2, '0')).join(' '), say = answer(p, frame.data);
      p.mem.asked = `Question ${text}${say ? '' : ': no answer'}`; api.show();
      if (say) setTimeout(() => { if (p.input.on) api.can({ id: ANSWER, data: [say.length, ...say, ...Array(7).fill(FILL)].slice(0, 8) }); }, 8);
    }
  },
  onInput(p, key, api) { if (key === 'on') p.mem.asked = ''; api.show(); },
  measure: () => ({}), view: (m, p) => ({ asked: p.mem.asked || '', code: !!p.input.code }),
  draw: () => `<rect x="3" y="3" width="374" height="284" rx="16" fill="#273036"/><rect x="3" y="30" width="86" height="104" rx="8" fill="#11171a"/>${text(142, 34, 'Car', { class: 'part-text light strong' })}${text(130, 60, '', { id: 'asked', class: 'part-text light', anchor: 'start' })}
    ${dials.map(([key, , min, max, step, label], i) => `${text(130, 96 + i * 38, '', { id: key, class: 'part-text light', anchor: 'start' })}${slider(key, { min, max, step, x: 236, y: 91 + i * 38, w: 124, label })}`).join('')}
    ${press({ toggle: 'on' }, 'Ignition: switch the car on or off', `<rect x="14" y="238" width="160" height="36" rx="8" fill="#39464d"/><circle cx="34" cy="256" r="7" class="lamp" data-id="lamp"/>${text(48, 261, '', { id: 'on', class: 'part-text light', anchor: 'start' })}`)}
    ${press({ toggle: 'code' }, 'Trouble code P0301: set it or take it away', `<rect x="190" y="238" width="174" height="36" rx="8" fill="#39464d"/><circle cx="210" cy="256" r="7" class="lamp" data-id="fault"/>${text(224, 261, '', { id: 'code', class: 'part-text light', anchor: 'start' })}`)}${pads(sp)}`,
  update(root, p) {
    for (const [key, unit] of dials) { moveSlider(root, key, p.input[key]); set(root, key, `${String(p.input[key]).replace('-', '−')} ${unit}`); }
    const { on } = p.input, code = p.view?.code ?? p.input.code;
    set(root, 'on', on ? 'Ignition on' : 'Ignition off'); set(root, 'code', code ? 'Code P0301' : 'No trouble code'); set(root, 'asked', on ? p.view?.asked || 'Waits for a question' : '');
    root.querySelector('[data-id=lamp]').classList.toggle('on', !!on); root.querySelector('[data-id=fault]').classList.toggle('on', !!code);
  }
};
