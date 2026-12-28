// The boards: the data in parts/boards, the settings that the compiler gets, and another board for a circuit that is there already.
// What a sketch sees on each board is in test/sketches/boards and boards-sleep.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { changeBoard, changeInWords } from '../parts/boards/change.mjs';
import { chips, range } from '../parts/boards/chips.mjs';
import { boardOf, boards, factsOf, gpioOf, named, pinOf, pinsInWords, usual } from '../parts/boards/index.mjs';
import { build, compiler, root } from '../server/build.mjs';
import { Circuit } from '../server/circuit.mjs';
import { tidy } from '../server/projects.mjs';
import { Session } from '../server/session.mjs';

const folder = mkdtempSync(join(tmpdir(), 'simulator-boards-')), c3 = boards.get('XIAO ESP32C3'), s3 = boards.get('XIAO ESP32S3'), c6 = boards.get('XIAO ESP32C6');
after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));

for (const b of boards.values()) test(`${b.name}: its pins fit its chip and its picture`, () => {
  const { chip } = b, all = range(chip.gpio), flash = range(chip.flash), shown = Object.entries(b.pins).filter(([, p]) => !p.hidden), numbers = shown.map(([name]) => b.gpio[name]).filter(n => n !== null);
  for (const [name, n] of [...Object.entries(b.gpio), ...Object.entries(b.names)]) if (n !== null) assert.ok(all.includes(n) && !flash.includes(n), `${name} is GPIO ${n}`);
  assert.equal(new Set(numbers).size, numbers.length, 'two pins have the same GPIO');
  for (const [name, p] of shown) assert.ok(p.x > 0 && p.x < b.size[0] && p.y > 0 && p.y < b.size[1], `${name} is outside of the picture`);
  for (const [name] of shown) if (name in b.names) assert.equal(b.names[name], b.gpio[name], `${name} in a sketch is another pin than ${name} on the board`);
  assert.ok(b.grounds.length && b.plus3.length && b.plus5.length && b.printed.has(b.boot) && (!b.led || b.printed.has(b.led.gpio)));
  for (const part of b.carries || []) for (const pin of Object.values(part.pins)) assert.ok(pin in b.pins, pin);
  assert.ok(factsOf(b).every(f => /^[A-Za-z].*\.$/.test(f) && !/undefined|null|NaN/.test(f)), factsOf(b).join('\n'));
  assert.ok(!/undefined|NaN/.test(b.draw()));
});

test('names of pins: numbers for the DevKit, printed names for the others', () => {
  const devkit = boards.get(usual);
  assert.equal(boardOf({ props: {} }), devkit); assert.equal(boardOf(undefined), devkit);
  assert.deepEqual([gpioOf('D4', devkit), gpioOf('D4', c3), pinOf(6, c3), pinOf(21, s3), pinOf(12, c3)], [4, 6, 'D4', undefined, undefined]);
  assert.equal(named('GPIO 6 has a short circuit', c3), 'D4 (GPIO 6) has a short circuit'); assert.equal(named('SDA (GPIO 6) is LOW', c3), 'SDA (D4, GPIO 6) is LOW');
  assert.equal(named('GPIO 4 has a short circuit', devkit), 'GPIO 4 has a short circuit'); assert.equal(named('GPIO 12 is free', c3), 'GPIO 12 is free');
  assert.equal(pinsInWords('0 2 4 12-15', devkit), 'GPIO 0, 2, 4 or 12 to 15'); assert.equal(pinsInWords('0-4', c3), 'D0 to D2'); assert.equal(pinsInWords('2 4 21', c3), 'D0, D2 or D6'); assert.equal(pinsInWords('12', c3), 'another pin');
});

// The same numbers stand in two places: a sketch and its libraries ask sdkconfig.h, and everything else asks chips.mjs.
for (const [id, chip] of Object.entries(chips)) test(`${chip.name}: sdkconfig.h and chips.mjs say the same`, { skip: !compiler && 'no compiler' }, () => {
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
  assert.throws(() => changeBoard(old, 'XIAO'), /There is no board "XIAO". The boards are: ESP32 DevKit V1, XIAO ESP32C3/);
});

