// The emulated chip of the Uno R3 and the Nano, without a compiler: small programs in machine code, and registers that are set from here.
import assert from 'node:assert/strict';
import test from 'node:test';
import { AVRTimer, timer0Config, timer1Config, timer2Config } from '../server/real/avr8js/peripherals/timer.js';
import { AVRIOPort, portBConfig, portDConfig } from '../server/real/avr8js/peripherals/gpio.js';
import { CPU } from '../server/real/avr8js/cpu/cpu.js';
import { avrInstruction } from '../server/real/avr8js/cpu/instruction.js';
import { FLASH, Timer, makeAtmega, readHex } from '../server/real/atmega.mjs';

/** A chip that does nothing (nop) and then what the list says: [cycle, register, value]. Every change of a timer pin goes into the answer. */
const steps = list => list.sort((a, b) => a[0] - b[0]);
class Lazy extends CPU { addClockEvent(f, cycles) { return super.addClockEvent(f, f.timer ? f.timer.wait(cycles) : cycles); } }
function pulses(quick, config, list, end) {
  const cpu = new (quick ? Lazy : CPU)(new Uint16Array(FLASH / 2), 2048), found = [], b = new AVRIOPort(cpu, portBConfig), d = new AVRIOPort(cpu, portDConfig), timer = new (quick ? Timer : AVRTimer)(cpu, config), todo = steps([...list]), flags = [];
  b.addListener(v => found.push([cpu.cycles, 'B', v])); d.addListener(v => found.push([cpu.cycles, 'D', v]));
  cpu.writeData(0x24, 0xff); cpu.writeData(0x2a, 0xff);
  let old = 0;
  while (cpu.cycles < end) {
    while (todo.length && todo[0][0] <= cpu.cycles) { const [, at, value] = todo.shift(); cpu.writeData(at, value); }
    avrInstruction(cpu); cpu.tick();
    if (cpu.pc >= 1000) cpu.pc = 0;
    if (cpu.data[config.TIFR] !== old) { flags.push([cpu.cycles, old = cpu.data[config.TIFR]]); if (flags.length % 3 === 0) { cpu.writeData(config.TIFR, 7); old = 0; } }
  }
  return { found, flags, count: cpu.readData(config.TCNT), timer };
}
test('the quick timers do the same as those that look at every step', () => {
  const bytes = { [timer0Config.TCCRA]: [0x47, 0x48, 0x44, 0x45, 0x46], [timer2Config.TCCRA]: [0xb3, 0xb4, 0xb0, 0xb1, 0xb2] };
  for (const config of [timer0Config, timer2Config]) for (const mode of [0, 1, 2, 3, 5, 7]) for (const prescale of [1, 2, 3]) for (const [a, b] of [[0x40, 200], [0, 255], [100, 100]]) {
    const [ocrA, ocrB, tccrA, tccrB, tcnt] = bytes[config.TCCRA];
    const list = [[0, ocrA, a], [0, ocrB, b], [0, tccrA, 0xa0 | mode & 3], [0, tccrB, mode & 4 ? 8 | prescale : prescale], [7001, ocrA, 33], [9003, ocrB, 77], [12005, tcnt, 50], [15007, tccrA, 0x50 | mode & 3], [20011, tccrB, (mode & 4 ? 8 : 0) | 2]];
    const [slow, quick] = [false, true].map(q => pulses(q, config, list, 40000)), where = `mode ${mode}, clock ${prescale}, ${a} and ${b}`;
    for (const what of ['found', 'flags']) {
      assert.equal(quick[what].length, slow[what].length, `${where}: number of ${what}`);
      for (const [i, one] of slow[what].entries()) { assert.deepEqual(quick[what][i].slice(1), one.slice(1), where); assert.ok(Math.abs(quick[what][i][0] - one[0]) <= 2, `${where}: ${what} ${i} at ${quick[what][i][0]} and not ${one[0]}`); }
    }
    assert.ok(Math.abs(quick.count - slow.count) <= 1, where);
  }
});
test('the quick timer 1 does the same, also with 16 bits and with a top of its own', () => {
  for (const [a, b] of [[0x82, 0x1a], [0x82, 0x12], [0xa1, 0x02], [0x40, 0x09], [0xa3, 0x09]]) {
    const list = [[0, 0x87, 0x03], [0, 0x86, 0xe8], [0, 0x89, 0x01], [0, 0x88, 0x2c], [0, 0x8b, 0x00], [0, 0x8a, 0x64], [0, 0x80, a], [0, 0x81, b], [30001, 0x89, 0], [30003, 0x88, 90], [60001, 0x87, 0x02], [60003, 0x86, 0x10]];
    const [slow, quick] = [false, true].map(q => pulses(q, timer1Config, list, 120000));
    assert.ok(slow.found.length > 4);
    assert.deepEqual(quick.found.map(f => f.slice(1)), slow.found.map(f => f.slice(1)));
    assert.ok(slow.found.every((f, i) => Math.abs(f[0] - quick.found[i][0]) <= 8), `${a.toString(16)} ${b.toString(16)}`);
    assert.equal(quick.flags.length, slow.flags.length);
  }
});

