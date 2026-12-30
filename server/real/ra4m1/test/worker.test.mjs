// Real Arduino programs on the emulated chip of the Uno R4 WiFi, the Uno R4 Minima and the Nano R4. First: build.mjs in this folder.
//   RA4M1_SKETCHES=<folder with the built sketches> node --test server/real/ra4m1/test/worker.test.mjs
// RA4M1_ADDR2LINE: arm-none-eabi-addr2line, then the hint after a crash is tested too. Without the sketches, all tests are skipped. RA4M1_CHIP is a folder with another chip-ra4m1.wasm.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';
import { R4 } from './bench.mjs';

const chip = join(resolve(process.env.RA4M1_CHIP || 'server/real/ra4m1'), 'chip-ra4m1.wasm'), sketches = resolve(process.env.RA4M1_SKETCHES || '.cache/ra4m1/sketches');
const ALL = ['unor4wifi', 'minima', 'nanor4'], pause = ms => new Promise(r => setTimeout(r, ms));
/** Runs a test on the boards, one after the other: exact times need a processor of the computer for each. */
const on = (kinds, sketch, name, options, f) => { for (const kind of kinds) {
  const firmware = join(sketches, `${sketch}-${kind}`, `${sketch}.ino`), why = !existsSync(chip) ? 'the emulated chip is not built' : !existsSync(`${firmware}.bin`) ? 'the sketch is not built' : false;
  test(`${kind}: ${name}`, { skip: why }, async t => {
    const folder = mkdtempSync(join(tmpdir(), 'r4-test-')), boards = [];
    const board = async (start = {}) => { const b = new R4({ kind, chip, firmware, folder, addr2line: process.env.RA4M1_ADDR2LINE || '', ...options }); boards.push(b); await b.start(start); return b; };
    try { await f(board, kind, t); } finally { for (const b of boards) await b.stop(); rmSync(folder, { recursive: true, force: true }); }
  });
} };
const near = (value, wanted, by, what) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value} and not ${wanted}`);

on(ALL, 'pins', 'pins, interrupts, PWM, a servo, tone(), analog values and the DAC', {}, async (board, kind) => {
  const b = await board({ before: ['D 3 1', 'D 4 0', 'D 5 1', 'A 15 2500', 'A 16 5000', 'A 17 0'] }), light = kind === 'nanor4' ? 22 : 13;
  await b.until(/ready/);
  await b.ask('h', /high/); await b.until(() => b.levels[light] === 1);
  await b.ask('l', /low/); await b.until(() => b.levels[light] === 0);
  assert.equal((await b.ask('d', /pins (.*)\r/))[1], '1 0 1');
  assert.equal(b.modes[3], 1 | 4); assert.equal(b.modes[4], 1); assert.equal(b.modes[light] & 3, 3);
  b.send('D 5 0', 'D 4 1');
  assert.equal((await b.ask('d', /pins (.*)\r/))[1], '1 1 0');
  // The answer to "d" says that the board has seen the new level. A pause of some time is not enough on a busy computer.
  for (let i = 0; i < 3; i++) for (const level of [0, 1]) { b.send(`D 3 ${level}`); await b.ask('d', /pins (.*)/); }
  assert.equal((await b.ask('e', /edges (\d+)/))[1], '3');
  const [, half, full, none] = await b.ask('a', /analog (\d+) (\d+) (\d+)/);
  near(+half, 512, 3, 'half of the voltage'); near(+full, 1023, 2, '5 V'); near(+none, 0, 2, '0 V');
  const [, half14, full14] = await b.ask('A', /exact (\d+) (\d+) (\d+)/);
  near(+half14, 8192, 40, 'half of the voltage with 14 bits'); near(+full14, 16383, 24, '5 V with 14 bits');
  b.send('A 15 725'); await pause(30); near(+(await b.ask('i', /inside (\d+)/))[1], 2048, 12, 'half of the reference inside of the chip');
  await b.until(() => b.pwm[6] && b.pwm[9]);
  near(b.pwm[6].hz, 490, 3, 'the frequency of analogWrite()'); near(b.pwm[6].share, 0.25, 0.01, 'the share of analogWrite()');
  near(b.pwm[9].hz, 50, 1, 'the servo'); near(b.pwm[9].share * 20000, 1500, 60, 'the servo at 90 degrees');
  await b.ask('s', /servo/); await b.until(() => b.pwm[9] && b.pwm[9].share * 20000 > 1900);
  await b.ask('n', /tone/); await b.until(() => b.pwm[8]); near(b.pwm[8].hz, 440, 2, 'tone()');
  await b.ask('q', /quiet/); await b.until(() => !b.pwm[8]);
  await b.ask('w', /more/); await b.until(() => !b.pwm[6] && b.levels[6] === 1 && b.pwm[10]); near(b.pwm[10].share, 0.5, 0.01, 'the share of analogWrite()');
  await b.ask('v', /voltage/); await b.until(() => b.lines.some(l => /^V 14 25\d\d$/.test(l)));
  near(+(await b.ask('m', /time (\d+)/))[1], 250, 1, 'delay(250)');
  b.send('D 5 0'); b.text = ''; b.type('p'); await pause(40); b.send('i 5 500 1500 1000'); /* interrupts take some turns away from its loop, as on the real board */ near(+(await b.until(/pulse (\d+)/))[1], 1500, 15, 'pulseIn()');
  assert.deepEqual(b.hints(), []);
});

const written = [];
on(ALL, 'buses', 'I2C, SPI and the serial port at the pins', { spi: d => d.map(v => v ^ 0xff) }, async (board, kind) => {
  const b = await board(), second = kind === 'minima' ? null : '27 26 50';
  b.i2c = { '18 19 3c': { write: d => written.push(d.toString('hex')) }, '18 19 68': { read: n => Array.from({ length: n }, (_, i) => 0x10 + i) }, ...second ? { [second]: {} } : {} };
  await b.until(/ready/);
  assert.equal((await b.ask('s', /found(.*)\./))[1], second ? ' 3C 68 and 50' : ' 3C 68 and');
  written.length = 0;
  assert.equal((await b.ask('w', /written (\d)/))[1], '0'); await b.until(() => written.includes('123456'));
  assert.notEqual((await b.ask('x', /nobody (\d)/))[1], '0');
  assert.equal((await b.ask('r', /read (.*)\./))[1], '6: 10 11 12 13 14 15');
  await b.ask('p', /spi (.*)\./);                        // nobody is there
  await b.until(() => b.lines.some(l => l === 'S 13 12 11 0 9f010203'));
  b.send('Y 1 10'); await pause(20);
  assert.equal((await b.ask('p', /spi (.*)\./))[1], '60 FE FD FC');
  b.send('Y 0'); await b.ask('b', /sent/);
  await b.until(() => b.lines.filter(l => /^S 13 12 11 0 /.test(l)).map(l => l.split(' ')[5]).join('').includes(Buffer.from(Array.from({ length: 600 }, (_, i) => i)).toString('hex')));
  await b.ask('u', /told/); await b.until(() => b.lines.filter(l => l.startsWith('u 1 ')).map(l => Buffer.from(l.split(' ')[2], 'hex')).join('') === 'hello pins');
  assert.ok(b.lines.includes('U 1 0 1 9600'));
  b.text = ''; b.post({ uart: 1, data: Buffer.from('AB') }); await b.until(() => /one 41/.test(b.text) && /one 42/.test(b.text));
  assert.deepEqual(b.hints(), []);
});

on(ALL, 'port', 'SoftwareSerial sends and receives', {}, async board => {
  const b = await board(); await b.until(/ready/);
  for (let i = 0; i < 3; i++) { b.text = ''; const [, back, took] = await b.ask('e', /echo \[(.*)\] in (\d+)/); assert.equal(back, 'Hello 0123456789 ~U'); near(+took, 19 * 10 * 1e6 / 9600, 600, 'the time for 19 bytes with 9600 baud'); }
  assert.deepEqual(b.hints(), []);
});

on(ALL, 'tasks', 'FreeRTOS: tasks, a queue and their times', {}, async board => {
  const b = await board(); await b.until(/got 12 at \d+\r/);   // the text comes in pieces, so wait for the end of the line
  const times = [...b.text.matchAll(/got (\d+) at (\d+)\r/g)].map(m => +m[2]); times.slice(1).forEach((t, i) => near(t - times[i], 200, 3, 'the time between two numbers'));
  await b.until(() => b.levels[4] === 1); await b.until(() => b.levels[4] === 0);
  assert.deepEqual(b.hints(), []);
});

on(ALL, 'keeps', 'the EEPROM stays, the calendar, and the ways to restart', {}, async (board, kind) => {
  let b = await board();
  await b.until(/start 1, 3.50, size 8192/);
  await pause(2300); assert.match((await b.ask('t', /date (.*)\./))[1], /^2027-01-01T00:00:0\d$/);   // it was 2026-12-31 23:59:58
  near(+(await b.ask('p', /ticks (\d+)/))[1], 64, 1, 'the calls of the calendar in a second');
  await b.ask('k', /alive/);
  await b.ask('r', /start 2/);
  await b.ask('w', /start 3/);
  assert.match((await b.ask('t', /date (.*)\./))[1], /^2027-01-01T00:00:/);                     // the calendar went on through both restarts
  await b.stop();
  b = await board();                                     // Stop and Start
  await b.until(/start 4/);
  b.send('v'); await b.until(/start 5/);                 // the voltage was gone for a moment
  assert.match((await b.ask('t', /date (.*)\./))[1], /^2026-12-31T23:59:/);                     // and the calendar with it
  b.type('x'); await b.until(() => b.hints().some(h => /crashed/.test(h)));
  if (process.env.RA4M1_ADDR2LINE) assert.match(b.hints().join(), /breaks\(\), keeps.ino line \d+/);
});

on(ALL, 'restarts', 'twelve restarts in a row leave nothing behind', {}, async board => {
  const b = await board(); let level = 0; const taps = setInterval(() => b.send(`D 3 ${level ^= 1}`), 4);   // someone presses a button all the time, also while it restarts
  try { await b.until(/done/, 20000); } finally { clearInterval(taps); }
  const starts = [...b.text.matchAll(/start (\d+) left (.*?)\r/g)], runs = [...b.text.matchAll(/ran (\d+) (\d+) (\d+) (\d+) early (\d+)/g)].map(m => m.slice(1).map(Number));
  assert.deepEqual(starts.map(m => +m[1]), Array.from({ length: 13 }, (_, i) => i + 1));
  for (const m of starts) assert.equal(m[2], starts[0][2], `start ${m[1]} is like the first one`);
  assert.equal(runs.length, 13); assert.ok(runs.some(r => r[2] > 0), 'the button works');
  for (const [n, turns, edges, calls, early] of runs) { assert.equal(early, 0, `an old interrupt came in run ${n}`); near(turns, runs[0][1], 15, `the timer in run ${n}`); near(calls, 15, 2, `the calendar in run ${n}`); }
  assert.deepEqual(b.hints(), []);
});

on(ALL, 'lights', 'NeoPixels', {}, async board => {
  const b = await board(), of = pin => b.lines.filter(l => l.startsWith(`Z ${pin} `)).map(l => l.split(' ')[2]);
  await b.until(/ready/); await b.until(() => of(6).includes('00ff00ff0000020103'));
  await b.ask('g', /shown/);
  const ring = Buffer.concat(Array.from({ length: 60 }, (_, i) => Buffer.from([2 * i, i, 3 * i]))).toString('hex');
  await b.until(() => of(6).at(-1) === '000009000009000009' && of(2).includes(ring));
});

on(ALL, 'sensors', 'DHT22, HC-SR04 and DS18B20', {}, async board => {
  const b = await board({ before: ['T 2 21.5 48.2 22', 'E 12 1', 'Q 12 11 57', 'O 7 7:-10.5', 'D 2 1', 'D 7 1'] });
  await b.until(/ready/); await pause(300);
  assert.equal((await b.ask('d', /dht (.*)\r/))[1], '21.5 48.2');
  near(+(await b.ask('u', /echo ([\d.]+)/))[1], 57, 0.4, 'the distance');
  assert.equal((await b.ask('o', /one wire (.*)\r/))[1], '1 28 -10.50');
  b.send('T 2 -3.5 90 22', 'Q 12 11 200'); await pause(2100);
  assert.equal((await b.ask('d', /dht (.*)\r/))[1], '-3.5 90.0');
  near(+(await b.ask('u', /echo ([\d.]+)/))[1], 200, 0.8, 'the distance');
});

on(ALL, 'libraries', 'libraries for an OLED, an LCD, a TFT and DS18B20, and a memory card', {}, async board => {
  const oled = [], lcd = [], b = await board({ before: ['O 7 9:23.5', 'D 7 1', 's 4,13,11,12,test,4'] });
  b.i2c = { '18 19 3c': { write: d => oled.push(d) }, '18 19 27': { write: d => lcd.push(d) } };
  await b.until(/ready/);
  assert.equal((await b.ask('o', /oled (\d)/))[1], '1');
  await b.until(() => Buffer.concat(oled.filter(d => d[0] === 0x40).map(d => d.subarray(1))).length === 1024);
  assert.equal(Buffer.concat(oled.filter(d => d[0] === 0x40).map(d => d.subarray(1))).toString('hex'), 'ff'.repeat(128) + '00'.repeat(896));
  await b.ask('l', /lcd/);
  const half = Buffer.concat(lcd).filter((v, i, all) => (v & 5) === 5 && !(all[i + 1] & 4)).map(v => v >> 4);   // RS and E: a letter. Every one comes as two halves
  assert.ok(Buffer.from(half).toString('hex').includes('04080609'), 'the letters H and i');
  assert.equal((await b.ask('d', /sensors (.*)\r/))[1], '1 23.50');
  assert.equal((await b.ask('s', /card (.*)\r/))[1], '1 55 AA');
  await b.ask('t', /tft (\d+)/);
  const all = b.lines.filter(l => /^S 13 12 11 0 /.test(l)).map(l => l.split(' ')[5]).join('');
  assert.ok(all.includes('2c' + 'f800'.repeat(320 * 240)), 'a red picture');
  assert.deepEqual(b.hints(), []);
});

on(ALL, 'pulses', 'two servos, tone() and PWM at the same time', {}, async board => {
  const b = await board({ before: ['E 7 1', 'E 9 1'] });
  await pause(1500);
  const all = b.lines.map(l => /^w (\d+) (\d) (\d+)/.exec(l)).filter(Boolean).map(m => m.slice(1).map(Number)), of = pin => all.filter(m => m[0] === pin);
  for (const pin of [7, 9]) {                            // without the first pulse: attach() makes the pin HIGH before the timer of the library runs
    const list = of(pin).slice(2), widths = list.flatMap((m, i) => m[1] && list[i + 1] ? [list[i + 1][2] - m[2]] : []), starts = list.filter(m => m[1]);
    assert.ok(starts.length > 40, `${starts.length} pulses`);
    for (const [i, m] of starts.slice(2).entries()) near(m[2] - starts[i + 1][2], 20000, pin === 7 ? 120 : 2000, 'the time between two pulses');   // the second servo has its turn after the first one
    assert.ok(widths.every(w => w > 500 && w < 2450) && new Set(widths.map(w => Math.round(w / 20))).size > 10, 'the width of the pulses');
  }
  assert.ok(b.lines.some(l => /^P 8 0\.\d+ \d+/.test(l)), 'the tone'); assert.ok(b.lines.some(l => /^P 5 0\.39\d+ 490/.test(l)), 'PWM');
});

on(['unor4wifi'], 'matrix', 'the 12 x 8 lights', {}, async board => {
  const b = await board(), shown = () => { const l = b.lines.findLast(l => l.startsWith('l ')); return l ? [...l.slice(2)].map(v => 17 * parseInt(v, 16)) : []; }, rows = () => Array.from({ length: 8 }, (_, y) => shown().slice(12 * y, 12 * y + 12).map(v => v > 200 ? '#' : v ? '?' : '.').join('')).join('/');
  await b.until(/ready/);
  await b.ask('c', /corners/); await b.until(() => rows() === '#..........#/............/............/.....#....../............/............/............/#...........');
  await b.ask('h', /heart/);   // the numbers of LEDMATRIX_HEART_BIG in the package
  await b.until(() => rows().replaceAll('/', '') === [0x3184a444, 0x44042081, 0x100a0040].map(v => v.toString(2).padStart(32, '0')).join('').replaceAll('0', '.').replaceAll('1', '#'));
  await b.ask('n', /clear/); await b.until(() => shown().every(v => !v));
});

on(ALL, 'times', 'the time, and a timer of the package', {}, async board => {
  const b = await board(); await b.until(/ready/);
  const [, turns, time] = await b.ask('t', /turns (\d+) in (\d+)/);
  near(+time, 500000, 1100, 'delay(500)'); near(+turns, 500, 2, 'the calls of a timer with 1000 Hz');
});