// The sketches of the internet are for the first ESP32. On other chips, the message must say what to do.
const wrong = [
  [c3, 'digitalWrite(LED_BUILTIN, HIGH);', /has no LED for the sketch\. Connect one with a pin/], [c3, 'dacWrite(25, 100);', /has no real analog outputs\. Use analogWrite\(\)/], [c3, 'touchRead(T0);', /The ESP32-C3 has no touch pins/],
  [c3, 'Serial2.begin(9600);', /has no Serial2\. For another device use Serial1\.begin\(9600, SERIAL_8N1, D7, D6\)/], [s3, 'Serial.begin(9600, SERIAL_8N1, 16, 17);', /Serial is the USB socket\. It has no pins/],
  [c3, 'esp_sleep_enable_ext0_wakeup(GPIO_NUM_3, 0);', /The ESP32-C3 cannot do that\. Write esp_deep_sleep_enable_gpio_wakeup\(1ULL << D1/], [c6, 'esp_sleep_enable_ext0_wakeup(GPIO_NUM_3, 0);', /The ESP32-C6 cannot do that\. Write esp_sleep_enable_ext1_wakeup\(1ULL << D1/],
  [c3, 'esp_sleep_enable_ext1_wakeup(1ULL << 3, ESP_EXT1_WAKEUP_ANY_HIGH);', /The ESP32-C3 cannot do that/], [c3, 'Wire1.begin();', /has only one I2C bus: Wire/, '#include <Wire.h>\n'],
  [s3, 'SPIClass other(VSPI);', /Write FSPI, or use SPI/, '#include <SPI.h>\n'], [c6, 'pinMode(D12, OUTPUT);', /The XIAO ESP32C6 has these pins: D0 to D10\. Analog: A0, A1, A2/], [boards.get(usual), 'pinMode(D4, OUTPUT);', /names of pins are from another board/]
];
test('wrong for this board: the message says what to write instead', { skip: !compiler && 'no compiler' }, async () => {
  await Promise.all(wrong.map(async ([b, line, says, top = ''], i) => {
    const r = await build({ 'sketch.ino': `${top}void setup() {\n  ${line}\n}\nvoid loop() {}\n` }, join(folder, String(i)), undefined, { model: b.name });
    assert.ok(!r.ok, `${b.name}: ${line} compiles, but it must not`); assert.match(r.errors.map(e => e.text).join('\n'), says, `${b.name}: ${line}`);
  }));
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
  const s = new Session('boards-real', 'boards-real'), b = [...boards.values()].find(b => !b.chip.real);
  if (!b) return s.close();
  s.real = true; s.setCircuit({ parts: [{ id: 'board', type: 'board', props: { model: b.name } }], wires: [] });
  const r = await s.run({ 'sketch.ino': 'void setup() {}\nvoid loop() {}\n' }); s.close();
  assert.ok(!r.ok); assert.match(r.errors[0].text, new RegExp(`does not have the chip of the ${b.name} yet`));
});

test('docs/BOARDS.md says the same as the data', () => {
  const text = readFileSync(join(root, 'docs', 'BOARDS.md'), 'utf8'), rows = text.split('\n').filter(l => l.startsWith('| ')).map(l => l.split('|').slice(1, -1).map(c => c.trim()));
  for (const b of boards.values()) {
    const row = rows.find(r => r[0].startsWith(`**${b.name}**`)); assert.ok(row, b.name);
    assert.deepEqual(row.slice(1), [`${b.chip.name}, ${b.chip.cores} core${b.chip.cores > 1 ? 's' : ''}`, `${b.chip.mhz[0]} MHz`, `${b.flash} MB`, b.led ? `GPIO ${b.led.gpio}, on at ${b.led.on ? 'HIGH' : 'LOW'}` : 'None', b.chip.real ? 'Yes' : 'Not yet'], b.name);
    assert.ok(rows.some(r => r[1] === b.arduino || (b.name === usual && r[1] === 'DOIT ESP32 DEVKIT V1')), `${b.name} in the Arduino IDE`);
  }
  const does = (b, n) => [`GPIO ${n}`, range(b.chip.adc1).includes(n) && 'analog', range(b.chip.touch).includes(n) && 'touch'].filter(Boolean).join(', '), columns = [c3, s3, c6];
  for (let i = 0; i <= 10; i++) assert.deepEqual(rows.find(r => r[0] === `D${i}`)?.slice(2), columns.map(b => does(b, b.names[`D${i}`])), `D${i}`);
  for (const [pin, name] of [['D4', 'SDA'], ['D5', 'SCL'], ['D6', 'TX'], ['D7', 'RX'], ['D8', 'SCK'], ['D9', 'MISO'], ['D10', 'MOSI']]) { assert.equal(rows.find(r => r[0] === pin)[1], name); for (const b of columns) assert.equal(b.names[name], b.names[pin], `${b.name}: ${name}`); }
  const yes = how => ['esp32', 'esp32c3', 'esp32s3', 'esp32c6'].map(id => chips[id].wake[how] ? 'Yes' : 'No');
  for (const [how, name] of [['ext0', '`esp_sleep_enable_ext0_wakeup`'], ['ext1', '`esp_sleep_enable_ext1_wakeup`'], ['gpio', '`esp_deep_sleep_enable_gpio_wakeup`'], ['touch', 'By touch']]) assert.deepEqual(rows.find(r => r[0] === name)?.slice(1), yes(how), name);
  const wake = b => { const all = range(b.chip.wake.gpio || b.chip.wake.ext1), ok = Object.keys(b.names).filter(n => /^D\d+$/.test(n) && all.includes(b.names[n])).map(n => +n.slice(1)); return ok; };
  assert.deepEqual([wake(c3), wake(s3), wake(c6)], [[0, 1, 2, 3], [0, 1, 2, 3, 4, 5, 8, 9, 10], [0, 1, 2]], 'the line about waking up');
});