/** A chip with a program in machine code. The answer has everything that it said. */
function board(words, more = {}) {
  const said = [], program = new Uint8Array(FLASH).fill(0xff), eeprom = new Uint8Array(1024).fill(0xff);
  new Uint16Array(program.buffer).set(words);
  const on = { pin: (n, out, level, pull) => said.push(['pin', n, out, level, pull]), before() {}, volts: () => 2.5, spi: v => v ^ 0xff, i2c: { find: () => true, write: (...a) => said.push(['i2c', ...a]), read: () => [7, 8], count: () => 2 }, sent: (byte, speed) => said.push(['sent', byte, speed]), hint: w => said.push(['hint', w]), ...more };
  return { said, eeprom, chip: makeAtmega({ program, eeprom, saved: at => said.push(['saved', at]), on }) };
}
const LOOP = 0xcfff;   // rjmp to itself
test('a pin tells its direction, its level and its pull-up resistor', () => {
  // sbi DDRB,5; sbi PORTB,5; sbi PORTD,2; rjmp .
  const { said, chip } = board([0x9a25, 0x9a2d, 0x9a5a, LOOP]);
  chip.run(100);
  assert.deepEqual(said, [['pin', 13, true, 0, false], ['pin', 13, true, 1, false], ['pin', 2, false, 0, true]].map((p, i) => i === 2 ? ['pin', 2, false, 1, true] : p));
});
test('a second Serial.begin() does not stop the output, and a byte waits while the sketch prints', () => {
  const { said, chip } = board([LOOP]), { cpu } = chip;
  cpu.writeData(0xc5, 0); cpu.writeData(0xc4, 103); cpu.writeData(0xc1, 0x18);
  cpu.writeData(0xc6, 65); chip.run(cpu.cycles + 30000);
  cpu.writeData(0xc0, 0x02);   // the second begin()
  assert.ok(cpu.data[0xc0] & 0x20, 'the port is free for the next byte');
  chip.hear([66]); chip.run(cpu.cycles + 30000);
  assert.ok(cpu.data[0xc0] & 0x80, 'a byte is here');
  cpu.writeData(0xc1, 0x38); assert.ok(cpu.data[0xc0] & 0x80, 'it is still here');
  assert.equal(cpu.readData(0xc6), 66);
  assert.ok(said.some(s => s[0] === 'sent' && s[1] === 65 && Math.abs(s[2] - 9615) < 2));
});
test('the serial port takes pin 1 away from the sketch and gives it back', () => {
  const { said, chip } = board([LOOP]);
  chip.cpu.writeData(0xc1, 0x18); chip.cpu.writeData(0xc1, 0);
  assert.deepEqual(said, [['pin', 1, true, 1, false], ['pin', 1, false, 0, false]]);
});
test('the watchdog starts the chip again, and so does a jump into a place without a program', () => {
  const dog = board([LOOP]);
  dog.chip.cpu.writeData(0x60, 0x18); dog.chip.cpu.writeData(0x60, 0x08);   // 16 ms
  dog.chip.run(16 * 15000); assert.equal(dog.chip.over, '');
  dog.chip.run(16 * 17000); assert.equal(dog.chip.over, 'watchdog');
  const lost = board([0xffff]);
  lost.chip.run(60000); assert.equal(lost.chip.over, 'lost');
});
test('a deep sleep stops the timers, and an interrupt ends it', () => {
  // jmp start; the table of interrupts; at 0x34: sei; sleep; sbi DDRB,0; rjmp .
  const words = new Array(0x34).fill(0x9518); words[0] = 0x940c; words[1] = 0x34;   // reti everywhere
  words.push(0x9478, 0x9588, 0x9a20, LOOP);
  const { said, chip } = board(words), { cpu } = chip;
  cpu.writeData(0x45, 3); chip.run(4); cpu.data[0x53] = 0x05;   // timer 0 runs, sleep mode: power down
  chip.run(1e6);
  assert.equal(said.length, 0);
  cpu.writeData(0x69, 2); cpu.writeData(0x3d, 1); chip.input(2, 1); chip.input(2, 0);   // INT0 at a falling edge
  chip.run(1e6 + 200);
  assert.deepEqual(said, [['pin', 8, true, 0, false]]);
  assert.ok(cpu.readData(0x46) < 6, 'timer 0 stood still');
  chip.run(1e6 + 6400); assert.ok(Math.abs(cpu.readData(0x46) - 100) < 6, 'and now it runs again');
});
test('timer 1 keeps its value when pin 8 changes', () => {
  const { chip } = board([LOOP]), { cpu } = chip;
  cpu.writeData(0x80, 0); cpu.writeData(0x81, 0x41); chip.run(3000); chip.input(8, 1);
  assert.ok(Math.abs((cpu.data[0x86] | cpu.data[0x87] << 8) - 3000) < 6); assert.ok(cpu.data[0x36] & 0x20);
});
test('I2C: a message comes as a whole, and an answer has the number of bytes that the library wants', () => {
  const { said, chip } = board([LOOP]), { cpu } = chip, control = v => { cpu.writeData(0xbc, v); chip.run(cpu.cycles + 4000); }, status = () => cpu.data[0xb9] & 0xf8;
  cpu.writeData(0xb8, 72);   // 100 kHz
  control(0xa4); assert.equal(status(), 0x08);
  for (const [byte, answer] of [[0x4e, 0x18], [1, 0x28], [2, 0x28]]) { cpu.writeData(0xbb, byte); control(0x84); assert.equal(status(), answer); }
  control(0x94);
  assert.deepEqual(said, [['i2c', 100000, 0x27, [1, 2]]]);
  control(0xa4); cpu.writeData(0xbb, 0x4f); control(0x84); assert.equal(status(), 0x40);
  control(0xc4); assert.equal(cpu.data[0xbb], 7); control(0x84); assert.equal(cpu.data[0xbb], 8); assert.equal(status(), 0x58);
});
test('the EEPROM keeps a byte, and tells that it changed', () => {
  const { said, eeprom, chip } = board([LOOP]), { cpu } = chip;
  cpu.data[0x41] = 5; cpu.data[0x40] = 42; cpu.writeData(0x3f, 4); cpu.writeData(0x3f, 6);
  assert.equal(eeprom[5], 42); assert.deepEqual(said.at(-1), ['saved', 5]);
});
test('a program in the form of the compiler', () => {
  const flash = readHex(':100000000C945C000C946E000C946E000C946E00CA\r\n:00000001FF\r\n');
  assert.equal(flash.length, FLASH); assert.deepEqual([...flash.slice(0, 4)], [0x0c, 0x94, 0x5c, 0x00]); assert.equal(flash[16], 0xff);
});
