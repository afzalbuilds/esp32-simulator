// Real Arduino programs on the emulated Pico (RP2040) and Pico 2 (RP2350). First: build.mjs of the chip, and build.mjs in this folder.
//   PICO_CHIP=<folder with chip-pico.wasm> PICO_SKETCHES=<folder with the built sketches> node --test server/real/pico/test/worker.test.mjs
// Without them, or when they are not there, all tests are skipped.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { Board } from './bench.mjs';

const chip = resolve(process.env.PICO_CHIP || '.cache/pico'), sketches = resolve(process.env.PICO_SKETCHES || '.cache/pico/sketches');
/** Runs a test on both chips, side by side. */
const on = (sketch, name, options, f) => { for (const kind of ['rp2040', 'rp2350']) {
  const firmware = join(sketches, `${sketch}-${kind}`, `${sketch}.ino`), why = !existsSync(join(chip, 'chip-pico.wasm')) ? 'the emulated chip is not built' : !existsSync(`${firmware}.bin`) ? 'the sketch is not built' : false;
  test(`${kind}: ${name}`, { skip: why, concurrency: true }, async t => {
    const folder = mkdtempSync(join(tmpdir(), 'pico-test-')), boards = [];
    const board = async (start = {}) => { const b = new Board({ kind, chip: join(chip, 'chip-pico.wasm'), rom: join(chip, 'rom-rp2350.bin'), firmware, folder, addr2line: process.env.PICO_ADDR2LINE || '', ...options }); boards.push(b); await b.start(start); return b; };
    try { await f(board, kind, t); } finally { for (const b of boards) await b.stop(); rmSync(folder, { recursive: true, force: true }); }
  });
} };
const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} and not ${wanted}`);

on('pins', 'pins, interrupts, PWM, a servo, analog values and the second core', {}, async board => {
  const b = await board({ before: ['D 3 1', 'D 5 1', 'A 26 1650', 'A 27 3300', 'A 28 0'] });
  await b.until(/ready/);
  await b.ask('h', /high/); await b.until(() => b.levels[2] === 1);
  await b.ask('l', /low/); await b.until(() => b.levels[2] === 0);
  assert.equal((await b.ask('d', /pins (.*)/))[1].trim(), '1 0 1');
  assert.equal(b.modes[3], 1 | 4); assert.equal(b.modes[4], 1 | 8); assert.equal(b.modes[5], 1); assert.equal(b.modes[2] & 3, 3);
  b.send('D 5 0', 'D 4 1');
  assert.equal((await b.ask('d', /pins (.*)/))[1].trim(), '1 1 0');
  for (let i = 0; i < 3; i++) { b.send('D 3 0'); await new Promise(r => setTimeout(r, 30)); b.send('D 3 1'); await new Promise(r => setTimeout(r, 30)); }
  assert.equal((await b.ask('e', /edges (\d+)/))[1], '3');
  const [, half, full, none] = await b.ask('a', /analog (\d+) (\d+) (\d+)/);
  near(+half, 2048, 12, 'half of the voltage'); near(+full, 4095, 4, '3.3 V'); near(+none, 0, 4, '0 V');
  near(+(await b.ask('t', /degrees ([\d.]+)/))[1], 27, 1, 'the temperature');
  assert.equal((await b.ask('c', /core (\d)/))[1], '1');
  await b.until(() => b.pwm[6] && b.pwm[7]);
  near(b.pwm[6].hz, 1000, 2, 'the frequency of analogWrite()'); near(b.pwm[6].share, 0.25, 0.01, 'the share of analogWrite()');
  near(b.pwm[7].hz, 50, 1, 'the servo'); near(b.pwm[7].share * 20000, 1500, 40, 'the servo at 90 degrees');
  await b.ask('s', /servo/); await b.until(() => b.pwm[7] && b.pwm[7].share * 20000 > 1900);
  await b.ask('n', /tone/); await b.until(() => b.pwm[8]); near(b.pwm[8].hz, 440, 2, 'tone()');
  await b.ask('q', /quiet/); await b.until(() => !b.pwm[8]);
  near(+(await b.ask('m', /time (\d+)/))[1], 250, 1, 'delay(250)');
  assert.deepEqual(b.hints(), []);
});

const written = [];
on('buses', 'I2C, SPI and the serial ports at pins', { i2c: { '4 5 3c': { write: d => written.push(d.toString('hex')) }, '4 5 68': { read: n => Array.from({ length: n }, (_, i) => 0x10 + i) }, '6 7 50': {} }, spi: d => d.map(v => v ^ 0xff) }, async board => {
  const b = await board();
  await b.until(/ready/);
  assert.equal((await b.ask('s', /found(.*)\./))[1], ' 3c 68 and 50');
  written.length = 0;
  assert.equal((await b.ask('w', /written (\d)/))[1], '0'); await b.until(() => written.includes('123456'));
  assert.notEqual((await b.ask('x', /nobody (\d)/))[1], '0');
  assert.equal((await b.ask('r', /read (.*)\./))[1], '6: 10 11 12 13 14 15');
  assert.equal((await b.ask('p', /spi (.*)/))[1].trim(), '00 00 0000');   // nobody is there, and the pin has its pull-down
  await b.until(() => b.lines.some(l => l === 'S 18 16 19 0 9f010203'));
  b.send('D 16 1'); assert.equal((await b.ask('p', /spi (.*)/))[1].trim(), 'ff ff ffff');
  b.send('Y 1 17');
  assert.equal((await b.ask('p', /spi (.*)/))[1].trim(), '60 fe fdfc');
  b.send('Y 0'); await b.ask('b', /sent/);
  await b.until(() => b.lines.filter(l => /^S 18 16 19 0 /.test(l)).map(l => l.split(' ')[5]).join('').includes(Buffer.from(Array.from({ length: 600 }, (_, i) => i)).toString('hex')));
  await b.ask('u', /told/); await b.until(() => b.lines.filter(l => l.startsWith('u 0 ')).map(l => Buffer.from(l.split(' ')[2], 'hex')).join('') === 'hello pins' && b.lines.some(l => l.startsWith('u 1 a5')));
  assert.ok(b.lines.includes('U 0 1 0 9600')); assert.ok(b.lines.includes('U 1 9 8 115200'));
  b.text = ''; b.send('V 0 4142', 'V 1 43'); await b.until(() => /one 41/.test(b.text) && /one 42/.test(b.text) && /two 43/.test(b.text));
  assert.deepEqual(b.hints(), []);
});

on('keeps', 'EEPROM and files stay, and the ways to restart', {}, async (board, kind) => {
  let b = await board({ upload: true });
  await b.until(/start 1, file 1 1, watchdog 0/);
  assert.equal((await b.ask('b', /button (\d)/))[1], '0');
  b.send('D 99 0'); assert.equal((await b.ask('b', /button (\d)/))[1], '1'); b.send('D 99 1');
  assert.equal((await b.ask('b', /button (\d)/))[1], '0');
  await b.ask('k', /alive/);
  await b.ask('r', /start 2, file 1 2/);
  await b.ask('w', /start 3, file 1 3, watchdog 1/);
  await b.stop();
  b = await board();                                     // Stop and Start
  await b.until(/start 4, file 1 4/);
  b.type('x'); await b.until(() => b.hints().some(h => /crashed/.test(h)));
  if (process.env.PICO_ADDR2LINE) assert.match(b.hints().join(), /breaks\(\)/);
  await b.stop();
  b = await board({ upload: true });                     // a new upload: the program is new, the rest stays
  await b.until(/start 5, file 1 5/);
  b.type('p'); await b.until(() => b.hints().some(h => /panic/.test(h)));
  await b.stop();
  b = await board(); await b.until(/start 6/);
  b.type('u'); await b.until(() => b.hints().some(h => /BOOTSEL/.test(h)));
});

on('lights', 'NeoPixels', {}, async board => {
  const b = await board(), of = pin => b.lines.filter(l => l.startsWith(`Z ${pin} `)).map(l => l.split(' ')[2]);
  await b.until(/ready/); await b.until(() => of(16).includes('00ff00ff0000020103'));
  await b.ask('g', /shown/);
  const ring = Buffer.concat(Array.from({ length: 60 }, (_, i) => Buffer.from([2 * i, i, 3 * i]))).toString('hex');
  await b.until(() => of(16).at(-1) === '000009000009000009' && of(10).includes(ring));
});

on('sensors', 'DHT22, HC-SR04 and DS18B20', {}, async board => {
  const b = await board({ before: ['T 15 21.5 48.2 22', 'E 14 1', 'Q 14 13 57', 'O 12 7:-10.5', 'D 15 1', 'D 12 1'] });
  await b.until(/ready/);
  await new Promise(r => setTimeout(r, 300));
  assert.equal((await b.ask('d', /dht (.*)/))[1].trim(), '21.5 48.2');
  near(+(await b.ask('u', /echo ([\d.]+)/))[1], 57, 0.4, 'the distance');
  assert.equal((await b.ask('o', /one wire (.*)/))[1].trim(), '1 28 -10.50');
  b.send('T 15 -3.5 90 22', 'Q 14 13 200'); await new Promise(r => setTimeout(r, 2100));
  assert.equal((await b.ask('d', /dht (.*)/))[1].trim(), '-3.5 90.0');
  near(+(await b.ask('u', /echo ([\d.]+)/))[1], 200, 0.6, 'the distance');
});
