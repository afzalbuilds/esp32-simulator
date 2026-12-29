// The RS485 module and the soil probe, with exact times of the board: what a module does that switches between sending and listening too early or too late.
import assert from 'node:assert/strict';
import test from 'node:test';
import { crc16 } from '../parts/rs485.mjs';
import { Circuit } from '../server/circuit.mjs';
import { Logic } from '../server/logic.mjs';

const OUTPUT = 3, pause = ms => new Promise(r => setTimeout(r, ms)), w = (from, to) => ({ from, to });
/** An answer needs 30 ms, on a busy computer more. */
const until = async ready => { for (let i = 0; i < 200 && !ready(); i++) await pause(10); };
const usual = [w('board.RX2', 'm.tx'), w('board.TX2', 'm.rx'), w('board.D5', 'm.de'), w('board.D5', 'm.re'), w('board.3V3', 'm.vcc'), w('board.GND.1', 'm.gnd'), w('m.a', 'probe.a'), w('m.b', 'probe.b'), w('board.VIN', 'probe.vcc'), w('board.GND.1', 'probe.gnd')];
const message = (...bytes) => [...bytes, ...crc16(bytes)], question = message(1, 3, 0, 0, 0, 2), hex = bytes => Buffer.from(bytes).toString('hex');

/** A board with the module, without a sketch. at: a time in microseconds. */
function setup({ wires = usual, baud = 9600, props = {}, module = {}, more = [], input = { moisture: 18.21, celsius: 17.94 } } = {}) {
  const circuit = new Circuit({ parts: [{ id: 'm', type: 'rs485', props: module }, { id: 'probe', type: 'soilprobe', props, input }, ...more], wires }), hints = [], heard = [], port = { number: 2, rx: 16, tx: 17, baud };
  const board = { send: line => { const [kind, , data] = line.split(' '); if (kind === 'V') heard.push(data); }, level() {}, changed() {}, show() {}, hint: t => { if (!hints.includes(t)) hints.push(t); }, ports: () => [port] };
  const start = () => { circuit.setPin(5, { mode: OUTPUT, output: 0 }); circuit.solve(); const l = new Logic(circuit, board); l.pin(5, 0, 0); return l; };
  const b = {
    circuit, hints, heard, port, logic: start(),
    dir(level, at) { circuit.setLevel(5, level); b.logic.pin(5, level, at); },
    send: (bytes, at) => b.logic.toUart(port, Buffer.from(bytes), at),
    /** Asks as a good sketch does it. */
    async ask(bytes, at = 1e6, silent = false) { heard.length = 0; b.dir(1, at); b.send(bytes, at + 5); b.dir(0, at + 40 + bytes.length * 1e7 / port.baud); await (silent ? pause(60) : until(() => heard.length)); return heard.join(''); },
    powerOff() { circuit.reset(); b.logic = start(); }
  };
  return b;
}
const values = hex(message(1, 3, 4, 0x07, 0x02, 0x07, 0x1D));   // the example of the manual: 17.94 degrees, 18.21 percent

