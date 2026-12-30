// Checks the circuit solver with numbers that can be calculated by hand.
import assert from 'node:assert/strict';
import test from 'node:test';
import { create, parts } from '../parts/index.mjs';
import { Circuit } from '../server/circuit.mjs';

const near = (a, b, d, what) => assert.ok(Math.abs(a - b) <= d, `${what}: ${a} is not about ${b}`);
const w = (from, to) => ({ from, to });
const OUTPUT = 3, PULLUP = 5, INPUT = 1;

test('LED with resistor: current follows Ohm\'s law, brightness follows PWM', () => {
  const c = new Circuit({ parts: [{ id: 'l', type: 'led' }, { id: 'r', type: 'resistor' }], wires: [w('board.D4', 'r.a'), w('r.b', 'l.anode'), w('l.cathode', 'board.GND.1')] });
  const led = c.byId.get('l');
  c.setPin(4, { mode: OUTPUT, output: 1 }); c.solve();
  const full = led.view.light;
  near(full, Math.sqrt((3.3 - 1.8) / (25 + 220 + 15) * 1000 / 6), 0.01, 'light');
  c.setPin(4, { duty: 0.25, frequency: 1000 }); c.solve();
  near(led.view.light, full / 2, 0.01, 'light at 25 % duty (square root)');
  c.setPin(4, { duty: undefined, output: 0 }); c.solve();
  assert.equal(led.view.light, 0);
});
test('a pin that switches faster than the page draws: average in the picture, real level for the sketch', () => {
  const c = new Circuit({ parts: [{ id: 'l', type: 'led' }, { id: 'r', type: 'resistor' }], wires: [w('board.D4', 'r.a'), w('r.b', 'l.anode'), w('l.cathode', 'board.GND.1'), w('board.D4', 'board.D18')] });
  const led = c.byId.get('l');
  c.setPin(18, { mode: INPUT }); c.setPin(4, { mode: OUTPUT, output: 1 }); c.solve();
  const full = led.view.light;
  c.setPin(4, { share: 0.25, hertz: 5000 });
  assert.equal(c.solve().pins[18].level, 1);
  c.picture(); near(led.view.light, full / 2, 0.01, 'light'); assert.equal(c.board.levels.D4, 'pwm');
  c.setPin(4, { output: 0 }); assert.equal(c.solve().pins[18].level, 0, 'the picture changed nothing for the sketch');
  c.setPin(4, { share: undefined }); c.solve(); c.picture(); assert.equal(led.view.light, 0); assert.equal(c.board.levels.D4, 'low');
});
test('LED mistakes: no resistor, reversed, no ground', () => {
  const at = wires => { const c = new Circuit({ parts: [{ id: 'l', type: 'led' }], wires }); c.setPin(4, { mode: OUTPUT, output: 1 }); c.solve(); return c.byId.get('l').view; };
  assert.match(at([w('board.D4', 'l.anode'), w('l.cathode', 'board.GND.1')]).warn, /resistor/);
  const back = at([w('board.D4', 'l.cathode'), w('l.anode', 'board.GND.1')]);
  assert.match(back.warn, /wrong way/); assert.equal(back.light, 0);
  assert.equal(at([w('board.D4', 'l.anode')]).light, 0);
});
test('Button with pull-up, and floating without', () => {
  const c = new Circuit({ parts: [{ id: 'b', type: 'button' }], wires: [w('board.D18', 'b.1a'), w('b.2a', 'board.GND.1')] });
  c.setPin(18, { mode: PULLUP }); assert.equal(c.solve().pins[18].level, 1);
  c.byId.get('b').input.pressed = true; assert.equal(c.solve().pins[18].level, 0);
  c.byId.get('b').input.pressed = false; c.setPin(18, { mode: INPUT }); assert.equal(c.solve().pins[18].level, 2);
});
test('Slider and soil sensor give the right millivolts', () => {
  const c = new Circuit({ parts: [{ id: 'p', type: 'potentiometer', input: { value: 25 } }, { id: 's', type: 'soil', input: { moisture: 50 } }],
    wires: [w('p.vcc', 'board.3V3'), w('p.gnd', 'board.GND.1'), w('p.sig', 'board.D34'), w('s.vcc', 'board.3V3'), w('s.gnd', 'board.GND.2'), w('s.out', 'board.D35')] });
  const { pins } = c.solve();
  near(pins[34].mv, 825, 3, 'slider'); near(pins[35].mv, 1850, 5, 'soil');
});
test('Relay switches a fan that has its own supply', () => {
  const c = new Circuit({ parts: [{ id: 'r', type: 'relay' }, { id: 'f', type: 'fan' }, { id: 's', type: 'supply' }],
    wires: [w('r.vcc', 'board.VIN'), w('r.gnd', 'board.GND.1'), w('r.in', 'board.D23'), w('s.plus', 'r.com'), w('r.no', 'f.plus'), w('f.minus', 's.minus')] });
  c.setPin(23, { mode: OUTPUT, output: 0 }); c.solve(); assert.equal(c.byId.get('f').view.on, false);
  c.setPin(23, { output: 1 }); c.solve(); assert.equal(c.byId.get('r').view.on, true); assert.equal(c.byId.get('f').view.on, true);
});
test('RGB LED: three PWM pins at the same time', () => {
  const c = new Circuit({ parts: [{ id: 'l', type: 'rgb-led' }, ...['r', 'g', 'b'].map(k => ({ id: `r${k}`, type: 'resistor' }))],
    wires: [w('l.gnd', 'board.GND.1'), w('board.D25', 'rr.a'), w('rr.b', 'l.r'), w('board.D26', 'rg.a'), w('rg.b', 'l.g'), w('board.D27', 'rb.a'), w('rb.b', 'l.b')] });
  c.setPin(25, { mode: OUTPUT, duty: 1, frequency: 1000 }); c.setPin(26, { mode: OUTPUT, duty: 0.3, frequency: 1000 }); c.setPin(27, { mode: OUTPUT, duty: 0, frequency: 1000 }); c.solve();
  const [r, g, b] = c.byId.get('l').view.rgb;
  assert.ok(r > 245 && g > 120 && g < 175 && b === 0, `rgb ${[r, g, b]}`);
});
test('Dangerous wires are reported', () => {
  const c = new Circuit({ wires: [w('board.D4', 'board.VIN')] });
  c.setPin(4, { mode: INPUT }); assert.match(c.solve().faults.join(), /5\.0 V/);
  const s = new Circuit({ wires: [w('board.3V3', 'board.GND.1')] }); assert.match(s.solve().faults.join(), /Short circuit/);
  const high = (parts, ...wires) => { const c = new Circuit({ parts, wires }); c.setPin(4, { mode: OUTPUT, output: 1 }); c.setPin(5, { mode: OUTPUT, output: 0 }); for (const p of c.parts) if (p.type === 'button') p.input.pressed = true; return c.solve().faults.join(); };
  assert.match(high([], w('board.D4', 'board.GND.1')), /^GPIO 4 has a short circuit/);
  assert.match(high([], w('board.D4', 'board.D5')), /GPIO 4 has a short circuit.*GPIO 5 has a short circuit|GPIO 5 has a short circuit.*GPIO 4 has a short circuit/);
  assert.match(high([{ id: 'b', type: 'button' }], w('board.D4', 'b.1a'), w('b.2a', 'board.GND.1')), /^GPIO 4 has a short circuit/);
  for (const [type, plus, minus] of [['fan', 'plus', 'minus'], ['pump', 'plus', 'minus'], ['dc-motor', 'a', 'b']]) assert.match(high([{ id: 'm', type }], w('board.D4', `m.${plus}`), w(`m.${minus}`, 'board.GND.1')), /^GPIO 4 has to carry too much current[^,]*, and/, type);
  assert.equal(high([{ id: 'l', type: 'led' }, { id: 'r', type: 'resistor' }], w('board.D4', 'r.a'), w('r.b', 'l.anode'), w('l.cathode', 'board.GND.1')), '');
});

