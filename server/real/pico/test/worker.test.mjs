// Real Arduino programs on the emulated Pico (RP2040) and Pico 2 (RP2350). First: build.mjs in this folder.
//   PICO_SKETCHES=<folder with the built sketches> node --test server/real/pico/test/worker.test.mjs
// Without them, all tests are skipped. PICO_CHIP is a folder with another chip-pico.wasm.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { Board } from './bench.mjs';

const chip = resolve(process.env.PICO_CHIP || 'server/real/pico'), sketches = resolve(process.env.PICO_SKETCHES || '.cache/pico/sketches');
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
  // The answer to "d" says that the board has seen the new level. A pause of some time is not enough on a busy computer.
  for (let i = 0; i < 3; i++) for (const level of [0, 1]) { b.send(`D 3 ${level}`); await b.ask('d', /pins (.*)/); }
  assert.equal((await b.ask('e', /edges (\d+)/))[1], '3');
  const [, half, full, none] = await b.ask('a', /analog (\d+) (\d+) (\d+)/);
  near(+half, 2048, 12, 'half of the voltage'); near(+full, 4095, 4, '3.3 V'); near(+none, 0, 4, '0 V');
  near(+(await b.ask('t', /degrees ([\d.]+)/))[1], 27, 1, 'the temperature');
  let core = ''; for (let i = 0; i < 50 && core !== '1'; i++) { core = (await b.ask('c', /core (\d+)/))[1]; await new Promise(r => setTimeout(r, 20)); }   // the second core needs a moment for its turns
  assert.equal(core, '1');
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
  assert.ok(+(await b.ask('m', /time (\d+)/))[1] < 3000);   // the time starts at 0 again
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

on('libraries', 'libraries for an OLED, an LCD, a TFT, FastLED, DS18B20 and a memory card', {}, async board => {
  const oled = [], lcd = [], b = await board({ before: ['O 12 9:23.5', 'D 12 1', 's 22,18,19,16,test,4'] });
  b.i2c = { '4 5 3c': { write: d => oled.push(d) }, '4 5 27': { write: d => lcd.push(d) } };
  await b.until(/ready/);
  assert.equal((await b.ask('o', /oled (\d)/))[1], '1');
  await b.until(() => Buffer.concat(oled.filter(d => d[0] === 0x40).map(d => d.subarray(1))).length === 1024);
  assert.equal(Buffer.concat(oled.filter(d => d[0] === 0x40).map(d => d.subarray(1))).toString('hex'), 'ff'.repeat(128) + '00'.repeat(896));
  await b.ask('l', /lcd/);
  const half = Buffer.concat(lcd).filter((v, i, all) => (v & 5) === 5 && !(all[i + 1] & 4)).map(v => v >> 4);   // RS and E: a letter. Every one comes as two halves
  await b.until(() => lcd.length > 20); assert.ok(Buffer.from(half).toString('hex').includes('04080609'), 'the letters H and i');
  assert.equal((await b.ask('d', /sensors (.*)/))[1].trim(), '1 23.50');
  await b.ask('f', /lights/); await b.until(() => b.lines.includes(`Z 16 ${'020103'.repeat(8)}`));
  assert.equal((await b.ask('s', /card (.*)\./))[1], 'Hello card');
  await b.until(() => { try { return readFileSync(join(b.folder, 'sd-test', 'pico.txt'), 'latin1') === 'Hello card'; } catch { return false; } });
  assert.equal((await b.ask('t', /tft (\d)/))[1], '1');
  const all = b.lines.filter(l => /^S 18 16 19 0 /.test(l)).map(l => l.split(' ')[5]).join('');
  assert.ok(all.includes('2c' + 'f800'.repeat(320 * 240)), 'a red picture');
  assert.deepEqual(b.hints(), []);
});

