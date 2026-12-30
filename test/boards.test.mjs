// The boards: the data in parts/boards, the settings that the compiler gets, and another board for a circuit that is there already.
// What a sketch sees on each board is in test/sketches/boards and boards-sleep.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { changeBoard, changeInWords, numbersInstead } from '../parts/boards/change.mjs';
import { chips, range } from '../parts/boards/chips.mjs';
import { behind, boardOf, boards, builtAs, chipInWords, complete, factsOf, fqbnOf, gpioOf, named, numberingOf, numberings, numberOf, pinOf, pinsInWords, usbModeOf, usbModes, usual, wordFor } from '../parts/boards/index.mjs';
import { create, parts, pinsOf, sizeOf } from '../parts/index.mjs';
import { hides, makeRoom } from '../parts/wires.mjs';
import { everyScheme, filesOf, schemesOf, schemeWord } from '../parts/boards/schemes.mjs';
import { build, compiler, readErrors, root } from '../server/build.mjs';
import { explainAll, knownTroubles } from '../server/explain.mjs';
import { Circuit } from '../server/circuit.mjs';
import { tidy } from '../server/projects.mjs';
import { Session } from '../server/session.mjs';
import { pinName } from '../server/steps.mjs';

const folder = mkdtempSync(join(tmpdir(), 'simulator-boards-')), c3 = boards.get('XIAO ESP32C3'), s3 = boards.get('XIAO ESP32S3'), c6 = boards.get('XIAO ESP32C6'), devkitC = boards.get('ESP32-DevKitC V4'), devkitS3 = boards.get('ESP32-S3-DevKitC-1'), devkitC3 = boards.get('ESP32-C3-DevKitM-1'), devkitC6 = boards.get('ESP32-C6-DevKitC-1'), mini = boards.get('ESP32-C3 SuperMini');
const nano = boards.get('Arduino Nano ESP32'), byGpio = boardOf({ props: { model: nano.name, numbering: numberings[1] } });   // the second one: Pin Numbering "By GPIO number (legacy)"
after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

for (const b of boards.values()) test(`${b.name}: its pins fit its chip and its picture`, () => {
  const { chip } = b, all = range(chip.gpio), flash = range(chip.flash), shown = Object.entries(b.pins).filter(([, p]) => !p.hidden), numbers = shown.map(([name]) => b.gpio[name]).filter(n => n !== null);
  for (const [name, n] of [...Object.entries(b.gpio), ...Object.entries(b.names)]) if (n !== null) assert.ok(all.includes(n), `${name} is GPIO ${n}`);
  for (const n of Object.values(b.names)) assert.ok(!flash.includes(n), `a sketch has a name for GPIO ${n}, but that belongs to the flash memory`);
  for (const [name, p] of shown) assert.equal(p.kind === 'memory', [...flash, ...range(b.memory)].includes(b.gpio[name]), `${name} is for the memory`);
  for (const [name] of shown) if (/^\d+$/.test(name)) assert.equal(b.gpio[name], +name); else if (b.gpio[name] === null && !name.startsWith('NC') && !b.uses?.[name.split('.')[0]]) assert.notEqual(b.pins[name].kind, 'nothing', `${name} is not known`);
  assert.equal(new Set(numbers).size + b.twins.length, numbers.length, 'two pins have the same GPIO, and the board does not join them');
  assert.equal([b.left, b.right, ...(b.sockets || []).map(s => s.pins)].join(' ').trim().split(/\s+/).length, shown.length, 'two pins have the same name, so one of them is lost');
  if (b.numbers) { assert.equal(new Set(b.numbers).size, b.numbers.length); for (const n of [...numbers, ...Object.values(b.names)]) assert.ok(b.numbers.includes(n), `no number of the sketch leads to GPIO ${n}`); }
  for (const way of Object.values(b.lying || { usual: b })) for (const [name] of shown) { const p = way.pins[name]; assert.ok(p.x > 0 && p.x < way.size[0] && p.y > 0 && p.y < way.size[1], `${name} is outside of the picture`); }
  for (const [name] of shown) if (name in b.names) assert.equal(b.names[name], b.gpio[name], `${name} in a sketch is another pin than ${name} on the board`);
  assert.ok(b.grounds.length && b.plus3.length && b.plus5.length && (b.boot === null || b.printed.has(b.boot)) && (!b.led || b.printed.has(b.led.gpio)) && (!b.rgb || b.printed.has(b.rgb.gpio)) && Object.entries(b.trio || {}).every(([color, n]) => !/^(red|green|blue)$/.test(color) || b.printed.has(n)));
  for (const part of b.carries || []) for (const pin of Object.values(part.pins)) assert.ok(pin in b.pins, pin);
  assert.ok(factsOf(b).every(f => /^[A-Za-z].*\.$/.test(f) && !/undefined|null|NaN/.test(f)), factsOf(b).join('\n'));
  for (const way of Object.values(b.lying || { usual: b })) assert.ok(!/undefined|NaN/.test(b.draw(way.quarters)));
});

test('names of pins: numbers for the DevKit, printed names for the others', () => {
  const devkit = boards.get(usual);
  assert.equal(boardOf({ props: {} }), devkit); assert.equal(boardOf(undefined), devkit);
  assert.deepEqual([gpioOf('D4', devkit), gpioOf('D4', c3), pinOf(6, c3), pinOf(21, s3), pinOf(12, c3)], [4, 6, 'D4', undefined, undefined]);
  assert.equal(named('GPIO 6 has a short circuit', c3), 'D4 (GPIO 6) has a short circuit'); assert.equal(named('SDA (GPIO 6) is LOW', c3), 'SDA (D4, GPIO 6) is LOW');
  assert.equal(named('GPIO 4 has a short circuit', devkit), 'GPIO 4 has a short circuit'); assert.equal(named('GPIO 12 is free', c3), 'GPIO 12 is free');
  assert.equal(pinsInWords('0 2 4 12-15', devkit), 'GPIO 0, 2, 4 or 12 to 15'); assert.equal(pinsInWords('0-4', c3), 'D0 to D2'); assert.equal(pinsInWords('2 4 21', c3), 'D0, D2 or D6'); assert.equal(pinsInWords('12', c3), 'another pin');
});

test('a chip with 5 V: other voltages, other words, another package', () => {
  const draw = () => '', uno = complete({ name: 'Test board', chip: 'atmega328p', arduino: 'uno', maker: 'Test', left: '5V 3V3 GND A0=14 A5=19', right: '13 9 2', names: 'A0=14 A5=19 SDA=18 SCL=19', led: { gpio: 13, on: 1, volts: 2, ohms: 1000, colors: ['#111', '#fff'] }, boot: null, width: 200, height: 200, top: 40, draw });
  assert.deepEqual([fqbnOf(uno), chipInWords(uno)], ['arduino:avr:uno', 'ATmega328P, 16 MHz, 32 KB flash, 2 KB RAM']);
  assert.equal(named('GPIO 9 has a short circuit. Use GPIO 2 or GPIO 14.', uno), 'Pin 9 has a short circuit. Use pin 2 or A0.'); assert.equal(pinsInWords('2 9 13', uno), 'pin 2, 9 or 13'); assert.equal(pinsInWords('14 19', uno), 'A0 or A5');
  assert.ok(factsOf(uno).some(f => f.includes('HIGH is 5 V')) && factsOf(uno).every(f => !/undefined|Wi-Fi|dacWrite|GPIO/.test(f)), factsOf(uno).join('\n'));
  const board = { id: 'board', type: 'board' }, volts = (from, model) => { const c = new Circuit({ parts: [board, { id: 'r1', type: 'resistor', props: { ohms: 1000 } }], wires: [{ from: 'r1.a', to: `board.${from}` }, { from: 'r1.b', to: 'board.2' }] }); return c.model === model ? c.solve() : null; };
  boards.set(uno.name, uno); board.props = { model: uno.name };
  try {
    let r = volts('5V', uno); assert.equal(r.pins[2].level, 1); assert.ok(Math.abs(r.pins[2].mv - 5000) < 20); assert.deepEqual(r.faults, []);
    r = volts('GND', uno); assert.equal(r.pins[2].level, 0);
    const c = new Circuit({ parts: [board], wires: [] }); c.setPin(9, { mode: 3, output: 1 }); assert.ok(Math.abs(c.solve().pins[9].mv - 5000) < 20); c.setPin(9, { mode: 5 }); assert.ok(c.solve().pins[9].mv > 4900);
  } finally { boards.delete(uno.name); }
});