test('BME280 and MPU-6050: every reading has fresh values, also when it begins in the middle', () => {
  const read = (p, from, count) => { parts[p.type].i2c.write(p, [from], {}); return parts[p.type].i2c.read(p, count); }, number = b => b.reduce((sum, v) => sum << 8 | v, 0), short = b => number(b) << 16 >> 16;
  const b = create({ id: 'b', type: 'bme280' }), wet = () => number(read(b, 0xFD, 2)), warm = () => number(read(b, 0xFA, 3));
  assert.equal(wet(), 0x8000, 'nothing is measured before the sketch says so');
  parts.bme280.i2c.write(b, [0xF4, 0x27], {});                       // the mode "normal": it measures all the time
  const dry = wet(), cold = warm(); b.input.humidity = 80; b.input.celsius = 30;
  assert.ok(wet() > dry * 1.5 && warm() > cold, 'only the humidity, or only the temperature'); assert.equal(number(read(b, 0xF3, 12).slice(10)), wet(), 'a long reading that begins earlier');
  parts.bme280.i2c.write(b, [0xF4, 0x25], {}); const once = wet();   // the mode "forced": it measures one time
  b.input.humidity = 20; assert.equal(wet(), once, 'forced: the old value stays'); parts.bme280.i2c.write(b, [0xF4, 0x25], {}); assert.ok(wet() < once / 3, 'forced: measured again');
  const m = create({ id: 'm', type: 'mpu6050' }); assert.deepEqual(read(m, 0x43, 6), [0, 0, 0, 0, 0, 0], 'it sleeps at first');
  parts.mpu6050.i2c.write(m, [0x6B, 0], {}); assert.ok(Math.abs(short(read(m, 0x43, 2))) < 20, 'it lies still');
  m.mem.turn = [0, 90]; assert.ok(Math.abs(short(read(m, 0x43, 2)) - 90 * 131) < 20, 'only the gyroscope');
  const long = read(m, 0x3A, 15); assert.equal(long.length, 15); assert.ok(Math.abs(short(long.slice(5, 7)) - 16384) < 40, 'a long reading that begins earlier: 1 g to the ground');
});

