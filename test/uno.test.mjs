// The Arduino Uno R3 and the Nano: what is different from the ESP32 family. The emulated chip itself is in atmega.test.mjs, and the examples 103 to 110 run on it.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { changeBoard, changeInWords } from '../parts/boards/change.mjs';
import { boards, factsOf, hasRadio, onlyReal, usual } from '../parts/boards/index.mjs';
import { careful, explainForOthers, foreign } from '../server/explain-others.mjs';
import { libraryFolders } from '../server/build.mjs';
import { explainAll } from '../server/explain.mjs';
import { writeZip } from '../server/zip.mjs';
import { buildFirmware, tooBigForAvr } from '../server/real/firmware.mjs';
import { find, known, state } from '../server/real/install.mjs';
import { runTest } from '../server/steps.mjs';

const root = fileURLToPath(new URL('..', import.meta.url)), folder = mkdtempSync(join(tmpdir(), 'uno-')), uno = boards.get('Arduino Uno R3'), nano = boards.get('Arduino Nano'), sum = data => createHash('sha256').update(data).digest('hex');
after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));

test('these boards have one way to run, and no radio', () => {
  assert.deepEqual([...boards.values()].filter(onlyReal).map(b => b.name), ['Arduino Uno R3', 'Arduino Nano', 'Arduino Uno R4 WiFi', 'Arduino Uno R4 Minima', 'Arduino Nano R4', 'Raspberry Pi Pico', 'Raspberry Pi Pico W', 'Raspberry Pi Pico 2', 'Raspberry Pi Pico 2 W']);
  for (const b of boards.values()) assert.equal(hasRadio(b), !onlyReal(b), b.name);
  assert.ok(known.includes('atmega328p'));
  for (const b of [uno, nano]) { const facts = factsOf(b).join('\n'); assert.match(facts, /HIGH is 5 V/); assert.match(facts, /attachInterrupt: (pin 2 or 3|D2 or D3)\./); }
  assert.match(factsOf(nano).join('\n'), /only the number of a pin: 4 for D4/);
});