test('Arduino Nano ESP32: the numbers of the sketch are not the numbers of the GPIOs', () => {
  // The pin map of the maker, in the order of the numbers: https://docs.arduino.cc/hardware/nano-esp32/
  const map = 'D0 44 D1 43 D2 5 D3 6 D4 7 D5 8 D6 9 D7 10 D8 17 D9 18 D10 21 D11 38 D12 47 D13 48 LED_RED 46 LED_GREEN 0 LED_BLUE 45 A0 1 A1 2 A2 3 A3 4 A4 11 A5 12 A6 13 A7 14'.match(/\S+ \d+/g).map(s => s.split(' '));
  map.forEach(([name, gpio], number) => {
    assert.deepEqual([nano.names[name], behind(number, nano), numberOf(+gpio, nano)], [+gpio, +gpio, number], name); assert.deepEqual([byGpio.names[name], behind(+gpio, byGpio), numberOf(+gpio, byGpio)], [+gpio, +gpio, +gpio], name);
    if (name in nano.gpio) for (const b of [nano, byGpio]) assert.deepEqual([pinName(name, b), pinName(`GPIO ${gpio}`, b)], [name, name]);
    if (name in nano.gpio) assert.deepEqual([pinName(number, nano), pinName(String(gpio), byGpio)], [name, name]);
  });
  assert.equal(map.length, nano.numbers.length); assert.equal(behind(map.length, nano), -1);
  assert.deepEqual(['GPIO 7 has', 'GPIO 48 has', 'GPIO 46 has', 'GPIO 45 has', 'Call pinMode(4, OUTPUT)', 'Call pinMode(14, OUTPUT)'].map(t => named(t, nano)), ['D4 (GPIO 7) has', 'D13 (GPIO 48) has', 'LED_RED (B0, GPIO 46) has', 'LED_BLUE (GPIO 45) has', 'Call pinMode(D4, OUTPUT)', 'Call pinMode(LED_RED, OUTPUT)']);
  assert.deepEqual(['Call pinMode(7, OUTPUT)', 'Call pinMode(46, OUTPUT)'].map(t => named(t, byGpio)), ['Call pinMode(D4, OUTPUT)', 'Call pinMode(LED_RED, OUTPUT)']);
  assert.deepEqual([[s3, 'pinMode(21, OUTPUT)'], [s3, 'pinMode(5, OUTPUT)'], [mini, 'pinMode(8, OUTPUT)'], [boards.get(usual), 'pinMode(2, OUTPUT)']].map(([b, t]) => named(t, b)), ['pinMode(LED_BUILTIN, OUTPUT)', 'pinMode(D4, OUTPUT)', 'pinMode(8, OUTPUT)', 'pinMode(2, OUTPUT)']);
  assert.match(numberingOf(nano), /not the GPIO: 5 is D5, and A0 to A7 are 17 to 24\.$/); assert.match(numberingOf(byGpio), /is a GPIO now: 5 is D2, and D5 is 8\.$/); assert.ok(factsOf(nano).includes(numberingOf(nano)) && factsOf(byGpio).includes(numberingOf(byGpio)));
  for (const b of boards.values()) if (b !== nano) assert.equal(numberingOf(b), '', b.name);
  assert.deepEqual([nano, byGpio].map(b => fqbnOf(b).split(':').slice(2).join(' ')), ['nano_nora USBMode=hwcdc', 'nano_nora USBMode=hwcdc,PinNumbers=byGPIONumber']);
  const bad = props => tidy({ parts: [{ id: 'board', type: 'board', props }], wires: [] }).bad.join(' ');
  assert.equal(bad({ model: nano.name, numbering: numberings[1] }), ''); assert.match(bad({ numbering: numberings[1] }), /"numbering" is only for these boards: Arduino Nano ESP32\./); assert.match(bad({ model: nano.name, numbering: 'GPIO' }), /"numbering" cannot be "GPIO"\. It can be: By Arduino pin \(default\), By GPIO number \(legacy\)/);
  // The wires stay, but a number in the sketch means another pin. Names, comments, texts and other numbers do not count.
  const lamp = { parts: [{ id: 'board', type: 'board' }], wires: [{ from: 'led1.anode', to: 'board.D5' }, { from: 'pot1.sig', to: 'board.A0' }, { from: 'led1.cathode', to: 'board.GND.1' }] }, instead = (code, from = nano, to = byGpio) => numbersInstead(lamp, from, to, code).split('write its name: ')[1] ?? '';
  assert.deepEqual(['const int LED = 5;', 'int x = analogRead(17);', '#define LED 5\nDHT dht(17, DHT22);', 'pinMode(D5, OUTPUT); analogRead(A0);', '// pin 5\nSerial.println("5");', 'delay(5);'].map(code => instead(code)), ['D5 instead of 5.', 'A0 instead of 17.', 'D5 instead of 5 and A0 instead of 17.', '', '', '']);
  assert.equal(instead('servo.attach(8);', byGpio, nano), 'D5 instead of 8.');
  // With another board, a setting that it does not have goes away.
  const old = { parts: [{ id: 'board', type: 'board', x: 0, y: 0, props: { model: nano.name, numbering: numberings[1], scheme: 'With SPIFFS partition (advanced)' } }], wires: [] };
  assert.deepEqual(changeBoard(old, s3.name).circuit.parts[0].props, { model: s3.name }); assert.equal(changeBoard(old, usual).circuit.parts[0].props, undefined);
});
test('a library that wants the GPIO, on a board with numbers of its own: the page says what to choose', () => {
  const say = (board, name, version = '1.0', code = '') => knownTroubles([{ name, version }], { 'sketch.ino': code }, board).map(w => w.text).join(' ');
  assert.match(say(nano, 'Adafruit NeoPixel', '1.16.0'), /^Adafruit NeoPixel 1\.16\.0 cannot be built for a real Arduino Nano ESP32 with the usual setting\. Choose the Pin Numbering "By GPIO number \(legacy\)", and write names in the sketch: D4 and not 4\.$/);
  for (const [name, version, next] of [['OneWire', '2.3.8', '2.3.9'], ['ESP32Servo', '6.0.0', '6.0.1'], ['Adafruit NeoPixel', '1.16.0', '1.16.1']]) { assert.match(say(nano, name, version), /Choose the Pin Numbering "By GPIO/); for (const [b, v] of [[byGpio, version], [s3, version], [nano, next]]) assert.equal(say(b, name, v), '', `${name} ${v} on the ${b.name}`); }
  const tft = (board, version = '2.5.43') => say(board, 'TFT_eSPI', version, '#define USE_FSPI_PORT\n#define TFT_MISO D12');
  assert.match(tft(nano), /^TFT_eSPI 2\.5\.43 mixes the numbers of the pins with the GPIOs, so the display shows nothing on a real Arduino Nano ESP32\. Choose the Pin Numbering "By GPIO/); for (const now of [tft(byGpio), tft(s3), tft(nano, '2.5.44')]) assert.equal(now, '');
  const write = code => say(nano, 'Wire', '3.3.7', code);
  assert.match(write('shiftOut(D2, D3, MSBFIRST, 1);'), /^shiftOut\(\) wants the GPIO, and not the number of the pin\./); assert.match(write('int x = shiftIn(D2, D3, MSBFIRST);'), /^shiftIn\(\) wants/);
  assert.equal(write('shiftOut(digitalPinToGPIONumber(D2), digitalPinToGPIONumber(D3), MSBFIRST, 1);'), ''); assert.equal(write('// shiftOut(D2, D3, MSBFIRST, 1);'), ''); assert.equal(say(byGpio, 'Wire', '3.3.7', 'shiftOut(D2, D3, MSBFIRST, 1);'), '');
});

// The same numbers stand in two places: a sketch and its libraries ask sdkconfig.h, and everything else asks chips.mjs.
for (const [id, chip] of Object.entries(chips)) if (!chip.core) test(`${chip.name}: sdkconfig.h and chips.mjs say the same`, { skip: !compiler && 'no compiler' }, () => {
  const text = String(execFileSync(compiler.cxx, ['-E', '-dM', '-x', 'c++', ...(id === 'esp32' ? [] : [`-DCONFIG_IDF_TARGET_${id.toUpperCase()}=1`]), join(root, 'runtime', 'include', 'sdkconfig.h')], { windowsHide: true, maxBuffer: 1 << 24, stdio: ['ignore', 'pipe', 'ignore'] }));
  const all = new Map([...text.matchAll(/^#define (\w+)(?: (.*))?$/gm)].map(m => [m[1], m[2].trim()])), has = name => all.has(name), value = name => all.get(all.get(name)) ?? all.get(name), number = name => Number(value(name).replace(/U?L*$/, ''));
  const mask = pins => range(pins).reduce((sum, n) => sum | 1n << BigInt(n), 0n), big = name => BigInt(value(name).replace(/U?L*$/, '')), outputs = range(chip.gpio).filter(n => !range(chip.readOnly).includes(n)).join(' ');
  assert.equal(value('CONFIG_IDF_TARGET'), `"${id}"`); assert.ok(has(`CONFIG_IDF_TARGET_${id.toUpperCase()}`)); assert.ok(has(`CONFIG_IDF_TARGET_ARCH_${chip.arch.toUpperCase()}`));
  assert.deepEqual([number('SOC_CPU_CORES_NUM'), number('CONFIG_ESP_DEFAULT_CPU_FREQ_MHZ'), number('SOC_UART_NUM'), number('SOC_I2C_NUM'), number('SOC_TIMER_GROUP_TOTAL_TIMERS')], [chip.cores, chip.mhz[0], chip.uart.length, chip.i2c, chip.timers]);
  assert.equal(has('CONFIG_FREERTOS_UNICORE'), chip.cores === 1); assert.equal(number('CONFIG_ARDUINO_RUNNING_CORE'), chip.cores - 1);
  assert.equal(big('SOC_GPIO_VALID_GPIO_MASK'), mask(chip.gpio)); assert.equal(big('SOC_GPIO_VALID_OUTPUT_GPIO_MASK'), mask(outputs)); assert.ok(number('SOC_GPIO_PIN_COUNT') > range(chip.gpio).at(-1));
  assert.equal(number('SOC_LEDC_CHANNEL_NUM') * (has('SOC_LEDC_SUPPORT_HS_MODE') ? 2 : 1), chip.ledc[0]); if (has('SOC_LEDC_TIMER_BIT_WIDTH')) assert.equal(number('SOC_LEDC_TIMER_BIT_WIDTH'), chip.ledc[1]);
  if (has('SOC_RMT_TX_CANDIDATES_PER_GROUP')) assert.equal(number('SOC_RMT_TX_CANDIDATES_PER_GROUP'), chip.rmt);
  assert.equal(has('SOC_PCNT_SUPPORTED') ? number('SOC_PCNT_UNITS_PER_GROUP') : 0, chip.counters);
  assert.deepEqual([has('SOC_PM_SUPPORT_EXT0_WAKEUP'), has('SOC_PM_SUPPORT_EXT1_WAKEUP'), has('SOC_GPIO_SUPPORT_DEEPSLEEP_WAKEUP'), has('SOC_PM_SUPPORT_TOUCH_SENSOR_WAKEUP')], [chip.wake.ext0, chip.wake.ext1, chip.wake.gpio, chip.wake.touch].map(Boolean));
  assert.deepEqual([has('SOC_DAC_SUPPORTED'), has('SOC_BT_CLASSIC_SUPPORTED'), has('SOC_USB_SERIAL_JTAG_SUPPORTED')], [!!chip.dac, chip.classic, !!chip.usb]);
  if (chip.touch) assert.equal(number('SOC_TOUCH_SENSOR_NUM'), range(chip.touch).length); else assert.ok(!has('SOC_TOUCH_SENSOR_NUM'));
});

const examples = readdirSync(join(root, 'examples')).filter(name => existsSync(join(root, 'examples', name, 'circuit.json'))).map(name => [name, JSON.parse(readFileSync(join(root, 'examples', name, 'circuit.json')))]);
/** Which pins of the parts hang together? Without the wires of the power pins: there a board has one pin where another has two. */
const groups = json => {
  const c = new Circuit(json), all = new Map(), power = new Set([...c.model.grounds, ...c.model.plus3, ...c.model.plus5].map(pin => c.node.get(`${c.board.id}.${pin}`)));
  for (const [end, n] of c.node) { const p = c.byId.get(end.split('.')[0]); if (p !== c.board && !p.carried && !power.has(n)) all.set(n, [...(all.get(n) || []), end]); }
  return [...all.values()].map(g => g.sort().join(' ')).sort();
};
for (const model of boards.keys()) test(`every example gets the board ${model}`, () => {
  for (const [name, circuit] of examples) {
    const before = JSON.stringify(circuit), r = changeBoard(circuit, model), words = changeInWords(r);
    assert.equal(JSON.stringify(circuit), before, 'the old circuit must stay as it was');
    assert.deepEqual(tidy(r.circuit).bad, [], name); assert.equal(new Circuit(r.circuit).model.name, model);
    assert.equal(r.circuit.wires.length + r.lost.length, circuit.wires.length, name);
    if (!r.lost.length) assert.deepEqual(groups(r.circuit), groups(circuit), `${name}: other pins hang together now`);
    assert.ok(!/undefined|null/.test(words) && words.includes('found no free pin') === r.lost.length > 0 && words.includes('In the sketch, write') === r.write.length > 0, `${name}: ${words}`);
    if (model === boardOf(circuit.parts.find(p => p.type === 'board')).name) assert.deepEqual([r.write, r.lost, r.circuit.parts], [[], [], circuit.parts], name);
    assert.equal(changeBoard(r.circuit, usual).lost.length, 0, `${name}: the way back`);   // the DevKit V1 has the most pins
  }
});
test('another board: the buses go to the usual pins, and an analog input stays one', () => {
  const wires = pairs => ({ parts: [{ id: 'board', type: 'board', x: 0, y: 0 }, { id: 'oled1', type: 'oled' }, { id: 'pot1', type: 'potentiometer' }, { id: 'sd1', type: 'sd' }, { id: 'gps1', type: 'gps' }], wires: pairs.map(([from, to]) => ({ from, to: `board.${to}` })) });
  const at = (r, end) => r.circuit.wires.find(w => w.from === end)?.to.slice(6), old = wires([['oled1.sda', 'D21'], ['oled1.scl', 'D22'], ['pot1.sig', 'D34'], ['sd1.sck', 'D18'], ['sd1.miso', 'D19'], ['sd1.mosi', 'D23'], ['gps1.tx', 'RX2']]);
  for (const b of [c3, s3, c6]) {
    const r = changeBoard(old, b.name);
    assert.deepEqual(['oled1.sda', 'oled1.scl', 'sd1.sck', 'sd1.miso', 'sd1.mosi', 'gps1.tx'].map(e => gpioOf(at(r, e), b)), ['SDA', 'SCL', 'SCK', 'MISO', 'MOSI', 'RX'].map(n => b.names[n]), b.name);
    assert.ok(range(b.chip.adc1).includes(gpioOf(at(r, 'pot1.sig'), b)), `${b.name}: the slider needs an analog pin`);
    assert.match(changeInWords(r), /^The XIAO ESP32\w+ has other pins\. In the sketch, write D\d+ instead of /);
  }
  assert.throws(() => changeBoard(old, 'XIAO'), /There is no board "XIAO". The boards are: ESP32 DevKit V1, .*, XIAO ESP32C6\.$/);
  // Without a USB serial port, the first serial port belongs to the Serial Monitor. Another device gets the pins of the second one, as Serial1.begin(9600) takes them.
  for (const b of [devkitC, devkitS3, devkitC3, devkitC6]) {
    const r = changeBoard(old, b.name);
    assert.deepEqual(['oled1.sda', 'oled1.scl', 'sd1.sck', 'sd1.miso', 'sd1.mosi', 'gps1.tx'].map(e => gpioOf(at(r, e), b)), [...['SDA', 'SCL', 'SCK', 'MISO', 'MOSI'].map(n => b.names[n]), b === devkitC ? 16 : b.chip.uart[1][0]], b.name);
  }
});
test('another board: the pins of a bus are only named when the sketch has their numbers', () => {
  const tft = { parts: [{ id: 'board', type: 'board', x: 0, y: 0 }, { id: 'tft1', type: 'tft' }, { id: 'oled1', type: 'oled' }], wires: [['tft1.cs', 'D5'], ['tft1.reset', 'D4'], ['tft1.dc', 'D2'], ['tft1.mosi', 'D23'], ['tft1.sck', 'D18'], ['oled1.sda', 'D21'], ['oled1.scl', 'D22']].map(([from, to]) => ({ from, to: `board.${to}` })) };
  const r = changeBoard(tft, c3.name), say = (code, result = r) => changeInWords(result, code);
  assert.equal(say('Adafruit_ILI9341 tft(5, 2, 4);   // SCK 18, MOSI 23\nvoid loop() { delay(23); int x = 21 + 18; }'), '');
  assert.equal(say('#define TFT_MOSI 23\n#define TFT_SCLK 18\n'), 'The XIAO ESP32C3 has other pins. In the sketch, write D10 instead of 23 and D8 instead of 18.');
  assert.equal(say('void setup() {\n  Wire.begin(21, 22);\n'), 'The XIAO ESP32C3 has other pins. In the sketch, write D4 instead of 21 and D5 instead of 22.');
  assert.equal(say('U8G2_SSD1306_128X64_NONAME_F_HW_I2C u8g2(U8G2_R0, U8X8_PIN_NONE, 22, 21);').split('write ')[1], 'D4 instead of 21 and D5 instead of 22.');
  const back = changeBoard(r.circuit, usual);
  assert.match(say('SPI.begin(D8, D9, D10);', back), /18 instead of D8/); assert.match(say('SPI.begin(D8, D9, D10);', back), /23 instead of D10/); assert.doesNotMatch(say('SPI.begin();', back), /D10/);
});
for (const from of boards.values()) test(`from ${from.name} to every other board: each part gets a pin that can do its work, and the page says what to write`, () => {
  for (const [name, example] of examples) for (const to of boards.values()) {
    const old = changeBoard(example, from.name).circuit, { circuit, write, lost } = changeBoard(old, to.name), next = new Map(write), c = new Circuit(circuit), where = `${name} from ${from.name} to ${to.name}`;
    const touch = range(to.chip.touch), gpiosAt = (p, pin) => c.gpioAt.get(c.node.get(`${p.id}.${pin}`)) || [];
    for (const p of circuit.parts) {
      for (const pin of parts[p.type].analog || []) for (const n of gpiosAt(p, pin)) assert.ok(range(to.chip.adc1).includes(n), `${where}: ${p.id}.${pin} cannot be measured at GPIO ${n}`);
      if (p.type === 'touch' && touch.length) for (const n of gpiosAt(p, 'pad')) assert.ok(touch.includes(n), `${where}: GPIO ${n} does not feel a finger`);
    }
    // A wire may only be lost when the new board has too few pins, too few that can measure a voltage, or none for a bus that the libraries take.
    const before = new Circuit(old), pins = [...new Set(old.wires.flatMap(w => [w.from, w.to]).filter(e => e.startsWith('board.')).map(e => e.slice(6)))].filter(pin => typeof from.gpio[pin] === 'number'), lights = [to.trio?.red, to.trio?.green, to.trio?.blue], printed = [...new Set(Object.keys(to.pins).filter(k => to.pins[k].kind === 'gpio' && !to.pins[k].hidden).map(k => to.gpio[k]))].filter(n => !lights.includes(n) && !to.uses?.[n] && (to.usb || !to.chip.uart[0].includes(n)));
    const measured = pins.filter(pin => old.parts.some(p => (parts[p.type].analog || []).some(a => before.node.get(`${p.id}.${a}`) === before.node.get(`board.${pin}`))));
    const reads = b => n => range(b.chip.readOnly).includes(n), inputs = pins.filter(pin => measured.includes(pin) || reads(from)(from.gpio[pin])), noBus = ['SCK', 'MISO', 'MOSI'].some(n => !pinOf(to.names[n], to) && pins.some(pin => from.gpio[pin] === from.names[n]));
    if (!noBus && pins.length <= printed.length && pins.length - inputs.length <= printed.filter(n => !reads(to)(n)).length && measured.length <= printed.filter(n => range(to.chip.adc1).includes(n)).length) assert.deepEqual(lost, [], where);
    for (const p of circuit.parts) if (p.type === 'led' || (parts[p.type].listens || []).length) for (const pin of p.type === 'led' ? ['anode'] : parts[p.type].listens) for (const n of gpiosAt(p, pin)) assert.ok(!reads(to)(n) || reads(from)(before.gpioAt.get(before.node.get(`${p.id}.${pin}`))?.[0]), `${where}: GPIO ${n} can only read, but ${p.id}.${pin} listens`);
    // SPI.begin() takes its three pins, also when a display has no wire for MISO. So nothing else may be there while other pins are free.
    const spi = ['SCK', 'MISO', 'MOSI'], ofBus = (b, n) => spi.some(k => b.names[k] === n), room = printed.filter(n => !ofBus(to, n)), rest = pins.filter(pin => !ofBus(from, from.gpio[pin]));
    const others = (map, b) => spi.flatMap(k => map.parts.flatMap(p => p.type === 'board' || p.carried ? [] : Object.keys(pinsOf(p)).filter(pin => !/^(sck|miso|mosi|tclk|tdin|tdo|clk|din|dout)$/.test(pin) && map.node.get(`${p.id}.${pin}`) === map.nodeOf(b.names[k])).map(pin => `${p.id}.${pin}`)));
    if (circuit.parts.some(p => (parts[p.type].spi || ['sd', 'max7219'].includes(p.type)) && (gpiosAt(p, 'sck').concat(gpiosAt(p, 'clk'))).includes(to.names.SCK)) && !others(before, from).length && rest.length <= room.length && measured.length <= room.filter(n => range(to.chip.adc1).includes(n)).length)
      assert.deepEqual(others(c, to), [], `${where}: SPI.begin() takes this pin`);
    if (from !== to && !to.usb) for (const n of to.chip.uart[0]) assert.ok(!(c.gpioAt.get(c.nodeOf(n)) && circuit.wires.some(w => [w.from, w.to].includes(`board.${pinOf(n, to)}`))), `${where}: GPIO ${n} belongs to the Serial Monitor`);
    // The sketch has a number on the DevKit V1 and a name on the small boards. With the new words, it must find the pin where the wire is now.
    const other = w => w.from.startsWith('board.') ? [w.from.slice(6), w.to] : [w.to.slice(6), w.from], own = w => /^board\./.test(w.from) !== /^board\./.test(w.to), isBus = pin => ['SDA', 'SCL', 'SCK', 'MISO', 'MOSI'].some(n => (from.better?.[n] ?? from.names[n]) === from.gpio[pin]);
    for (const w of old.wires.filter(own)) {
      const [pin, end] = other(w), now = circuit.wires.filter(own).map(other).find(([, e]) => e === end)?.[0];
      if (now === undefined || typeof from.gpio[pin] !== 'number' || isBus(pin)) continue;
      const word = wordFor(pin, from), said = next.get(word) ?? word;
      assert.equal(/^\d/.test(said) ? behind(+said, to) : to.names[said] ?? to.gpio[said], to.gpio[now], `${where}: ${end} is at ${now} now, but the sketch says ${said}`);
      if (to.numbered) assert.ok(/^\d+$/.test(said) || said in to.names, `${where}: the ${to.name} has no name ${said}`);
    }
  }
});

test('another board: the new ways of the wires hide nothing, and no wire lies on another one', () => {
  const [low, high] = [Math.min, Math.max];
  for (const [name, old] of examples) for (const { name: model } of boards.values()) {
    const { circuit, lost } = changeBoard(old, model, true), where = `${name} with the ${model}`, was = old.wires.filter(w => !lost.includes(w)), own = circuit.wires.filter(w => [w.from, w.to].some(e => e.startsWith('board.')));
    const all = circuit.parts.map(p => { const q = create(p), [w, h] = sizeOf(q); return { id: q.id, x0: q.x, y0: q.y, x1: q.x + w, y1: q.y + h, pins: pinsOf(q) }; }), at = end => { const [id, ...pin] = end.split('.'), b = all.find(q => q.id === id), q = b.pins[pin.join('.')]; return [b.x0 + q.x, b.y0 + q.y]; };
    const [board, ...others] = [...all].sort((a, b) => (b.id === 'board') - (a.id === 'board')); for (const b of others) assert.ok(b.x1 <= board.x0 || b.x0 >= board.x1 || b.y1 <= board.y0 || b.y0 >= board.y1, `${where}: ${b.id} is under the board`);
    const ways = own.map(w => {
      const had = was[circuit.wires.indexOf(w)].via?.length, points = [at(w.from), ...(w.via || []), at(w.to)];
      if (!w.via) assert.ok(!hides(circuit, w), `${where}: ${w.from} to ${w.to} goes over a part`);
      if (!had && w.via) assert.ok(hides(circuit, { from: w.from, to: w.to }), `${where}: ${w.from} to ${w.to} was a curve, and nothing is in its way`);
      return { ends: [w.from, w.to], lines: w.via ? points.slice(1).map((q, i) => [low(points[i][0], q[0]), low(points[i][1], q[1]), high(points[i][0], q[0]), high(points[i][1], q[1])]) : [] };
    });
    for (const { ends, lines } of ways) lines.forEach(([x0, y0, x1, y1], i) => {
      assert.ok(low(x1 - x0, y1 - y0) <= 1, `${where}: ${ends.join(' to ')} is not straight`);
      for (const b of all) if (!(i === 0 && ends[0].startsWith(`${b.id}.`)) && !(i === lines.length - 1 && ends[1].startsWith(`${b.id}.`))) assert.ok(x1 <= b.x0 + 1 || x0 >= b.x1 - 1 || y1 <= b.y0 + 1 || y0 >= b.y1 - 1, `${where}: ${ends.join(' to ')} goes over ${b.id}`);
    });
    ways.forEach((v, i) => ways.slice(0, i).filter(w => !w.ends.some(e => v.ends.includes(e))).forEach(w => { for (const a of v.lines) for (const b of w.lines) for (const k of [0, 1]) {   // 0: both upright, 1: both flat
      const upright = l => l[2 + k] - l[k] <= 1, along = low(a[3 - k], b[3 - k]) - high(a[1 - k], b[1 - k]);
      if (upright(a) && upright(b) && Math.abs(a[k] - b[k]) < 5) assert.ok(along < 12, `${where}: ${v.ends.join(' to ')} lies on ${w.ends.join(' to ')}`);
    } }));
  }
});

test('a part that has grown gets room: its neighbors move away, all of one side together, and only when they must', () => {
  const at = (id, x, y, type = 'led') => ({ id, type, x, y }), yellow = { model: 'Cheap Yellow Display (ESP32-2432S028R)' }, [w, h] = sizeOf(create({ id: 'board', type: 'board' })), was = { x: 0, y: 0, w, h };
  const circuit = (props, ...parts) => ({ parts: [{ id: 'board', type: 'board', x: 0, y: 0, props }, ...parts], wires: [{ from: 'near.anode', to: 'far.anode', via: [[w + 60, 300], [w + 400, 300]] }, { from: 'near.cathode', to: 'left.cathode', via: [[w + 60, 900], [-90, 900]] }] });
  const parts = [at('near', w + 30, 50), at('far', w + 400, 50), at('left', -300, 0), at('above', 100, -400)], small = circuit({}, ...parts), before = JSON.stringify(small);
  const same = makeRoom(small, 'board', was); assert.deepEqual([same.parts, same.wires, same.again], [small.parts, small.wires, []]);
  const big = circuit(yellow, ...parts), r = makeRoom(big, 'board', was), x = id => r.parts.find(p => p.id === id).x, [w1] = sizeOf(create(big.parts[0]));
  assert.equal(JSON.stringify(circuit({}, ...parts)), before); assert.ok(x('near') >= w1 + 100); assert.equal(x('far') - x('near'), 370); assert.deepEqual([x('left'), x('above')], [-300, 100]);
  assert.deepEqual(r.wires[0].via, [[x('near') + 30, 300], [x('far'), 300]]);   // both ends went the same way, so the corners do, too
  assert.deepEqual([r.wires[1].via, r.again], [undefined, [r.wires[1]]]);   // one end stayed: this wire needs a new way
});

// The sketches of the internet are for the first ESP32. On other chips, the message must say what to do.
const wrong = [
  [c3, 'digitalWrite(LED_BUILTIN, HIGH);', /has no LED for the sketch\. Connect one with a pin/], [c3, 'dacWrite(25, 100);', /has no real analog outputs\. Use analogWrite\(\)/], [c3, 'touchRead(T0);', /The ESP32-C3 has no touch pins/],
  [c3, 'Serial2.begin(9600);', /has no Serial2\. For another device use Serial1\.begin\(9600, SERIAL_8N1, D7, D6\)/], [s3, 'Serial.begin(9600, SERIAL_8N1, 16, 17);', /Serial is the USB socket\. It has no pins/],
  [c3, 'esp_sleep_enable_ext0_wakeup(GPIO_NUM_3, 0);', /The ESP32-C3 cannot do that\. Write esp_deep_sleep_enable_gpio_wakeup\(1ULL << D1/], [c6, 'esp_sleep_enable_ext0_wakeup(GPIO_NUM_3, 0);', /The ESP32-C6 cannot do that\. Write esp_sleep_enable_ext1_wakeup\(1ULL << D1/],
  [c3, 'esp_sleep_enable_ext1_wakeup(1ULL << 3, ESP_EXT1_WAKEUP_ANY_HIGH);', /The ESP32-C3 cannot do that/], [c3, 'Wire1.begin();', /has only one I2C bus: Wire/, '#include <Wire.h>\n'],
  [s3, 'SPIClass other(VSPI);', /Write FSPI, or use SPI/, '#include <SPI.h>\n'], [c6, 'pinMode(D12, OUTPUT);', /The XIAO ESP32C6 has these pins: D0 to D10\. Analog: A0, A1, A2/], [boards.get(usual), 'pinMode(D4, OUTPUT);', /names of pins are from another board/],
  [devkitC, 'digitalWrite(LED_BUILTIN, HIGH);', /has no LED for the sketch\. Connect one with a pin and use its number, for example 4/], [devkitC3, 'Serial2.begin(9600);', /has no Serial2\. For another device use Serial1\.begin\(9600, SERIAL_8N1, 18, 19\)/],
  [mini, 'Serial.begin(9600, SERIAL_8N1, 4, 5);', /Serial is the USB socket\. .*Serial1\.begin\(9600, SERIAL_8N1, 20, 21\)/], [mini, 'pinMode(D4, OUTPUT);', /names of pins are from another board\. For the ESP32 write the number of the GPIO/],
  [devkitC6, 'esp_sleep_enable_ext0_wakeup(GPIO_NUM_3, 0);', /The ESP32-C6 cannot do that\. Write esp_sleep_enable_ext1_wakeup\(1ULL << 2,/],
  [nano, 'touchRead(T0);', /The Arduino Nano ESP32 has no names like T0 for touch pins\. Write touchRead\(A0\) for example\. The other pins for it: A0 to A7 or D2 to D7/], [nano, 'rgbLedWrite(RGB_BUILTIN, 9, 0, 0);', /RGB_BUILTIN/], [nano, 'pinMode(D14, OUTPUT);', /has these pins: D0 to D13\. Analog: A0/],
  [nano, 'Lamp().digitalWrite(1);', /digitalWrite.*Pin Numbering "By GPIO number \(legacy\)"/, 'struct Lamp { void digitalWrite(int on) {} };\n'], [s3, 'digitalWrite(LED_RED, LOW);', /LED_RED/], [boards.get(usual), 'digitalWrite(LED_RED, LOW);', /LED_RED/]
];
test('wrong for this board: the message says what to write instead', { skip: !compiler && 'no compiler' }, async () => {
  await Promise.all(wrong.map(async ([b, line, says, top = ''], i) => {
    const r = await build({ 'sketch.ino': `${top}void setup() {\n  ${line}\n}\nvoid loop() {}\n` }, join(folder, String(i)), undefined, { model: b.name });
    assert.ok(!r.ok, `${b.name}: ${line} compiles, but it must not`); assert.match(r.errors.map(e => e.text).join('\n'), says, `${b.name}: ${line}`);
  }));
});

test('a library that does not work on a real board with this chip: the page says it, and what repairs it', () => {
  const say = (name, version, board, setup = '') => knownTroubles([{ name: 'Wire', version: '3.3.7' }, { name, version }], { 'sketch.ino': 'void setup() {}', 'tft_setup.h': setup }, board).map(w => w.text).join(' ');
  assert.match(say('OneWire', '2.3.8', c6), /^OneWire 2\.3\.8 does not know the ESP32-C6\. The Arduino IDE cannot make a program/); assert.match(say('OneWire', '2.3.7', c6), /^OneWire 2\.3\.7/);
  for (const b of [c3, s3, boards.get(usual)]) assert.equal(say('OneWire', '2.3.8', b), '');
  for (const next of ['2.3.9', '2.4', '3.0.0']) assert.equal(say('OneWire', next, c6), '', `nobody has tried version ${next}`);
  assert.match(say('TFT_eSPI', '2.5.43', s3), /two more lines.*#define USE_FSPI_PORT and #define TFT_MISO D9$/); assert.match(say('TFT_eSPI', '2.5.43', s3, '#define USE_FSPI_PORT\n'), /two more lines/);
  assert.equal(say('TFT_eSPI', '2.5.43', s3, '#define USE_FSPI_PORT\n#define TFT_MISO D9\n'), ''); assert.match(say('TFT_eSPI', '2.5.43', s3, '// #define USE_FSPI_PORT\n#define TFT_MISO D9\n'), /two more lines/);
  assert.match(say('TFT_eSPI', '2.5.43', devkitS3), /#define TFT_MISO 13$/);
  assert.match(say('TFT_eSPI', '2.5.43', c3), /four more lines.*docs\/BOARDS\.md/); assert.equal(say('TFT_eSPI', '2.5.43', c3, '#include <soc/soc.h>\n#undef REG_SPI_BASE\n#define REG_SPI_BASE(i) DR_REG_SPI2_BASE\n#define TFT_MISO D9'), ''); assert.match(say('TFT_eSPI', '2.5.43', c6), /does not know the ESP32-C6.*Adafruit ILI9341/);
  // The words of the compiler of the Arduino IDE get the same explanations, each one only once.
  const errors = explainAll([4, 5].map(line => ({ file: 'sketch.ino', line, text: "'BluetoothSerial' does not name a type" })), { 'sketch.ino': '' }, c3);
  assert.match(errors[0].text, /The ESP32-C3 has only Bluetooth LE/); assert.doesNotMatch(errors[1].text, /only Bluetooth LE/);
  // GCC guesses another name. The explanation belongs to the name in the sketch, not to the guess.
  // Clang, GCC 13 and GCC 15 have different words and quotation marks for the same mistake.
  for (const text of ['too few arguments provided to function-like macro invocation', 'macro "digitalWrite" requires 2 arguments, but only 1 given', "macro 'digitalWrite' requires 2 arguments, but only 1 given"])
    assert.match(explainAll([{ file: 'sketch.ino', line: 1, text }], { 'sketch.ino': 'Lamp().digitalWrite(1);' }, nano)[0].text, /By GPIO number \(legacy\)/, text);
  const [guess] = explainAll([{ file: 'sketch.ino', line: 1, text: "'D4' was not declared in this scope; did you mean 'T4'?" }], { 'sketch.ino': '' }, boards.get(usual)); assert.match(guess.text, /did you mean 'T4'\?\. These names of pins/); assert.doesNotMatch(guess.text, /touch/);
  // A library that does not know the chip has errors inside of itself. Nobody can repair them in the sketch, so only the sentence about the library stays.
  const inside = readErrors('/a b/libraries/OneWire/util/OneWire_direct_gpio.h:174:5: error: no viable overloaded\nC:\\A\\libraries\\DHT\\DHT.h:3:1: error: another library\nsketch.ino:2:1: error: my own mistake\n', 'OneWire.cpp'), texts = b => explainAll(inside, {}, b, knownTroubles([{ name: 'OneWire', version: '2.3.8' }], {}, b)).map(e => e.text);
  assert.deepEqual(texts(c6).slice(1), ['another library', 'my own mistake']); assert.match(texts(c6)[0], /Choose another board, for example the XIAO ESP32C3\.$/); assert.equal(texts(c3).length, 3);
});

test('a sketch that runs stops when the board changes, and it is built for the new one', { skip: !compiler && 'no compiler' }, async () => {
  const s = new Session('boards-change', 'boards-change'), files = { 'sketch.ino': 'void setup() { Serial.begin(115200); Serial.println(ESP.getChipModel()); }\nvoid loop() { delay(10); }\n' }, circuit = model => ({ parts: [{ id: 'board', type: 'board', props: { model } }], wires: [] });
  const said = async text => { for (let i = 0; !s.log.includes(text); i++) { assert.ok(i < 200, `"${text}" did not come: ${s.log}`); await new Promise(r => setTimeout(r, 20)); } };
  try {
    s.on('event', e => { if (e.type === 'serial') s.log += e.text; }); s.log = '';
    s.setCircuit(circuit('XIAO ESP32C3')); assert.ok((await s.run(files)).ok); await said('ESP32-C3');
    s.setCircuit({ ...circuit('XIAO ESP32C3'), wires: [] }); assert.equal(s.status, 'running', 'the same board goes on');
    s.setCircuit(circuit('XIAO ESP32C6')); assert.equal(s.status, 'stopped'); assert.match(s.hints.at(-1), /^The board is now the XIAO ESP32C6\. Press Start/);
    await s.restart(); assert.equal(s.status, 'stopped', 'there is no program for the new board yet');
    assert.ok((await s.run(files)).ok); await said('ESP32-C6');
    s.stop(); s.setCircuit(circuit('Board of the future')); assert.match(s.hints.at(-1), /has no board "Board of the future"\. It shows the ESP32 DevKit V1/);
  } finally { s.close(); }
});
test('real hardware mode refuses a board whose chip it does not have', async () => {
  const s = new Session('boards-real', 'boards-real'), { chip, name } = c6, { real } = chip;
  chip.real = false;   // as for a chip that is new here
  try {
    s.real = true; s.setCircuit({ parts: [{ id: 'board', type: 'board', props: { model: name } }], wires: [] });
    const r = await s.run({ 'sketch.ino': 'void setup() {}\nvoid loop() {}\n' });
    assert.ok(!r.ok); assert.match(r.errors[0].text, new RegExp(`does not have the chip of the ${name} yet`));
  } finally { chip.real = real; s.close(); }
});
test('USB Mode: only the ESP32-S3 has it, and real hardware mode gets the same choice', () => {
  const [jtag, otg] = usbModes, as = (model, usb) => boardOf({ props: { model, ...(usb && { usb }) } }), keys = '#include "USBHIDKeyboard.h"\n', plain = 'void setup() {}\n';
  for (const b of boards.values()) assert.equal(usbModeOf(b) !== undefined, b.chipId === 'esp32s3', b.name);
  assert.equal(usbModeOf(s3), jtag); assert.equal(usbModeOf(nano), otg);
  assert.equal(usbModeOf(as(s3.name, otg)), otg); assert.equal(usbModeOf(as(nano.name, jtag)), jtag); assert.equal(as(s3.name, jtag), s3); assert.equal(as(c3.name, otg), c3);
  assert.match(fqbnOf(as(s3.name, otg)), /USBMode=default/); assert.doesNotMatch(fqbnOf(s3), /USBMode=default/); assert.match(fqbnOf(as(nano.name, jtag)), /USBMode=hwcdc/);
  // The Arduino Nano ESP32 without a choice: only a sketch that needs TinyUSB gets it. The first texts of a sketch would be lost with it.
  assert.match(fqbnOf(builtAs(nano, undefined, plain)), /USBMode=hwcdc/); assert.match(fqbnOf(builtAs(nano, undefined, keys)), /USBMode=default/); assert.match(fqbnOf(builtAs(as(nano.name, otg), otg, plain)), /USBMode=default/);
  const circuit = (model, usb) => ({ parts: [{ id: 'board', type: 'board', x: 0, y: 0, props: { model, usb } }], wires: [] });
  assert.equal(changeBoard(circuit(s3.name, otg), devkitS3.name).circuit.parts[0].props.usb, otg, 'it stays on another board with this chip');
  assert.equal(changeBoard(circuit(s3.name, otg), c3.name).circuit.parts[0].props.usb, undefined, 'and is gone on a chip without it');
});

test('the room for files belongs to the Partition Scheme', () => {
  const of = (b, scheme) => { const { bytes, fat } = filesOf(b, scheme); return `${fat ? 'FFat' : 'LittleFS'} ${bytes}`; }, big = 'Default 4MB with ffat (1.2MB APP/1.5MB FATFS)';
  assert.deepEqual([of(boards.get(usual)), of(c3, big), of(s3), of(nano), of(nano, 'With SPIFFS partition (advanced)'), of(nano, big)], ['LittleFS 1441792', 'FFat 1388544', 'LittleFS 1572864', 'FFat 9711616', 'LittleFS 9830400', 'FFat 9711616']);   // a scheme of another board counts as no choice
  for (const b of boards.values()) assert.equal(!!Object.keys(schemesOf(b)).length, !['avr', 'ra4m1'].includes(b.chip.arch), b.name);
  for (const b of boards.values()) for (const scheme of Object.keys(schemesOf(b))) { const { bytes, fat } = filesOf(b, scheme); assert.equal(fat, /fat/i.test(scheme), scheme); assert.ok(bytes ? bytes < b.flash * 1048576 || schemesOf(b)[scheme][2] : /No FS/i.test(scheme), `${b.name}: ${scheme}`); }
});
test('a board has only its own Partition Schemes', () => {
  const said = (model, scheme) => tidy({ parts: [{ id: 'board', type: 'board', props: { ...(model ? { model } : {}), scheme } }], wires: [] }).bad.join('\n');
  for (const b of boards.values()) for (const scheme of everyScheme) {
    const text = said(b.name === usual ? '' : b.name, scheme);
    if (Object.hasOwn(schemesOf(b), scheme)) assert.equal(text, ''); else assert.ok(text.startsWith(['avr', 'ra4m1'].includes(b.chip.arch) ? `board: the ${b.name} has no Partition Scheme.` : `board: the ${b.name} has no ${schemeWord(b)} "${scheme}". It can be: ${Object.keys(schemesOf(b))[0]}`), text);
  }
  assert.match(said('XIAO ESP32C3', 'Big'), /"scheme" cannot be "Big"/); assert.match(said('XIAO', everyScheme[0]), /"model" cannot be "XIAO"/);
});

/** The names in the menu of the Arduino IDE, where they are not the same as the short name for arduino-cli. */
const inIde = { uno: 'Arduino UNO', nano: 'Arduino Nano', 'esp32doit-devkit-v1': 'DOIT ESP32 DEVKIT V1', nano_nora: 'Arduino Nano ESP32', nologo_esp32c3_super_mini: 'Nologo ESP32C3 Super Mini', esp32: 'ESP32 Dev Module', esp32s3: 'ESP32S3 Dev Module', esp32c3: 'ESP32C3 Dev Module', esp32c6: 'ESP32C6 Dev Module', jczn_2432s028r: 'ESP32-2432S028R CYD', rpipico: 'Raspberry Pi Pico', rpipicow: 'Raspberry Pi Pico W', rpipico2: 'Raspberry Pi Pico 2', rpipico2w: 'Raspberry Pi Pico 2W', unor4wifi: 'Arduino UNO R4 WiFi', minima: 'Arduino UNO R4 Minima', nanor4: 'Arduino Nano R4' };
test('docs/BOARDS.md says the same as the data', () => {
  const text = readFileSync(join(root, 'docs', 'BOARDS.md'), 'utf8'), rows = text.split('\n').filter(l => l.startsWith('| ')).map(l => l.split('|').slice(1, -1).map(c => c.trim()));
  for (const b of boards.values()) {
    const row = rows.find(r => r[0] === `**${b.name}**, ${Object.values(b.pins).filter(p => !p.hidden).length} pins`); assert.ok(row, b.name);
    assert.deepEqual(row.slice(1), [`${b.chip.name}, ${b.chip.cores} core${b.chip.cores > 1 ? 's' : ''}`, `${b.chip.mhz[0]} MHz`, b.flash >= 1 ? `${b.flash} MB` : `${(b.flash || 1 / 32) * 1024} KB`, b.chip.arch === 'rp2' ? `${b.wireless ? 'At the Wi-Fi chip' : `GP${b.led.gpio}`}, on at HIGH` : b.chip.core && b.trio ? `Pin ${b.led.gpio}, on at HIGH. Three more for red, green and blue, on at LOW` : b.chip.core ? `${wordFor(pinOf(b.led.gpio, b), b) === pinOf(b.led.gpio, b) ? 'Pin ' : ''}${pinOf(b.led.gpio, b)}, on at HIGH` : b.trio && b.led ? 'D13, on at HIGH. Three more for red, green and blue, on at LOW' : b.trio ? `GPIO ${b.trio.red} red, ${b.trio.green} green, ${b.trio.blue} blue, on at LOW` : b.rgb ? `GPIO ${b.rgb.gpio}, every color` : b.led ? `GPIO ${b.led.gpio}, on at ${b.led.on ? 'HIGH' : 'LOW'}` : 'None', b.chip.core ? 'Always' : b.chip.real ? 'Yes' : 'Not yet'], b.name);
    assert.ok(rows.some(r => r[1] === (inIde[b.arduino] || b.arduino)), `${b.name} in the Arduino IDE`);
  }
  // The Uno and the Nano have a table of their own.
  const avr = ['Arduino Uno R3', 'Arduino Nano'].map(n => boards.get(n)), pinsOfAvr = pick => avr.map(b => range(pick(b)).map(n => pinOf(n, b)).join(', '));
  for (const [name, pick] of [['PWM', b => b.chip.pwm], ['Interrupts', b => b.chip.interrupts]]) assert.deepEqual(rows.find(r => r[0] === name).slice(1), pinsOfAvr(pick), name);
  assert.deepEqual(rows.find(r => r[0] === 'SPI: SCK, MISO, MOSI, SS' && r.length === 3).slice(1), avr.map(b => ['SCK', 'MISO', 'MOSI', 'SS'].map(k => pinOf(b.names[k], b)).join(', ')));
  // The boards with numbers: one column for boards with the same pins.
  const inWords = pins => { const all = [...new Set(range(pins))].filter(n => n >= 0).sort((a, z) => a - z), out = []; for (let i = 0, j; i < all.length; i = j + 1) { for (j = i; all[j + 1] === all[j] + 1;) j++; out.push(...(j - i > 1 ? [`${all[i]} to ${all[j]}`] : all.slice(i, j + 1))); } return out.join(', ') || 'None'; };
  const numbered = [[boards.get(usual), devkitC], [devkitS3, boards.get('ESP32-S3-DevKitC-1 v1.1')], [devkitC3, mini], [devkitC6]], cells = name => rows.find(r => r[0] === name && r.length === 5)?.slice(1), of = names => b => names.split(' ').map(n => b.names[n]).join(', ');
  for (const [name, say] of [['I2C: SDA, SCL', of('SDA SCL')], ['SPI: SCK, MISO, MOSI, SS', of('SCK MISO MOSI SS')], ['TX, RX', of('TX RX')], ['`Serial1` without a choice: RX, TX', b => b.chip.uart[1].join(', ')], ['Analog', b => inWords(b.chip.adc1)],
    ['Analog, but not while Wi-Fi is on', b => inWords(b.chip.adc2?.why === 'wifi' ? b.chip.adc2.pins : '')], ['Touch', b => inWords(b.chip.touch)], ['Wakes up from deep sleep', b => inWords(b.chip.wake.ext0 || b.chip.wake.gpio)], ['Button BOOT', b => `${b.boot}`], ['The chip reads them when it starts', b => inWords(`${b.boot} ${b.chip.start}`)]])
    for (const [i, list] of numbered.entries()) for (const b of list) assert.equal(cells(name)?.[i], say(b), `${name}: ${b.name}`);
  assert.deepEqual(cells('Belong to the memory'), numbered.map(list => inWords(Object.entries(list.at(-1).pins).filter(([, p]) => p.kind === 'memory').map(([n]) => list.at(-1).gpio[n]).join(' '))));
  const does = (b, n) => [`GPIO ${n}`, range(b.chip.adc1).includes(n) && 'analog', range(b.chip.touch).includes(n) && 'touch'].filter(Boolean).join(', '), columns = [c3, s3, c6];
  for (let i = 0; i <= 10; i++) assert.deepEqual(rows.find(r => r[0] === `D${i}`)?.slice(2), columns.map(b => does(b, b.names[`D${i}`])), `D${i}`);
  for (const [pin, name] of [['D4', 'SDA'], ['D5', 'SCL'], ['D6', 'TX'], ['D7', 'RX'], ['D8', 'SCK'], ['D9', 'MISO'], ['D10', 'MOSI']]) { assert.equal(rows.find(r => r[0] === pin)[1], name); for (const b of columns) assert.equal(b.names[name], b.names[pin], `${b.name}: ${name}`); }
  // The Nano has a table of its own: every pin with its GPIO, its second work, and what it can do.
  const gpioOf = name => nano.gpio[name], can = n => [range(nano.chip.adc1).includes(n) && 'analog', range(nano.chip.adc2.pins).includes(n) && 'analog without Wi-Fi', range(nano.chip.touch).includes(n) && 'touch'].filter(Boolean).join(', '), table = rows.filter(r => r.length === 4 && /^GPIO \d+$/.test(r[1]) && !/^\*/.test(r[0]) && nano.pins[r[0].replace('RX0', 'D0').replace('TX1', 'D1')]);
  assert.deepEqual(table.map(r => [r[0], r[1], r[3]]).sort(), Object.entries(nano.pins).filter(([name, p]) => !p.hidden && gpioOf(name) !== null).map(([name]) => [{ D0: 'RX0', D1: 'TX1' }[name] || name, `GPIO ${gpioOf(name)}`, can(gpioOf(name))]).sort());
  for (const [pin, name] of [['D13', 'SCK'], ['D12', 'MISO'], ['D11', 'MOSI'], ['D10', 'SS'], ['A4', 'SDA'], ['A5', 'SCL']]) { assert.ok(table.find(r => r[0] === pin)[2].startsWith(name), pin); assert.equal(numberOf(nano.names[name], nano), numberOf(nano.names[pin], nano), name); }
  const yes = how => ['esp32', 'esp32c3', 'esp32s3', 'esp32c6'].map(id => chips[id].wake[how] ? 'Yes' : 'No');
  for (const [how, name] of [['ext0', '`esp_sleep_enable_ext0_wakeup`'], ['ext1', '`esp_sleep_enable_ext1_wakeup`'], ['gpio', '`esp_deep_sleep_enable_gpio_wakeup`'], ['touch', 'By touch']]) assert.deepEqual(rows.find(r => r[0] === name)?.slice(1), yes(how), name);
  const wake = b => { const all = range(b.chip.wake.gpio || b.chip.wake.ext1), ok = Object.keys(b.names).filter(n => /^D\d+$/.test(n) && all.includes(b.names[n])).map(n => +n.slice(1)); return ok; };
  assert.deepEqual([wake(c3), wake(s3), wake(c6)], [[0, 1, 2, 3], [0, 1, 2, 3, 4, 5, 8, 9, 10], [0, 1, 2]], 'the line about waking up');
});