test('BMP180: the formula of the data sheet gives back the values of the sliders', () => {
  const p = create({ id: 'p', type: 'bmp180' }), { write, read } = parts.bmp180.i2c, get = (from, count) => { write(p, [from], {}); return read(p, count); };
  const short = n => { const [a, b] = get(n, 2); return (a << 8 | b) << 16 >> 16; }, [ac1, ac2, ac3, ac4, ac5, ac6, b1, b2, , mc, md] = [0xAA, 0xAC, 0xAE, 0xB0, 0xB2, 0xB4, 0xB6, 0xB8, 0xBA, 0xBC, 0xBE].map(n => n >= 0xB0 && n <= 0xB4 ? short(n) & 0xFFFF : short(n));
  for (const fine of [0, 3]) for (let c = -40; c <= 85; c += 12.5) for (let h = 300; h <= 1100; h += 100) {
    p.input.celsius = c; p.input.pressure = h;
    write(p, [0xF4, 0x2E], {}); const [t1, t2] = get(0xF6, 2), y1 = (t1 * 256 + t2 - ac6) * ac5 >> 15, b5 = y1 + Math.trunc((mc << 11) / (y1 + md));
    assert.equal((b5 + 8 >> 4) / 10, c, 'temperature');
    write(p, [0xF4, 0x34 + (fine << 6)], {}); const [u1, u2, u3] = get(0xF6, 3), up = (u1 << 16 | u2 << 8 | u3) >> 8 - fine, b6 = b5 - 4000, sq = b6 * b6 >> 12;
    const b3 = Math.trunc(((ac1 * 4 + (b2 * sq >> 11) + (ac2 * b6 >> 11) << fine) + 2) / 4), b4 = Math.floor(ac4 * (((ac3 * b6 >> 13) + (b1 * sq >> 16) + 2 >> 2) + 32768) / 32768), b7 = (up - b3) * (50000 >> fine);
    let q = b7 < 0x80000000 ? Math.floor(b7 * 2 / b4) : Math.floor(b7 / b4) * 2; q += ((q >> 8) ** 2 * 3038 >> 16) + (-7357 * q >> 16) + 3791 >> 4;
    assert.ok(Math.abs(q / 100 - h) < 0.1, `${c} degrees, ${h} hPa: ${q / 100}`);
  }
});

