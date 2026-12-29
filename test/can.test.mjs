// The CAN bus without a sketch: how long a frame takes, who goes first, who counts an error, wrong wires, and the answers of the car.
import assert from 'node:assert/strict';
import test from 'node:test';
import { answer } from '../parts/can.mjs';
import { check, clear, lengthOf, line } from '../server/can.mjs';
import { Circuit } from '../server/circuit.mjs';
import { Logic } from '../server/logic.mjs';

const pause = ms => new Promise(r => setTimeout(r, ms)), w = (from, to) => ({ from, to });
const until = async ready => { for (let i = 0; i < 300 && !ready(); i++) await pause(10); };
const module = [w('board.3V3', 'm.vcc'), w('board.GND.1', 'm.gnd'), w('board.D5', 'm.ctx'), w('board.D4', 'm.crx')], cable = [w('m.canh', 'c.canh'), w('m.canl', 'c.canl')], toCar = [w('m.canh', 'k.canh'), w('m.canl', 'k.canl')];
let number = 100;
/** A board of its own, in the place of a session. say: a line of the sketch. */
function board(t, wires, more = [], props = {}) {
  const circuit = new Circuit({ parts: [{ id: 'm', type: 'canmodule' }, { id: 'c', type: 'cancable' }, { id: 'k', type: 'car', props }, ...more], wires }), s = { number: number++, circuit, heard: [], hints: [], toSketch(l) { s.heard.push(l.slice(2)); }, hint(x) { if (!s.hints.includes(x)) s.hints.push(x); }, show() {} };
  circuit.solve(); circuit.solve();
  s.logic = new Logic(circuit, { send() {}, level() {}, changed() {}, show() {}, hint: s.hint, ports: () => [], can: (p, frame) => s.fromCar?.(p, frame) });
  s.say = (...lines) => { for (const l of lines) line(s, l.split(' ')); };
  s.on = (rate = 500000, mode = 'n') => { s.say(`0 + 5 4 ${rate} ${mode} 0 0`); check(s); };
  s.why = async () => { await pause(450); check(s); return s.hints.join(' '); };
  s.count = kind => s.heard.filter(l => l[2] === kind).length;
  t.after(() => clear(s));
  return s;
}
const frame = (id, ...data) => ({ id, ext: false, rtr: false, dlc: data.length, data });

test('a frame is as long as the standard says', () => {
  assert.equal(lengthOf(frame(0x555, ...Array(8).fill(0x55))) - lengthOf(frame(0x555)) >= 64, true);
  assert.equal(lengthOf({ ...frame(0x2AA), rtr: true, dlc: 1 }) >= 47, true);
  for (let i = 0; i < 300; i++) {   // without stuff bits 47 + 8 for each byte, or 67 with a long ID. At most every fourth bit after the first one gets one more
    const n = i % 9, f = { id: i * 7 % 2048, ext: !!(i & 1), rtr: false, dlc: n, data: Array.from({ length: n }, (_, k) => i * (k + 3) & 255) }, least = (f.ext ? 67 : 47) + 8 * n, most = least + Math.floor((least - 13 - 1) / 4);
    assert.ok(lengthOf(f) >= least && lengthOf(f) <= most, `${lengthOf(f)} is not between ${least} and ${most}`);
  }
  assert.ok(lengthOf(frame(0, 0, 0, 0, 0)) > 47 + 32 + 7);   // many equal bits: many stuff bits
});