on('pulses', 'two servos, tone() and a serial port in software at the same time', {}, async board => {
  const b = await board({ before: ['E 10 1', 'E 7 1', 'E 9 1', 'D 11 1'] });
  await new Promise(r => setTimeout(r, 1500));
  const all = b.lines.map(l => /^w (\d+) (\d) (\d+)/.exec(l)).filter(Boolean).map(m => m.slice(1).map(Number)), of = pin => all.filter(m => m[0] === pin);
  for (const pin of [7, 9]) {
    const ends = of(pin).filter(m => !m[1]), widths = of(pin).slice(0, -1).flatMap((m, i, list) => m[1] && list[i + 1] ? [list[i + 1][2] - m[2]] : []);
    assert.ok(ends.length > 40); for (const [i, m] of ends.slice(1).entries()) if (i) near(m[2] - ends[i][2], 20000, 3, 'the time between two pulses');
    assert.ok(widths.every(w => w > 690 && w < 2310) && new Set(widths.map(w => Math.round(w / 20))).size > 10, 'the width of the pulses');
  }
  const bits = of(10), at = t => bits.findLast(m => m[2] <= t)?.[1] ?? 1, bytes = [];
  for (let t = bits.find(m => !m[1])[2]; t < bits.at(-1)[2] - 1100;) { let v = 0; for (let i = 0; i < 8; i++) v |= at(t + 1e6 / 9600 * (i + 1.5)) << i; bytes.push(v); const next = bits.find(m => !m[1] && m[2] > t + 1e6 / 9600 * 9.4); if (!next) break; t = next[2]; }
  assert.match(Buffer.from(bytes).toString('latin1'), /^soft 0\r\nsoft 1\r\nsoft 2\r\n(soft \d+\r\n)+/);
});

on('wireless', 'the light of a Pico W, and Wi-Fi without a router', { wireless: true }, async board => {
  const b = await board();
  await b.until(/ready/);
  await b.ask('1', /on/); await b.until(() => b.levels[64] === 1);
  await b.ask('0', /off/); await b.until(() => b.levels[64] === 0);
  assert.deepEqual(b.hints(), []);
  assert.equal((await b.ask('w', /wifi (\d)/))[1], '0');
  await b.until(() => b.hints().some(h => /There is no Wi-Fi network with the name "nobody"/.test(h)));   // more of it: wifi.test.mjs
});

/** An alarm from the time before must not reach the new program. That was a crash in one of three restarts. */
on('keeps', 'twelve restarts by the watchdog, and none of them crashes', {}, async board => {
  const b = await board({ upload: true });
  await b.until(/start 1,/);
  for (let n = 2; n < 14; n++) await b.ask('w', new RegExp(`start ${n}, .* watchdog 1`));
  assert.deepEqual(b.hints(), []);
});

on('tasks', 'FreeRTOS with a task on each core, also after a restart', {}, async board => {
  const b = await board();
  await b.until(/ready/); await b.ask('r', /ready/);
  const [, fast, slow, core] = await b.ask('t', /tasks (\d+) (\d+) on (\d)/);
  near(+fast, 50, 2, 'the task every 10 ms'); near(+slow, 20, 2, 'the task every 25 ms'); assert.equal(core, '1');
  assert.deepEqual([...await b.ask('i', /interrupt (\d+) (\d+) level (\d+)/)].slice(1), ['0', '1', '128'], 'an interrupt waits until the critical section is over');
  assert.deepEqual(b.hints(), []);
});
on('locks', 'what ends the sleep of a core, and only one core gets a lock', {}, async (board, kind) => {
  const b = await board(), newer = kind === 'rp2350';
  await b.until(/ready/);
  /** How long core 0 slept, and if the handler of the interrupt ran during its sleep and after it. */
  const nap = async (letter, name, time, inside, after, what) => {
    const [, t, i, a] = await b.ask(letter, new RegExp(`${name} (\\d+) (\\d+) (\\d+)`));
    near(+t, time, 30, what); assert.deepEqual([+i, +a], [inside, after], `${what}: the handler ran`);
  };
  await nap('e', 'event', 3000, 0, 1, 'WFE: an interrupt that PRIMASK holds back does not end it, an event does');
  if (newer) await nap('b', 'level', 3000, 0, 1, 'the same with BASEPRI'); else await nap('b', 'level', 1000, 1, 1, 'WFE: an interrupt that nobody holds back ends it');
  await nap('i', 'interrupt', 3000, 0, 1, 'WFI: an event does not end it, an interrupt does, and its handler waits');
  await nap('s', 'tick', 1000, 0, 0, 'the timer SysTick ends WFE');
  const [, first, again] = await b.ask('f', /rounds (\d+) (\d+)/); near(+first, 1000, 5, 'the first round of SysTick'); near(+again, 1000, 5, 'its round after a new start');
  near(+(await b.ask('o', /own (\d+)/))[1], 0, 30, 'SEV is an event for the own core too');
  if (newer) near(+(await b.ask('x', /taken (\d+)/))[1], 0, 30, 'STREX is an event for its core');
  assert.equal(+(await b.ask('l', /count (\d+)/))[1], 100000, 'two cores that count with one lock');
  assert.deepEqual(b.hints(), []);
});