test('MAX6675: a reading that comes too early gives the old value', () => {
  const p = create({ id: 'p', type: 'max6675' }), { select, byte } = parts.max6675.spi, hints = [], api = { time: 0, hint: t => hints.push(t) }; p.mem.on = true;
  const get = wait => { api.time += wait * 1000; const v = select(p, true, api) << 8 | byte(p); select(p, false, api); return v & 4 ? null : (v >> 3) / 4; };
  assert.equal(get(50), 0, 'nothing is measured yet'); assert.equal(get(250), 25); p.input.celsius = 400;
  assert.equal(get(0), 25, 'Celsius and then Fahrenheit: the same measurement'); assert.equal(get(100), 25); assert.deepEqual(hints, []); assert.equal(get(230), 400);
  p.input.loose = true; assert.equal(get(230), null); p.input.loose = false; for (let i = 0; i < 12; i++) assert.equal(get(100), null); assert.ok(hints.length);
});

test('the scale HX711: a pulse that a busy computer made longer is no sleep', () => {
  const p = create({ id: 's', type: 'hx711' }), { edge, tick } = parts.hx711, api = { time: 0, exact: false, out(pin, level) { p.mem.out.dt = level; } };
  p.mem.on = true; p.mem.out = { dt: 1 }; p.input.grams = 500;
  const pulse = (long = 5) => { api.time += 5; edge(p, 'sck', 1, api); const bit = p.mem.out.dt; api.time += long; edge(p, 'sck', 0, api); return bit; };
  const measured = () => { p.mem.next = 0; tick(p, api); assert.equal(p.mem.out.dt, 0, 'the next value is ready'); };
  const grams = (...slow) => { let v = 0; for (let i = 0; i < 25; i++) { const bit = pulse(slow.includes(i) ? 90000 : 5); if (i < 24) v = v << 1 | bit; } return Math.round((v - 8000) / 420); };
  for (const slow of [[], [0], [0, 1, 2], [12], [23], [24], [0, 12, 24]]) { measured(); assert.equal(grams(...slow), 500, `long pulses: ${slow}`); }
  measured(); pulse(100000); assert.equal(p.mem.out.dt, 1, 'power_down() and power_up(): it measures again'); measured(); assert.equal(grams(), 500);
  api.exact = true; measured(); pulse(70); assert.equal(p.mem.out.dt, 1, 'the time of a chip is exact: 60 microseconds are enough'); measured(); assert.equal(grams(), 500);
});

