// Real hardware mode for AI agents, for the command "--test", and for sketches whose files have other names.
// "npm test -- --real" runs this too. It needs the ESP32 package of the Arduino IDE, see docs/REAL-HARDWARE.md.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, test } from 'node:test';
import { cache, root } from '../server/build.mjs';
import { engine } from '../server/real/install.mjs';
import { Session } from '../server/session.mjs';

// The projects of these tests get a folder of their own. What was downloaded and compiled before is used again.
const top = mkdtempSync(join(tmpdir(), 'simulator-tools-')), open = new Set();
const env = { ...process.env, SIMULATOR_DATA: top, SIMULATOR_CACHE: cache, SIMULATOR_ENGINE: engine, GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '' };
const start = (args, input) => { const c = spawn(process.execPath, [join(root, 'simulator.mjs'), ...args], { cwd: top, env, stdio: [input, 'pipe', 'pipe'], windowsHide: true }); open.add(c); c.once('close', () => open.delete(c)); return c; };
after(() => { for (const c of open) c.kill(); rmSync(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

const sketch = `void setup() {
  Serial.begin(115200); pinMode(4, OUTPUT); pinMode(18, INPUT_PULLUP);
  Serial.printf("Ready, reason %d\\n", esp_reset_reason());
}
void loop() {
  if (!digitalRead(18)) { digitalWrite(4, HIGH); Serial.println("On"); while (!digitalRead(18)) delay(5); }
  if (Serial.read() == 'x') { int *nothing = nullptr; *nothing = 1; }
  delay(5);
}
`;
const circuit = { parts: [{ id: 'led1', type: 'led' }, { id: 'r1', type: 'resistor', props: { ohms: 330 } }, { id: 'button1', type: 'button' }],
  wires: [{ from: 'board.D4', to: 'r1.a' }, { from: 'r1.b', to: 'led1.anode' }, { from: 'led1.cathode', to: 'board.GND.2' }, { from: 'button1.1a', to: 'board.D18' }, { from: 'button1.2a', to: 'board.GND.1' }] };

test('an agent builds the real firmware, uses the board, sees a crash as the board reports it, and goes back to the usual way', async () => {
  const child = start(['--mcp'], 'pipe'), waiting = new Map();
  let id = 0, errors = '';
  child.stderr.on('data', d => { errors += d; });
  createInterface({ input: child.stdout }).on('line', l => { const m = JSON.parse(l); waiting.get(m.id)?.(m); waiting.delete(m.id); });
  const ask = (method, params) => new Promise(done => { waiting.set(++id, done); child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  /** Calls a tool. A build that needs longer than one call goes on, and the same call waits for it. */
  const use = async (name, args) => { for (;;) { const { result } = await ask('tools/call', { name, arguments: args }), r = { ...result.structuredContent, isError: !!result.isError, text: result.content[0].text }; if (r.status !== 'building' && typeof r.build !== 'string') return r; } };
  await ask('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } });

  await use('write_project', { project: 'lamp', files: [{ name: 'sketch.ino', text: sketch }], circuit, test: { steps: [{ wait: 'Ready, reason 1' }, { press: 'button1.pressed' }, { wait: 'On' }, { part: 'led1.light', above: 0.5 }] } });
  const checked = await use('check_project', { project: 'lamp', real_hardware: true });
  assert.ok(checked.ok, checked.text);
  assert.match(checked.build.program_bytes, /^\d{6} of 1310720$/); assert.match(checked.build.memory_bytes, /^\d{5} of 327680$/);

  const started = await use('start_board', { project: 'lamp', real_hardware: true });
  assert.ok(started.status === 'running' && started.real_hardware === true && started.serial.includes('Ready, reason 1') && !started.hints, started.text);
  const used = await use('run_steps', { steps: [{ press: 'button1.pressed' }, { wait: 'On' }, { part: 'led1.light', above: 0.5 }, { type: 'x' }, { wait: 'Guru Meditation Error: Core  1 panic\'ed (StoreProhibited)', within: 9000 }, { wait: 'Ready, reason 4', within: 9000 }, { break: 'power' }, { wait: 'Ready, reason 9', within: 9000 }] });
  assert.ok(used.ok, used.text);
  const again = await use('start_board', { project: 'lamp' });
  assert.ok(again.status === 'running' && again.real_hardware === true, again.text);   // a board keeps its mode
  const tested = await use('run_test', { project: 'lamp', real_hardware: true });
  assert.ok(tested.ok && tested.steps === 4, tested.text);
  const usual = await use('start_board', { project: 'lamp', real_hardware: false });
  assert.ok(usual.status === 'running' && usual.real_hardware === undefined && usual.serial.includes('Ready'), usual.text);
  assert.equal(errors, '');
  await new Promise(done => { child.once('close', done); child.stdin.end(); });
});

test('the files of a sketch can have any name, and the messages show the right one', async () => {
  const s = new Session('t-names', 't-names'), run = files => s.run(files), says = (r, kind) => r[kind].map(m => `${m.file}:${m.line} ${m.text}`).join('\n'); s.real = s.placeholders = true;
  const until = async (ok, what) => { for (const end = Date.now() + 60000; !ok(); await new Promise(r => setTimeout(r, 10))) assert.ok(Date.now() < end, `waited too long: ${what}. ${s.log} ${s.hints}`); };
  try {
    // Two .ino files: the one with setup() is the main file. Its first line moves into another file because of the key.
    const files = { 'a_part.ino': 'int twice(int n) {\n  int unused_one;\n  return n * 2;\n}\nvoid crash() {\n  int *nothing = nullptr;\n  *nothing = 1;\n}\n', 'my-lamp.ino': '#include "tools.h"\nchar key[] = SECRET_SSID;\nvoid setup() { Serial.begin(115200); Serial.printf("%d %d %s\\n", twice(21), THREE, key); }\nvoid loop() { delay(300); crash(); }\n', 'tools.h': '#define THREE 3\n' };
    const good = await run(files);
    assert.ok(good.ok, says(good, 'errors'));
    await until(() => s.log.includes('42 3 Simulator-WiFi'), 'the text of the sketch');
    await until(() => s.hints.some(h => h.includes('in line 7 of a_part.ino, in crash()')), 'the line of the crash');
    const bad = await run({ ...files, 'my-lamp.ino': files['my-lamp.ino'].replace('THREE, key)', 'THREE, key') });
    assert.ok(!bad.ok && /^my-lamp\.ino:3 /m.test(says(bad, 'errors')), says(bad, 'errors'));
    // The same project with the usual name, and nothing of the old one is left.
    const usual = await run({ 'sketch.ino': 'void setup() { Serial.begin(115200); Serial.println("usual name"); }\nvoid loop() { delay(10); }\n' });
    assert.ok(usual.ok, says(usual, 'errors'));
    await until(() => s.log.includes('usual name'), 'the new sketch');
    assert.match(says(await run({ 'notes.h': '' }), 'errors'), /The project has no \.ino file\./);
  } finally { s.close(); }
});

test('the warnings of the compiler are complete, also when it does not compile a file again', async () => {
  const s = new Session('t-warnings', 't-warnings'), place = join(cache, 'real', 't-warnings'), warnings = r => { assert.ok(r.ok, JSON.stringify(r.errors)); return r.warnings.map(w => `${w.file}:${w.line}`).sort().join(' '); };
  const files = { 'sketch.ino': 'bool isFour(int n);\nvoid setup() {\n  int n = 3;\n  if (n = 5) isFour(n);\n}\nvoid loop() { delay(10); }\n', 'four.cpp': 'bool isFour(int n) {\n  if (n = 4) return true;\n  return false;\n}\n' }, run = more => s.run({ ...files, ...more }, { start: false });
  s.real = s.placeholders = true;
  try {
    assert.equal(warnings(await run()), 'four.cpp:2 sketch.ino:4');
    // A mistake in one file, and the other one has a new warning. Then the mistake is gone.
    const other = { 'four.cpp': `\n${files['four.cpp']}` };
    assert.equal((await run({ ...other, 'sketch.ino': files['sketch.ino'].replace('isFour(n);\n}', 'isFour(n)\n}') })).ok, false);
    assert.equal(warnings(await run(other)), 'four.cpp:3 sketch.ino:4');
    // Somebody empties the folder, but arduino-cli still has the compiled files at another place.
    rmSync(place, { recursive: true });
    assert.equal(warnings(await run(other)), 'four.cpp:3 sketch.ino:4');
    assert.equal(warnings(await run(other)), 'four.cpp:3 sketch.ino:4');
  } finally { await s.close(); }
});

test('the command "--test --real" tests with the real firmware, and its report says so', async () => {
  const put = (path, text) => { mkdirSync(join(top, path, '..'), { recursive: true }); writeFileSync(join(top, path), typeof text === 'string' ? text : JSON.stringify(text)); };
  put('work/good/good.ino', sketch); put('work/good/circuit.json', circuit);
  put('work/good/test.json', { tests: [{ name: 'a dip', steps: [{ wait: 'Ready, reason 1' }, { break: 'power' }, { wait: 'Brownout detector was triggered' }, { wait: 'Ready, reason 9' }] }, { name: 'a new start', steps: [{ wait: 'Ready, reason 1' }] }] });
  put('work/bad/bad.ino', sketch.replace('int *nothing', '// only here\n  int *nothing')); put('work/bad/test.json', { steps: [{ wait: 'Ready, reason 1' }, { wait: 'something else', within: 100 }] });
  const child = start(['--test', 'work', '--real', '--json', 'report.json'], 'ignore');
  let out = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', d => { out += d; });
  assert.equal(await new Promise(done => child.once('close', done)), 1, out);
  for (const line of [/ok {6}good: a dip \(4 steps/, /ok {6}good: a new start \(1 step,/, /FAILED {2}bad: step 2: "something else" did not come/, /2 of 3 tests passed\./]) assert.match(out, line);
  const report = JSON.parse(readFileSync(join(top, 'report.json'), 'utf8'));
  assert.deepEqual([report.real_hardware, report.passed, report.failed], [true, 2, 1]);
});
