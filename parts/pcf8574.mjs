import { pads, pcb, power, row, text, weak } from './shared.mjs';
import { bus, chip } from './i2c-sensors.mjs';
// Eight more pins over I2C. The chip has no setting for input or output. A 0 connects the pin with GND. A 1 lets it go: then only a weak current of
// 0.1 mA pulls it up, so a button to GND can pull it down again. That is why an LED belongs between VCC and the pin, and is on with a 0.
const eight = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'], SINK = 40, PULL = 33000;
const pins = { ...row({ vcc: 'VCC', gnd: 'GND', sda: 'SDA', scl: 'SCL', int: 'INT' }, 'left', 8, 38, 36), ...row(Object.fromEntries(eight.map((k, i) => [k, `P${i}`])), 'right', 262, 24, 24) };
const levels = api => eight.reduce((s, k, i) => s | (api.level(k) === 0 ? 0 : 1 << i), 0);
/** INT is LOW from the moment when an input changes until the sketch reads or writes, or until the input is as before. */
const tell = (p, api) => api.out('int', p.mem.seen !== undefined && (levels(api) ^ p.mem.seen) & (p.mem.latch ?? 255) ? 0 : null);
const looked = (p, api) => { p.mem.seen = levels(api); tell(p, api); return p.mem.seen; };

export const pcf8574 = {
  type: 'pcf8574', label: 'PCF8574 (8 more pins, I2C)', group: 'Chips', size: [270, 220], pins, input: {},
  props: { address: { label: 'Address', options: Array.from({ length: 16 }, (_, i) => `0x${(i < 8 ? 0x20 + i : 0x30 + i).toString(16).toUpperCase()}`), value: '0x20' } },
  listens: eight, loud: eight, outputs: [...eight, 'int'], quiet: ['int'],
  solve(c, p) {
    bus(c, 50000);
    for (const k of eight) if (p.mem.out?.[k] === 0) c.source(k, 'gnd', 0, SINK); else c.resistor('vcc', k, PULL);
    if (p.mem.out?.int === 0) c.source('int', 'gnd', 0, SINK);
  },
  after: (c, p) => power(c, p, 2.5),
  measure: c => Object.fromEntries(eight.map(k => [k, c.volts(k, 'gnd')])),
  view(m, p) {
    const { latch = 255, volts = 0, on } = p.mem, name = k => k?.toUpperCase();
    const much = name(eight.find((k, i) => !(latch >> i & 1) && m[k] / SINK > 0.025)), dim = name(eight.find((k, i) => latch >> i & 1 && m[k] > 1 && m[k] < volts * 0.93));
    return { off: !on, warn: weak(p, 2.5, 'The PCF8574 needs 3.3 V.') || (!on ? '' : much ? `More than 25 mA flows into ${much}. That is too much for the PCF8574.`
      : dim ? `${dim} is HIGH, but then it gives only 0.1 mA. So an LED between ${dim} and GND stays dark. Connect it between VCC and ${dim}: LOW turns it on.` : '') };
  },
  i2c: {
    address: p => Number(p.props.address),
    write(p, bytes, api) { for (const b of bytes) { p.mem.latch = b; eight.forEach((k, i) => api.out(k, b >> i & 1 ? null : 0)); api.solve(); looked(p, api); } },
    read(p, count, api) { api.solve(); return Array(count).fill(looked(p, api)); }
  },
  edge(p, pin, level, api) { if (p.mem.on) tell(p, api); },
  tick(p, api) { if (p.mem.on && p.mem.seen === undefined) looked(p, api); },
  draw: p => `${pcb(270, 220, '#1d4f91')}${chip(96, 92, p.props.address[2] === '3' ? 'PCF8574A' : 'PCF8574')}${text(136, 150, p.props.address, { class: 'part-text light small' })}${pads(pins)}`
};