/** One sensor with power, its outputs at the pins 34 (volts) and 27 (level). */
const sensor = (type, input = {}, { props, plus = 'board.3V3', mode = INPUT, swapped = false } = {}) => {
  const pins = parts[type].pins, [vcc, gnd] = swapped ? ['gnd', 'vcc'] : ['vcc', 'gnd'], out = ['do', 'out', 's'].find(k => pins[k]), ao = ['ao', 's'].find(k => pins[k]);
  const wires = pins.vcc ? [w(`s.${vcc}`, plus), w(`s.${gnd}`, 'board.GND.1'), w(`s.${out}`, 'board.D27'), ...(ao ? [w(`s.${ao}`, 'board.D34')] : [])] : [w('s.a', 'board.D27'), w('s.b', 'board.GND.1')];
  const c = new Circuit({ parts: [{ id: 's', type, input, props }], wires });
  c.setPin(27, { mode }); c.setPin(34, { mode: INPUT }); if (plus === 'board.D25') c.setPin(25, { mode: OUTPUT, output: 1 });
  const { pins: at, faults } = c.solve();
  return { level: at[27].level, mv: at[34].mv, faults: faults.join(), ...c.byId.get('s').view };
};
test('the contacts of the kits: door sensor and tilt switch', () => {
  assert.equal(sensor('reed', {}, { mode: PULLUP }).level, 0, 'the door is closed, the magnet is near'); assert.equal(sensor('reed', { open: true }, { mode: PULLUP }).level, 1);
  assert.equal(sensor('reed', { open: true }).level, 2, 'without INPUT_PULLUP nothing holds the pin');
  assert.deepEqual([0, 45, 50, 90, 180].map(angle => sensor('tilt', { angle }, { mode: PULLUP }).level), [0, 0, 1, 1, 1]);
});
test('the boards with the chip LM393: LOW means yes, and the limit is a setting', () => {
  assert.deepEqual([0, 50, 51, 100].map(value => sensor('flame', { value }).level), [1, 1, 0, 0]); assert.equal(sensor('flame', { value: 30 }, { props: { limit: 20 } }).level, 0);
  near(sensor('flame').mv, 3300, 5, 'no fire'); near(sensor('flame', { value: 50 }).mv, 3300 * 0.52, 10, 'half'); near(sensor('flame', { value: 100 }).mv, 132, 5, 'fire');
  assert.deepEqual([0, 50, 51].map(value => sensor('rain', { value }).level), [1, 1, 0]); near(sensor('rain').mv, 3300, 5, 'dry'); near(sensor('rain', { value: 50 }).mv, 1650, 10, 'wet'); near(sensor('rain', { value: 100 }).mv, 1100, 10, 'very wet');
  assert.deepEqual([50, 16, 15, 2].map(distance => sensor('obstacle', { distance }).level), [1, 1, 0, 0]); assert.equal(sensor('obstacle', { distance: 40 }, { props: { reach: 100 } }).level, 1, 'the real one reaches 30 cm');
  assert.deepEqual([false, true].map(black => sensor('line', { black }).level), [0, 1]); assert.equal(sensor('vibration').level, 0, 'at rest');
});
test('the boards of the kits with 5 V, without enough volts, swapped, and with the power from a pin', () => {
  for (const type of ['flame', 'rain', 'vibration', 'obstacle', 'line']) {
    assert.equal(sensor(type, {}, { plus: 'board.VIN' }).faults, '', `${type}: 10 kΩ to 5 V do not hurt the pin`);
    assert.match(sensor(type, {}, { swapped: true }).warn, /swapped/, type); assert.equal(sensor(type, {}, { swapped: true }).off, true);
  }
  assert.equal(sensor('rain', { value: 100 }, { plus: 'board.D25' }).level, 0, 'a pin can feed the rain sensor'); assert.match(sensor('obstacle', {}, { plus: 'board.D25' }).warn, /too little voltage/, 'but not the light of the obstacle sensor');
});
test('49E and water level sensor: the volts at S', () => {
  const magnet = (field, plus) => sensor('hall', { field }, { plus }).mv;
  near(magnet(0), 1650, 3, 'no magnet'); near(magnet(500), 1650 + 500 * 1.6 * 0.66, 3, 'south pole'); near(magnet(-500), 1650 - 500 * 1.6 * 0.66, 3, 'north pole');
  near(magnet(1000), 2500, 3, 'it ends 0.8 V before VCC'); near(magnet(-1000), 800, 3, 'and before GND'); near(magnet(500, 'board.VIN'), 3300, 60, 'with 5 V');
  assert.match(sensor('hall', { field: 1000 }, { plus: 'board.VIN' }).faults, /4\.\d V/, 'with 5 V, a strong magnet gives too much for the pin');
  const water = (level, plus) => sensor('water-level', { level }, { plus }).mv;
  assert.equal(water(0), 0); near(water(50), 2600 * 20100 / 48200, 10, 'half'); near(water(100), 2600 * 20100 / 34200, 10, 'full'); assert.ok(water(100, 'board.D25') < water(100) - 150, 'a pin as supply loses some volts under this load');
});

test('a part that answers with 5 V: a warning on a board with 3.3 V, and none on a board with 5 V', () => {
  const warn = (model, five, type, from, to) => { const c = new Circuit({ parts: [{ id: 'board', type: 'board', x: 0, y: 0, props: { model } }, { id: 's', type, x: 400, y: 0 }], wires: [{ from: 's.vcc', to: `board.${five}` }, { from: 's.gnd', to: 'board.GND.1' }, { from: `s.${from}`, to: `board.${to}` }] }); c.solve(); c.solve(); const { view } = c.byId.get('s'); assert.equal(view.off, false, model); return view.warn; };
  for (const [type, pin] of [['hcsr04', 'echo'], ['max6675', 'so']]) {
    assert.match(warn('ESP32 DevKit V1', 'VIN', type, pin, 'D18'), /5 V/); assert.match(warn('Raspberry Pi Pico', 'VBUS', type, pin, 'GP5'), /5 V/);
    for (const [model, to] of [['Arduino Uno R3', '5'], ['Arduino Nano', 'D5'], ['Arduino Uno R4 Minima', '5'], ['Arduino Nano R4', 'D5']]) assert.equal(warn(model, '5V', type, pin, to), '', model);
  }
});