test('two boards: a frame arrives, and the sender hears that it was confirmed', async t => {
  const a = board(t, [...module, ...cable]), b = board(t, [...module, ...cable]);
  a.on(); b.on(); a.say('0 > 0 291 2 0a0b'); await until(() => b.heard.length && a.heard.length);
  assert.deepEqual(a.heard, ['0 D 0 0']); assert.deepEqual(b.heard, ['0 G 0 0 0 291 2 0a0b']); assert.equal(await a.why(), '');
});
test('three boards talk at once: the lowest ID goes first, and a short ID before a long one', async t => {
  const all = [0, 1, 2, 3].map(() => board(t, [...module, ...cable])), [a, b, c, d] = all;
  for (const s of all) s.on(5000);   // slow, so that all of them wait for the first frame
  d.say('0 > 0 1 0'); a.say(`0 > 1 ${0x100 << 18} 0`); b.say('0 > 0 257 0'); c.say('0 > 0 256 0');
  await until(() => d.count('G') === 3);
  assert.deepEqual(d.heard.filter(l => l[2] === 'G').map(l => l.split(' ').slice(4).join(' ')), ['0 256 0', `1 ${0x100 << 18} 0`, '0 257 0'].map(x => x.slice(0)));
  assert.ok(b.heard.some(l => /F 0 0 lost 1/.test(l)));
});
test('nobody confirms: the counter stops at 128, and the chip goes on trying', async t => {
  const a = board(t, [...module, ...cable]); a.on(); a.say('0 > 0 1 0'); await pause(100);
  assert.match(a.heard.at(-1), /^0 F 128 0 ack \d+$/); assert.equal(a.count('O'), 0); assert.match(await a.why(), /Nobody else is on the CAN bus/);
  const b = board(t, [...module, ...cable]); b.on(); await until(() => b.heard.length); assert.equal(b.count('G'), 1); assert.equal(a.count('D'), 1);
});
test('different speeds: the frame is destroyed. With 256 errors the sender leaves the bus, and it comes back when the sketch wants it', async t => {
  const a = board(t, [...module, ...cable]), b = board(t, [...module, ...cable]); a.say('0 + 5 4 500000 n 130 0'); b.on(250000); a.say('0 > 0 1 0'); await until(() => a.count('O'));
  assert.equal(a.count('O'), 1); assert.equal(a.count('F'), 15); assert.ok(b.count('N') > 14); assert.match(await a.why(), /500 kbit\/s here, and 250 kbit\/s at another board/);
  a.say('0 r'); await until(() => a.count('R')); assert.equal(a.count('R'), 1);
});
for (const [name, wires, hint] of [
  ['CTX and CRX are swapped', [...module.slice(0, 2), w('board.D5', 'm.crx'), w('board.D4', 'm.ctx'), ...cable], /CTX and CRX of the CAN module are swapped.*CTX with GPIO 5/],
  ['the module is at other pins', [...module.slice(0, 2), w('board.D18', 'm.ctx'), w('board.D4', 'm.crx'), ...cable], /does not reach the sketch/],
  ['no power', [...module.slice(1), ...cable], /has no power/], ['one wire is missing', [...module, cable[0]], /needs both wires/],
  ['H and L are swapped', [...module, w('m.canh', 'c.canl'), w('m.canl', 'c.canh')], /CANH and CANL are swapped/], ['H and L touch each other', [...module, ...cable, w('m.canh', 'm.canl')], /touch each other/]
]) test(`wrong wires: ${name}`, async t => {
  const a = board(t, wires), b = board(t, [...module, ...cable]); a.on(); b.on(); a.say('0 > 0 1 0'); await pause(60);
  assert.equal(b.count('G'), 0); assert.match(await a.why(), hint);
});
test('without a module, but with TX at RX: a test of one board', async t => {
  const a = board(t, [w('board.D5', 'board.D4')]); a.on(500000, 'a'); a.say('0 > 8 7 1 05'); await until(() => a.heard.length > 1);
  assert.deepEqual(a.heard, ['0 D 0 0', '0 G 0 0 0 7 1 05']); assert.equal(await a.why(), '');
});
test('a car with another speed', async t => { const a = board(t, [...module, ...toCar], [], { rate: '250 kbit/s' }); a.on(); a.say('0 > 0 2015 8 02010d0000000000'); assert.match(await a.why(), /Car.*talks with 250 kbit\/s, but the sketch uses 500 kbit\/s/); });

test('the car answers as the standard says', () => {
  const p = { input: { speed: 50, rpm: 2000, coolant: 88, fuel: 60, code: true } };
  assert.deepEqual(answer(p, [2, 1, 0x0D]), [0x41, 0x0D, 50]); assert.deepEqual(answer(p, [2, 1, 0x0C]), [0x41, 0x0C, 0x1F, 0x40]); assert.deepEqual(answer(p, [2, 1, 0x05]), [0x41, 0x05, 128]);
  assert.deepEqual(answer(p, [2, 1, 0]), [0x41, 0, 0x08, 0x18, 0, 1]); assert.deepEqual(answer(p, [2, 1, 0x20]), [0x41, 0x20, 0, 2, 0, 1]); assert.deepEqual(answer(p, [2, 1, 0x40]), [0x41, 0x40, 0x40, 0, 0, 0]);
  assert.deepEqual(answer(p, [1, 3]), [0x43, 1, 3, 1]); assert.deepEqual(answer(p, [1, 4]), [0x44]); assert.deepEqual(answer(p, [1, 3]), [0x43, 0]); assert.equal(answer(p, [2, 1, 0x10]), null);
});
