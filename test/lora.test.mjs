// The LoRa radio without a sketch: how long a message is in the air, how weak it may be, and two at the same moment.
import assert from 'node:assert/strict';
import test from 'node:test';
import { create } from '../parts/index.mjs';
import { airtime, lora } from '../parts/lora.mjs';

const radio = (way = 1) => {
  const p = create({ id: 'r', type: 'lora', input: { way } }), out = {}, sent = [], hints = [];
  p.mem = { on: true, volts: 3.3, out };
  const api = { time: 0, exact: false, out: (pin, level) => { out[pin] = level; }, changed() {}, show() {}, hint: t => hints.push(t), air: m => sent.push(m) };
  const spi = (...bytes) => { lora.spi.select(p, true, api); let next = 0; return bytes.map(b => { const now = next; next = lora.spi.byte(p, b, api); return now; }); };
  const write = (a, v) => spi(a | 0x80, v), read = a => spi(a, 0)[1];
  write(1, 0x80); write(1, 0x81);
  return { p, api, out, sent, hints, spi, write, read, hears: m => lora.hears(p, m, api) };
};
const settings = (sf, more = {}) => ({ sf, symbol: 2 ** sf / 125, coding: 1, plain: 0, crc: 1, slow: sf > 10 ? 1 : 0, before: 12.25, ...more });
const wait = ms => new Promise(r => setTimeout(r, ms));
const message = (r, text, dbm, more = {}) => {   // what a second radio with the same settings sends, 2 m away
  const s = { mhz: 434, kHz: 125, word: 0x12, turned: 0, way: 1, ...settings(7), ...more };
  return { kind: 'lora', ...s, data: [...Buffer.from(text)], ms: airtime(s, text.length), dbm };
};

test('a message is as long in the air as the formula of the data sheet says', () => {
  assert.equal(airtime(settings(7), 10).toFixed(1), '41.2');
  assert.equal(airtime(settings(12), 10).toFixed(1), '991.2');
  assert.equal(airtime(settings(9, { coding: 4 }), 20).toFixed(1), '246.8');   // (12.25 + 8 + 5 * 8) * 4.096 ms
});

test('the memory takes several bytes at once, and a message leaves it as it is', async () => {
  const r = radio();
  r.write(0x0E, 0); r.write(0x0D, 0); r.spi(0x80, 1, 2, 3); r.write(0x22, 3); r.write(0x40, 0x40);
  r.write(0x0D, 0); assert.deepEqual(r.spi(0, 0, 0, 0).slice(1), [1, 2, 3]); assert.equal(r.read(0x0D), 3);
  r.write(1, 0x83);
  assert.deepEqual(r.sent[0].data, [1, 2, 3]); assert.equal(r.read(1), 0x83); assert.equal(r.out.dio0, 0);
  await wait(r.sent[0].ms + 30); lora.tick(r.p, r.api);
  assert.equal(r.out.dio0, 1); assert.equal(r.read(1), 0x81); assert.equal(r.read(0x12), 8);
  r.write(0x12, 8); assert.equal(r.out.dio0, 0);
});

test('a strong message arrives, and a too weak one does not', async () => {
  const far = radio(4); far.write(1, 0x85); far.hears(message(far, 'far', 17)); await wait(60); assert.equal(far.read(0x12), 0);
  const word = radio(1); word.write(1, 0x85); word.hears(message(word, 'other word', 17, { word: 0x34 })); await wait(60); assert.equal(word.read(0x12), 0);
  const near = radio(1); near.write(1, 0x85); near.hears(message(near, 'near', 17)); await wait(60);
  assert.equal(near.read(0x12), 0x50); assert.equal(near.read(0x13), 4); near.write(0x0D, near.read(0x10)); assert.equal(String.fromCharCode(...near.spi(0, 0, 0, 0, 0).slice(1)), 'near');
});

test('two messages at the same moment: only one that is 6 dB stronger is understood', async () => {
  const same = radio(); same.write(1, 0x85); same.hears(message(same, 'first', 17)); same.hears(message(same, 'second', 17)); await wait(70);
  assert.equal(same.read(0x12) & 0x60, 0x60);
  const loud = radio(); loud.write(1, 0x85); loud.hears(message(loud, 'first', 17)); loud.hears(message(loud, 'second', 2)); await wait(70);
  assert.equal(loud.read(0x12) & 0x60, 0x40); assert.equal(loud.read(0x13), 5);
});

test('the wrong frequency and a missing antenna are explained', () => {
  const r = radio(); r.write(6, 0xD9); r.write(7, 0); r.p.input.antenna = false; r.write(1, 0x83);
  assert.ok(r.hints.some(h => /868 MHz/.test(h))); assert.ok(r.hints.some(h => /without an antenna/.test(h)));
});

test('a message ends for the others only when the sender has finished, also when its clock is late', async () => {
  const from = radio(), to = radio(); from.api.exact = to.api.exact = true;   // both clocks are the ones of emulated chips
  to.write(1, 0x85); from.write(0x22, 3); from.write(1, 0x83);
  const m = from.sent[0]; to.hears(m);
  to.api.time = (m.ms + 50) * 1000; assert.equal(to.read(0x12), 0);   // here the time is over, but the sender still sends
  from.api.time = (m.ms + 1) * 1000; assert.equal(from.read(0x12), 8); assert.equal(to.read(0x12), 0x50);
  // A sender that loses its power does not hold up the others.
  to.write(0x12, 0xFF); from.write(0x12, 0xFF); from.write(1, 0x83); to.hears(from.sent[1]); from.p.mem.on = false;
  to.api.time += (m.ms + 50) * 1000; assert.equal(to.read(0x12), 0x50);
});