test('the checksum is the one of Modbus', () => assert.equal(hex(question), '010300000002c40b'));
test('a question gets its answer', async () => { const b = setup(); assert.equal(await b.ask(question), values); assert.deepEqual(b.hints, []); });
test('below zero', async () => { const b = setup({ input: { moisture: 0, celsius: -2.51 } }); assert.equal(await b.ask(question), hex(message(1, 3, 4, 0xFF, 0x05, 0, 0))); });
test('without flush() the question is cut, and nobody answers', async () => {
  const b = setup();
  b.dir(1, 1e6); b.send(question, 1e6 + 5); b.dir(0, 1e6 + 30); await pause(60);
  assert.deepEqual(b.heard, []); assert.match(b.hints.join(), /DE went LOW too early/);
});
test('the emulated chip tells short messages after DE went LOW: they count, and a missing flush() is still found', async () => {
  const good = setup({ baud: 115200, props: { baud: '115200' } });
  good.dir(1, 1e6); good.dir(0, 1e6 + 750); good.send(question.slice(0, 3), 1e6 + 1900); good.send(question.slice(3), 1e6 + 1900); await until(() => good.heard.length);
  assert.equal(good.heard.join(''), values); assert.deepEqual(good.hints, []);
  const bad = setup();
  bad.dir(1, 1e6); bad.dir(0, 1e6 + 30); bad.send(question, 1e6 + 1900); await pause(80);
  assert.deepEqual(bad.heard, []); assert.match(bad.hints.join(), /DE went LOW too early/);
});
test('DE stays HIGH too long: the answer is lost', async () => {
  const b = setup();
  b.dir(1, 1e6); b.send(question, 1e6 + 5); b.dir(0, 1e6 + 60000); await pause(60);
  assert.deepEqual(b.heard, []); assert.match(b.hints.join(), /did not listen/);
});
test('DE is always LOW: nothing goes out', async () => { const b = setup(); b.send(question, 1e6); await pause(60); assert.deepEqual(b.heard, []); assert.match(b.hints.join(), /DE is LOW/); });
test('a busy computer stops the board in the middle of a question: the answer is not lost', async () => {
  const b = setup();
  b.dir(1, 1e6); b.send(question, 1e6 + 5);
  for (let i = 0; i < 12; i++) { await pause(50); b.logic.tick(); }
  b.dir(0, 1e6 + 40 + 8 * 1e7 / 9600); await until(() => b.heard.length);
  assert.equal(b.heard.join(''), values); assert.deepEqual(b.hints, []);
});
test('DE is always HIGH: the question goes out before the next one, or after a long silence, and the answer is lost', async () => {
  const next = setup();
  next.dir(1, 1e6); next.send(question, 1e6 + 5); next.send(question, 3e6); await until(() => next.hints.length);
  assert.deepEqual(next.heard, []); assert.match(next.hints.join(), /did not listen/);
  const last = setup();
  last.dir(1, 1e6); last.send(question, 1e6 + 5); last.circuit.byId.get('m').mem.first -= 4000; last.logic.tick(); await until(() => last.hints.length);
  assert.deepEqual(last.heard, []); assert.match(last.hints.join(), /did not listen/);
});
test('RE on GND: the module hears itself', async () => { const b = setup({ wires: usual.map(x => x.to === 'm.re' ? w('board.GND.1', 'm.re') : x) }); await b.ask(question); await until(() => b.heard.length > 1); assert.equal(b.heard.join(''), hex(question) + values); });
test('A and B swapped: silence and a hint', async () => {
  const b = setup({ wires: usual.map(x => x.to === 'probe.a' ? w('m.a', 'probe.b') : x.to === 'probe.b' ? w('m.b', 'probe.a') : x) });
  assert.equal(await b.ask(question, 1e6, true), ''); assert.match(b.hints.join(), /A and B are swapped/);
});
test('a resistor between A and B changes nothing', async () => { const b = setup({ more: [{ id: 'r', type: 'resistor', props: { ohms: '100' } }], wires: [...usual, w('r.a', 'm.a'), w('r.b', 'm.b')] }); assert.equal(await b.ask(question), values); });
test('two probes on the same wires, each one with its address', async () => {
  const b = setup({ more: [{ id: 'two', type: 'soilprobe', props: { address: 2 }, input: { moisture: 50, celsius: 5 } }], wires: [...usual, w('m.a', 'two.a'), w('m.b', 'two.b'), w('board.VIN', 'two.vcc'), w('board.GND.1', 'two.gnd')] });
  assert.equal(await b.ask(question), values); assert.equal(await b.ask(message(2, 3, 0, 0, 0, 2), 2e6), hex(message(2, 3, 4, 0x01, 0xF4, 0x13, 0x88)));
});
test('wrong speed, wrong address, broken question: silence', async () => {
  const fast = setup({ baud: 4800 }); assert.equal(await fast.ask(question, 1e6, true), ''); assert.match(fast.hints.join(), /works with 9600 baud, but the sketch uses 4800/);
  const b = setup(); assert.equal(await b.ask(message(2, 3, 0, 0, 0, 2), 1e6, true), ''); assert.equal(await b.ask([...question.slice(0, 7), 0], 2e6, true), '');
});
test('a new address counts after the next start, and stays', async () => {
  const b = setup(), write = message(1, 6, 2, 0, 0, 5), five = message(5, 3, 0, 0, 0, 2);
  assert.equal(await b.ask(write), hex(write));
  assert.equal(await b.ask(question, 2e6), values, 'still the old one'); assert.equal(await b.ask(five, 3e6, true), '');
  b.powerOff();
  assert.equal(await b.ask(question, 1e6, true), ''); assert.equal(await b.ask(five, 2e6), hex(message(5, 3, 4, 0x07, 0x02, 0x07, 0x1D)));
  assert.equal(b.circuit.byId.get('probe').kept.saved[0x200], 5);
});
test('an address that cannot be becomes the nearest one', async () => {
  for (const [address, real] of [[0, 1], ['', 1], [300, 247]]) { const b = setup({ props: { address } }); assert.equal(await b.ask(message(real, 3, 0, 0, 0, 2)), hex(message(real, 3, 4, 0x07, 0x02, 0x07, 0x1D))); }
});
test('a new speed with function 16', async () => {
  const b = setup(), write = message(1, 16, 2, 1, 0, 1, 2, 0, 4);
  assert.equal(await b.ask(write), hex(message(1, 16, 2, 1, 0, 1)));
  b.powerOff(); b.port.baud = 19200;
  assert.equal(await b.ask(question), values);
});
test('what the probe cannot do, it refuses', async () => {
  const b = setup();
  assert.equal(await b.ask(message(1, 5, 0, 0, 0, 1)), hex(message(1, 0x85, 1)), 'unknown function');
  assert.equal(await b.ask(message(1, 3, 0x03, 0, 0, 1), 2e6), hex(message(1, 0x83, 2)), 'unknown register');
  assert.equal(await b.ask(message(1, 6, 0, 1, 0, 9), 3e6), hex(message(1, 0x86, 2)), 'the water cannot be written');
  assert.equal(await b.ask(message(1, 6, 2, 3, 0, 1), 4e6), hex(message(1, 0x86, 3)), 'parity is not simulated');
});
test('power: 3.3 V is not enough for the probe and for a MAX485, and a module with 5 V sends 5 V to the board', () => {
  const b = setup({ module: { chip: 'MAX485 (5 V)' }, wires: usual.map(x => x.to === 'probe.vcc' ? w('board.3V3', 'probe.vcc') : x) });
  b.circuit.solve(); b.circuit.paint?.();
  assert.match(b.circuit.byId.get('m').view.warn, /needs 5 V/); assert.match(b.circuit.byId.get('probe').view.warn, /3\.6 V or more/);
  const five = setup({ module: { chip: 'MAX485 (5 V)' }, wires: usual.map(x => x.to === 'm.vcc' ? w('board.VIN', 'm.vcc') : x) });
  five.circuit.setPin(16, { mode: 1 }); assert.match(JSON.stringify(five.circuit.solve()), /GPIO 16 gets 5\.0 V/);
});