test('a sketch for the ESP32 gets a clear answer', () => {
  const say = (text, line = '') => explainForOthers(text, uno, line);
  for (const [text, answer, line] of [
    ['WiFi.h: No such file or directory', /has no Wi-Fi.*ESP32/], ['fatal error: BluetoothSerial.h: No such file or directory', /has no Bluetooth/], ['Preferences.h: No such file or directory', /EEPROM\.put/], ['ESP32Servo.h: No such file or directory', /#include <Servo\.h>/],
    ['LittleFS.h: No such file or directory', /no room for files/], ['vector: No such file or directory', /no std::vector/], ['driver/gpio.h: No such file or directory', /belongs to the ESP32/], ['DHT.h: No such file or directory', /^$/],
    ["'Serial2' was not declared in this scope; did you mean 'Serial'?", /only one serial port.*SoftwareSerial/], ["'class HardwareSerial' has no member named 'printf'; did you mean 'print'?", /Serial\.print\("Value: "\)/], ["'ledcAttach' was not declared in this scope", /analogWrite\(pin, value\).*3, 5, 6 or 9 to 11/],
    ["'touchRead' was not declared in this scope", /no touch pins/], ["'D4' was not declared in this scope", /only the number: 4, and not D4/], ["'xTaskCreate' was not declared in this scope", /millis\(\)/], ["'ESP' was not declared in this scope", /wdt_enable/], ["'dacWrite' was not declared in this scope", /PWM/],
    ["expected initializer before 'pressed'", /Leave the word out/, 'void IRAM_ATTR pressed() {'], ["expected initializer before 'pressed'", /^$/, 'void pressed() {'], ["expected ';' before 'pinMode'", /^$/], ["'string' is not a member of 'std'", /Use String or char/], ["deducing from brace-enclosed initializer list requires #include <initializer_list>", /const int pins\[\]/], ["'esp_deep_sleep_start' was not declared in this scope", /belongs to the ESP32/]
  ]) assert.match(say(text, line), answer, text);
  assert.match(explainAll([{ file: 'a.ino', line: 1, text: "'Serial2' was not declared in this scope" }], { 'a.ino': 'Serial2.begin(9600);' }, uno)[0].text, /SoftwareSerial/);
  assert.match(explainForOthers('WiFi.h: No such file or directory', nano), /The Arduino Nano has no Wi-Fi/);
});

test('files of the ESP32 come first, before strange errors out of another library with the same name', () => {
  assert.deepEqual(foreign({ 'a.ino': '// #include <WiFi.h>\n#include <Wire.h>\n#include <WiFi.h>\n#include <HTTPClient.h>\n#include <Preferences.h>' }, uno).map(e => [e.line, e.text.split(':')[0]]), [[3, 'WiFi.h'], [5, 'Preferences.h']]);
  assert.deepEqual(foreign({ 'a.ino': '#ifdef ESP32\n#include <WiFi.h>\n#endif\n#include "WiFi.h"', 'WiFi.h': '' }, uno), []);
});

test('what the compiler does not say: pins without PWM or interrupt, and 4095', () => {
  const code = '#define LED 4\nconst int KEY = 8, OTHER = 3;\nconst byte KNOB = A0;\nvoid setup() { attachInterrupt(digitalPinToInterrupt(7), f, FALLING); }\nvoid loop() { analogWrite(LED, map(analogRead(KNOB), 0, 4095, 0, 255)); analogWrite(9, 3); analogWrite(A1, 3); }';
  const said = careful({ 'a.ino': code }, uno);
  assert.deepEqual(said.map(w => w.line).sort(), [4, 5, 5, 5]);
  assert.match(said.map(w => w.text).join('\n'), /Pin 4 of the Arduino Uno R3 cannot do PWM/); assert.match(said.map(w => w.text).join('\n'), /A1 of the Arduino Uno R3 cannot do PWM/); assert.match(said.map(w => w.text).join('\n'), /nothing at pin 7/); assert.match(said.map(w => w.text).join('\n'), /Write 1023/);
  assert.deepEqual(careful({ 'a.ino': 'void setup() { attachInterrupt(digitalPinToInterrupt(2), f, FALLING); } void loop() { analogWrite(5, analogRead(A0) / 4); /* 4095 */ }' }, uno), []);
});

test('too big: the program and the variables are two different things', () => {
  const said = (program, variables) => tooBigForAvr('', `Sketch uses ${program} bytes (99%) of program storage space. Maximum is 32256 bytes.\nGlobal variables use ${variables} bytes (68%) of dynamic memory, leaving ${2048 - variables} bytes for local variables. Maximum is 2048 bytes.\n`, uno);
  assert.equal(said(30000, 1407), '');
  assert.match(said(32500, 1407), /^The sketch is too big for the Arduino Uno R3: it has 32500 bytes, and there is room for 32256 bytes\./);
  assert.match(said(30000, 2100), /^The variables of the sketch need 2100 bytes, and the Arduino Uno R3 has only 2048 bytes/);
});
test('from an ESP32 to the Uno and back: the wires, the numbers in the sketch, and no Wi-Fi', () => {
  const old = { parts: [{ id: 'board', type: 'board' }, { id: 'led1', type: 'led', x: 900, y: 0 }, { id: 'lcd1', type: 'lcd', x: 900, y: 300 }], wires: [{ from: 'led1.anode', to: 'board.D4' }, { from: 'led1.cathode', to: 'board.GND.1' }, { from: 'lcd1.sda', to: 'board.D21' }, { from: 'lcd1.scl', to: 'board.D22' }, { from: 'lcd1.vcc', to: 'board.VIN' }, { from: 'lcd1.gnd', to: 'board.GND.1' }] };
  const there = changeBoard(old, uno.name), to = at => there.circuit.wires.find(w => w.from === at).to;
  assert.equal(there.lost.length, 0); assert.deepEqual([to('lcd1.sda'), to('lcd1.scl'), to('lcd1.vcc')], ['board.A4', 'board.A5', 'board.5V']);
  assert.match(changeInWords(there, '#include <WiFi.h>\nvoid setup() {}'), /^The Arduino Uno R3 has no Wi-Fi, and this sketch needs it\. So it cannot run on this board\./);
  const knob = changeBoard({ parts: [{ id: 'board', type: 'board', x: 330, y: 60 }, { id: 'pot1', type: 'potentiometer', x: 0, y: 0 }], wires: [{ from: 'pot1.sig', to: 'board.D34' }, { from: 'pot1.vcc', to: 'board.3V3' }, { from: 'pot1.gnd', to: 'board.GND.1' }] }, uno.name);
  assert.match(changeInWords(knob), /analogRead\(\) measures up to 5 V here\. Slider \(potentiometer\): move the wire from 3V3 to 5V, or the number stays under 676\./); assert.doesNotMatch(changeInWords(changeBoard(knob.circuit, usual)), /move the wire/);
  assert.match(changeInWords(there, '#include <BLEDevice.h>'), /no Bluetooth/); assert.doesNotMatch(changeInWords(there, 'void setup() {}'), /Wi-Fi|Bluetooth/);
  const back = changeBoard(there.circuit, usual), home = at => back.circuit.wires.find(w => w.from === at).to;
  assert.equal(back.lost.length, 0); assert.deepEqual([home('lcd1.sda'), home('lcd1.scl'), home('lcd1.vcc')], ['board.D21', 'board.D22', 'board.VIN']);
});

test('the list of downloads has these packages for every computer', () => {
  const { avr, rp2040 } = JSON.parse(readFileSync(join(root, 'server/real/downloads.json')));
  for (const piece of [avr, ...avr.tools, rp2040, ...rp2040.tools]) for (const system of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64', 'win32-x64']) {
    const f = piece.files[system] || piece.files.all;
    assert.match(f.url, /^https?:\/\/(downloads\.arduino\.cc|github\.com\/earlephilhower)\//); assert.match(f.sha256, /^[\da-f]{64}$/); assert.ok(f.size > 0 && f.url.endsWith(f.name), f.name);
  }
});

// The real arduino-cli and our installer, with tiny files from a server on this computer instead of the real ones, as in real.test.mjs.
for (const [key, id, owner, from, own = 'arduino', also, alsoId] of [['avr', 'atmega328p', 'arduino', /arduino\.cc/], ['rp2040', 'rp2350', 'rp2040', /github\.com\/earlephilhower/], ['renesas_uno', 'ra4m1', 'arduino', /arduino\.cc/, 'arduino-r4', 'avr', 'atmega328p']]) test(`a computer without the package for the ${boards.values().find(b => b.chipId === id).name}: it comes as a whole, and no emulated ESP32 comes with it`, async t => {
  const { cli } = await find();
  if (!cli) return t.skip('there is no arduino-cli on this computer');
  const at = join(folder, `installer-${key}`), engine = join(at, 'engine'), list = JSON.parse(readFileSync(join(root, 'server/real/downloads.json'))), files = new Map(), loaded = [];
  for (const f of ['server', 'parts', 'package.json']) cpSync(join(root, f), join(at, f), { recursive: true });
  const small = (piece, data) => { for (const f of Object.values(piece.files)) { files.set(f.name, data); Object.assign(f, { size: data.length, sha256: sum(data) }); } };
  for (const key_ of [key, also].filter(Boolean)) { small(list[key_], writeZip({ [`${key_}/platform.txt`]: `name=${key_}\nversion=${list[key_].version}\n`, [`${key_}/boards.txt`]: 'uno.name=Arduino Uno\n' }));
  for (const p of list[key_].tools) small(p, writeZip({ [`${p.name}/tool.txt`]: p.name })); }
  mkdirSync(engine, { recursive: true }); writeFileSync(join(at, 'server/real/downloads.json'), JSON.stringify(list));
  const server = createServer((req, res) => { const name = decodeURIComponent(req.url.slice(1)); if (!files.has(name)) { res.statusCode = 404; return res.end(); } loaded.push(name); res.end(files.get(name)); });
  await new Promise(done => server.listen(0, '127.0.0.1', done)); t.after(() => server.close());
  const env = { ...process.env, SIMULATOR_ENGINE: engine, SIMULATOR_DOWNLOADS: `http://127.0.0.1:${server.address().port}/`, ARDUINO_DIRECTORIES_DATA: join(at, 'no-ide'), ARDUINO_CLI: cli };
  const code = `const { install, state } = await import(${JSON.stringify(pathToFileURL(join(at, 'server/real/install.mjs')).href)}); const before = await state('${id}'); await install('${id}'); const now = await state('${id}'); let two = []; if ('${alsoId || ''}') { await install('${alsoId || ''}'); two = [(await state('${alsoId || ''}')).ready, (await state('${id}')).ready]; } console.log(JSON.stringify([before, now, two]));`;
  const [before, now, two] = JSON.parse(await new Promise((done, failed) => execFile(process.execPath, ['--input-type=module', '-e', code], { env }, (e, out) => e ? failed(e) : done(out))));
  assert.equal(before.ready, false); assert.deepEqual(before.pieces.map(p => [p.id, !!p.have]), [['package', false], ['cli', true], ['chip', true]]);
  const [piece] = before.pieces; assert.ok(piece.size > 0); assert.match(piece.from, from); assert.match(piece.license, /GPL/);
  assert.equal(now.ready, true);
  assert.deepEqual(readdirSync(join(engine, own, 'packages')), [owner]); assert.deepEqual(readdirSync(join(engine, own, `packages/${owner}/tools`)).sort(), list[key].tools.map(p => p.name).sort());
  // The packages for the Uno R3 and for the Uno R4 have the same owner. Both stay, because each one has a folder of its own.
  if (also) { assert.deepEqual(two, [true, true]); assert.deepEqual([own, 'arduino'].map(f => readdirSync(join(engine, f, 'packages/arduino/hardware'))), [[key], [also]]); loaded.splice(1 + list[key].tools.length); }
  assert.equal(loaded.length, 1 + list[key].tools.length); assert.deepEqual(readdirSync(engine).filter(f => f.endsWith('.wasm')), []);
});

const ready = (await state('atmega328p')).ready, skip = ready ? false : 'the package arduino:avr is not on this computer';
let count = 0;
/** Runs a sketch on a board, as an example with its test.json does. */
async function play(steps, code, model = uno.name, parts = [], wires = []) {
  const r = await runTest({ id: `uno-test-${++count}-${process.pid}`, name: 'uno-test', project: { name: 'uno-test', files: { 'uno-test.ino': code }, circuit: { parts: [{ id: 'board', type: 'board', props: { model } }, ...parts], wires } }, test: { steps }, fresh: true, made: list => { for (const b of list) { b.patience = 3; b.s.setBaud(9600); } } });
  assert.ok(r.ok, `${r.error}\n${JSON.stringify(r.errors || '')}`);
}
test('a library that is not there: its name, and what the button "Install" needs', { skip }, async () => {
  const of = header => buildFirmware({ 'sketch.ino': `#include <${header}>\nvoid setup() {}\nvoid loop() {}\n` }, join(folder, header), () => {}, { model: uno.name, place: join(folder, `${header}-place`) });
  const r = await of('NobodyHasThis.h'); assert.equal(r.ok, false);
  assert.deepEqual([r.errors.length, r.errors[0].header, r.errors[0].line, r.missingLibraries], [1, 'NobodyHasThis.h', 1, ['NobodyHasThis.h']]); assert.match(r.errors[0].text, /^"NobodyHasThis\.h" was not found\. Look for its library in the tab "Libraries"/);
});
test('sketches for the same board share one core, also when they start at the same moment, and a stopped build does not disturb the next ones', { skip }, async () => {
  const all = join(folder, 'cores'), file = f => JSON.stringify(pathToFileURL(join(root, 'server/real', f)).href), start = `
    import { readdirSync, writeFileSync } from 'node:fs';
    import { join } from 'node:path';
    import { buildFirmware } from ${file('firmware.mjs')};
    import { built } from ${file('install.mjs')};
    const cores = place => readdirSync(join(built, place), { recursive: true }).filter(f => f.endsWith('core.a')).map(f => join(built, place, f));
    const build = async (name, model, version, limit) => {
      const r = await buildFirmware({ 'sketch.ino': 'void setup() { Serial.begin(9600); } void loop() { Serial.println(millis()); } // ' + version }, join(${JSON.stringify(all)}, name), () => {}, { model, place: join(${JSON.stringify(all)}, name + '-place'), limit });
      return r.ok || r.errors[0].text;
    };`;
  // A program of its own with an empty cache, because nothing may be compiled yet.
  const run = async code => JSON.parse(await new Promise((done, failed) => execFile(process.execPath, ['--input-type=module', '-e', `${start}\nconsole.log(JSON.stringify(${code}));`], { env: { ...process.env, SIMULATOR_CACHE: join(folder, 'cache') } }, (e, out) => e ? failed(e) : done(out))));
  assert.deepEqual(await run(`[await Promise.all([build('a', '${uno.name}', 1), ...['b', 'c', 'd'].map(n => build(n, '${nano.name}', 1))]), cores('sketches').length, cores('cores').length]`), [[true, true, true, true], 2, 2]);   // one core for the Uno, and one for the three sketches on the Nano
  // arduino-cli was stopped while it packed the core: the file is there, and most of it is missing.
  const [said] = await run(`[await build('b', '${nano.name}', 2, 1), [...cores('sketches'), ...cores('cores')].forEach(f => writeFileSync(f, '!<arch>' + String.fromCharCode(10)))]`);
  assert.match(said, /^The compiler needed more than 0 minutes, so it was stopped\. Press Start again/);
  assert.deepEqual(await run(`[await build('b', '${nano.name}', 2), await build('c', '${nano.name}', 2)]`), [true, true]);
});
test('a sketch on the chip: 16 bits, the EEPROM over a reset, the Serial Monitor in both directions, and the watchdog', { skip }, () => play([
  { wait: 'start 1' }, { wait: '2 bytes' }, { type: 'hello' }, { wait: 'I got hello' }, { restart: true }, { wait: 'start 2' }, { type: 'hang' }, { wait: 'start 3' }, { erase: true }, { restart: true }, { wait: 'start 1' }
], `#include <EEPROM.h>
#include <avr/wdt.h>
void setup() {
  wdt_disable(); Serial.begin(9600);
  byte n = EEPROM.read(3); n = n == 255 ? 1 : n + 1; EEPROM.write(3, n);
  Serial.print(F("start ")); Serial.println(n); Serial.print(sizeof(int)); Serial.println(F(" bytes"));
}
void loop() {
  if (!Serial.available()) return;
  String s = Serial.readStringUntil('\\n'); Serial.println("I got " + s);
  if (s == "hang") { wdt_enable(WDTO_250MS); while (true) {} }
}`));
test('a sketch on the Nano: A7 is only analog', { skip }, () => play([
  { wait: 'A7 512' }, { set: 'knob1.value', to: 100 }, { wait: 'A7 1023' }
], 'void setup() { Serial.begin(9600); }\nvoid loop() { Serial.print(F("A7 ")); Serial.println(analogRead(A7)); delay(200); }', nano.name,
[{ id: 'knob1', type: 'potentiometer', x: 500, y: 0 }], [{ from: 'knob1.sig', to: 'board.A7' }, { from: 'knob1.vcc', to: 'board.5V' }, { from: 'knob1.gnd', to: 'board.GND.1' }]));
const oneWire = libraryFolders().some(f => existsSync(join(f, 'DallasTemperature')) && existsSync(join(f, 'OneWire')));
test('a DS18B20 on the Uno: the sensor holds its line LOW, also when the chip lets it go', { skip: skip || (oneWire ? false : 'library missing: DallasTemperature') }, () => play([
  { wait: 'sensors 1, 21.00' }, { set: 'temp1.celsius', to: -10.5 }, { wait: 'sensors 1, -10.50' }
], `#include <OneWire.h>
#include <DallasTemperature.h>
OneWire line(4);
DallasTemperature sensors(&line);
void setup() { Serial.begin(9600); sensors.begin(); }
void loop() {
  sensors.requestTemperatures();
  Serial.print(F("sensors ")); Serial.print(sensors.getDeviceCount()); Serial.print(F(", ")); Serial.println(sensors.getTempCByIndex(0));
}`, uno.name,
[{ id: 'temp1', type: 'ds18b20', x: 700, y: 0, input: { celsius: 21 } }, { id: 'r1', type: 'resistor', x: 700, y: 300, props: { ohms: '4700' } }],
[{ from: 'temp1.vcc', to: 'board.5V' }, { from: 'temp1.gnd', to: 'board.GND.1' }, { from: 'temp1.dq', to: 'board.4' }, { from: 'r1.a', to: 'board.5V' }, { from: 'r1.b', to: 'board.4' }]));
