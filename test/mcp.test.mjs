// The simulator for AI agents, with a small MCP client: over the input and output of the program, and over HTTP.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// Projects and keys of the tests go into a folder of their own. What was compiled or downloaded before is used again.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), folder = mkdtempSync(join(tmpdir(), 'simulator-mcp-'));
process.env.SIMULATOR_CACHE ||= join(process.env.SIMULATOR_DATA || root, '.cache');
process.env.SIMULATOR_ENGINE ||= join(process.env.SIMULATOR_DATA || root, 'engine');
process.env.SIMULATOR_DATA = folder;
const { closeBoards, serve } = await import('../server/http.mjs'), { Agent, tools, wrong } = await import('../server/agent.mjs'), { describe, inspect, notes } = await import('../server/projects.mjs'), { parts, types } = await import('../parts/index.mjs');
const now = '2026-07-28', P = 'io.modelcontextprotocol/', about = { [`${P}protocolVersion`]: now, [`${P}clientCapabilities`]: {}, [`${P}clientInfo`]: { name: 'test', version: '1' } };
const sleep = ms => new Promise(r => setTimeout(r, ms)), open = new Set();
const until = async (ok, what, ms = 8000) => { for (const end = Date.now() + ms; !await ok(); await sleep(20)) assert.ok(Date.now() < end, `waited too long: ${what}`); };
const isAlive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
after(async () => { for (const c of open) c.kill(); rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

/** Starts the program as a client does. modern: every request has its own _meta. Else the connection begins with "initialize". */
async function client({ modern = true, version = '2025-11-25', begin = true, env = {} } = {}) {
  const child = spawn(process.execPath, [join(root, 'simulator.mjs'), '--mcp'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, ...env } }), waiting = new Map(), notes = [], all = { text: '', errors: '' };
  open.add(child); child.once('exit', () => open.delete(child));
  let rest = '', id = 0;
  child.stderr.on('data', d => { all.errors += d; });
  child.stdout.on('data', d => { all.text += d; const lines = (rest + d).split('\n'); rest = lines.pop(); for (const l of lines) { const m = JSON.parse(l); if (waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } else notes.push(m); } });
  const write = m => child.stdin.write(`${typeof m === 'string' ? m : JSON.stringify(m)}\n`);
  const ask = (method, params = {}, meta = {}) => { const n = ++id, answer = new Promise(ok => waiting.set(n, ok)); write({ jsonrpc: '2.0', id: n, method, params: { ...params, _meta: { ...(modern ? about : {}), ...meta } } }); return Object.assign(answer, { id: n }); };
  const c = { child, ask, write, notes, all, use: async (name, args, meta) => look((await ask('tools/call', { name, arguments: args }, meta)).result), end: () => new Promise(ok => { child.once('exit', ok); child.stdin.end(); }) };
  if (!modern && begin) { c.hello = (await ask('initialize', { protocolVersion: version, capabilities: {}, clientInfo: { name: 'test', version: '1' } })).result; write({ jsonrpc: '2.0', method: 'notifications/initialized' }); }
  return c;
}
/** The answer of a tool: its values, its text, and if it is a mistake. */
function look(result) {
  const text = result.content.filter(c => c.type === 'text').map(c => c.text).join('\n');
  if (result.structuredContent) assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);   // the same for clients that know only text
  return { ...(result.structuredContent || {}), text, content: result.content, isError: !!result.isError };
}

const lamp = `const int LED = 4, BUTTON = 18;
void setup() { Serial.begin(9600); pinMode(LED, OUTPUT); pinMode(BUTTON, INPUT_PULLUP); Serial.println("Ready"); }
void loop() {
  static int last = HIGH; int now = digitalRead(BUTTON);
  if (now != last) { last = now; digitalWrite(LED, !now); Serial.println(now ? "Off" : "On"); }
  delay(5);
}
`;
const circuit = { parts: [{ id: 'led1', type: 'led', props: { color: 'green' } }, { id: 'r1', type: 'resistor', props: { ohms: 330 } }, { id: 'button1', type: 'button' }],
  wires: [{ from: 'board.D4', to: 'r1.a' }, { from: 'r1.b', to: 'led1.anode' }, { from: 'led1.cathode', to: 'board.GND.2' }, { from: 'button1.1a', to: 'board.D18' }, { from: 'button1.2a', to: 'board.GND.1' }] };

test('an agent finds an example and a part, makes a project, corrects a mistake, uses the board and tests it', async () => {
  const c = await client();
  const found = await c.use('list_projects', { search: 'button' });
  assert.ok(found.examples.some(e => e.project === 'examples/02-button' && e.parts.includes('led')));
  assert.match((await c.use('read_project', { project: 'examples/02-button' })).text, /--- sketch\.ino ---[^]*--- circuit\.json ---[^]*--- test\.json ---/);
  const [led, button] = (await c.use('describe_parts', { types: ['led', 'button'] })).parts;
  assert.ok(led.example.wires.length === 2 && led.values.includes('light') && button.inputs.pressed.do === 'press');

  const made = await c.use('write_project', { project: 'my-lamp', about: 'The button switches the light.', files: [{ name: 'sketch.ino', text: lamp.replace('last = now;', 'last = now') }], circuit });
  assert.deepEqual(made.placed, ['led1', 'r1', 'button1'], made.text);
  const checked = await c.use('check_project', { project: 'my-lamp' });
  assert.equal(checked.ok, false);
  assert.deepEqual([checked.build.errors[0].file, checked.build.errors[0].line], ['sketch.ino', 5]);
  assert.deepEqual(checked.circuit.pins, { D18: ['button1.1a'], D4: ['r1.a', 'led1.anode (through r1, 330 ohm)'] });
  const refused = await c.use('start_board', { project: 'my-lamp' });
  assert.ok(refused.isError && refused.status === 'not started' && /expected ';'/.test(refused.errors[0].text), refused.text);

  await c.use('write_project', { project: 'my-lamp', edits: [{ file: 'sketch.ino', old_text: 'last = now ', new_text: 'last = now; ' }] });
  const started = await c.use('start_board', { project: 'my-lamp' }, { progressToken: 'p1' });
  assert.ok(started.status === 'running' && started.serial.includes('Ready') && !started.hints, started.text);   // the speed of the Serial Monitor is that of the sketch
  const used = await c.use('run_steps', { steps: [{ part: 'led1.light', is: 0 }, { set: 'button1.pressed', to: true }, { wait: 'On' }, { part: 'led1.light', above: 0.5 }, { pin: 'GPIO4', is: 'high' }, { pin: 18 }, { set: 'button1.pressed', to: false }, { wait: 'Off' }] });
  assert.ok(used.ok, used.text);
  assert.deepEqual(used.values, [{ step: 6, value: 'low' }]);
  assert.equal(used.serial, 'On\nOff\n');
  assert.deepEqual((await c.use('run_steps', { steps: [{ press: 'button1.pressed' }, { wait: 'Off' }] })).ok, true);
  const late = await c.use('run_steps', { board: 'my-lamp', steps: [{ pin: 'D4', is: 'low' }, { press: 'button1.pressed' }, { wait: 'Never', within: 200 }, { pause: 1 }] });
  assert.ok(!late.ok && late.failed && late.serial === 'On\nOff\n');
  const seen = await c.use('read_board', { include: ['serial', 'parts', 'pins'], since: used.next_serial });
  assert.ok(seen.parts.button1.pressed === false && seen.pins.D4 === 'low' && !seen.serial.includes('Ready'), seen.text);

  await c.use('write_project', { project: 'my-lamp', test: { steps: [{ wait: 'Ready' }, { press: 'button1.pressed', for: 300 }, { wait: 'On' }, { part: 'led1.light', is: 0 }] } });
  assert.equal((await c.use('run_test', { project: 'my-lamp' })).ok, true);
  await c.use('write_project', { project: 'my-lamp', edits: [{ file: 'sketch.ino', old_text: '"On"', new_text: '"Lamp on"' }], test: { steps: [{ wait: 'Ready' }, { press: 'button1.pressed' }, { wait: 'On!', within: 200 }] } });
  const broken = await c.use('run_test', { project: 'my-lamp' });
  assert.ok(!broken.ok && broken.what.wait === 'On!' && broken.serial.includes('Lamp on'), broken.text);
  assert.equal((await c.use('read_board', {})).status, 'running');   // the test had a board of its own
  assert.deepEqual((await c.use('stop_board', { board: 'my-lamp' })).stopped, ['my-lamp']);
  assert.match((await c.use('run_steps', { board: 'my-lamp', steps: [{ pause: 1 }] })).text, /stopped with stop_board/);
  assert.equal(JSON.parse(readFileSync(join(folder, 'projects', 'my-lamp', 'circuit.json'), 'utf8')).parts.length, 4);
  assert.equal(c.all.errors, '');
  await c.end();
});

test('an agent breaks a part and the power, and saves several tests in one project', async () => {
  const c = await client(), sketch = 'int n;\nvoid setup() { pinMode(18, INPUT_PULLUP); Serial.begin(115200); Serial.printf("Start %d\\n", esp_reset_reason()); }\nvoid loop() { bool now = digitalRead(18); static bool last = true; if (now != last) { last = now; Serial.println(now ? "Up" : "Down"); } delay(10); }\n';
  await c.use('write_project', { project: 'faults', files: [{ name: 'sketch.ino', text: sketch }], circuit: { parts: circuit.parts, wires: circuit.wires }, test: { tests: [
    { name: 'the button is broken', steps: [{ wait: 'Start 1' }, { break: 'button1' }, { set: 'button1.pressed', to: true }, { never: 'Down', for: 300 }, { repair: 'button1' }, { wait: 'Down' }] },
    { name: 'a voltage dip', steps: [{ wait: 'Start 1' }, { break: 'power' }, { wait: 'Start 9' }] }] } });
  const good = await c.use('run_test', { project: 'faults' });
  assert.deepEqual([good.ok, good.tests?.map(t => t.test)], [true, ['the button is broken', 'a voltage dip']], good.text);
  assert.match((await c.use('write_project', { project: 'faults', test: { tests: [{ name: 'a', steps: [{ wait: 'x' }] }, { name: 'b', steps: [{ break: 'power', how: 'gone' }] }] } })).text, /test "b", step 1: "how" is one of/);
  assert.match((await c.use('write_project', { project: 'faults', test: { tests: [] } })).text, /tests is empty/);
  await c.use('write_project', { project: 'faults', test: { tests: [{ name: 'fine', steps: [{ wait: 'Start' }] }, { name: 'not fine', steps: [{ wait: 'Start' }, { wait: 'Nothing', within: 200 }] }] } });
  const bad = await c.use('run_test', { project: 'faults' });
  assert.ok(!bad.ok && bad.test === 'not fine' && bad.what.wait === 'Nothing' && bad.passed[0] === 'fine', bad.text);

  await c.use('start_board', { project: 'faults' });
  const broken = await c.use('run_steps', { steps: [{ break: 'button1', how: 'silent' }, { set: 'button1.pressed', to: true }, { never: 'Down', for: 200 }] });
  assert.ok(broken.ok, broken.text);
  const seen = await c.use('read_board', { include: ['parts'] });
  assert.deepEqual([seen.broken, seen.parts.button1.pressed], [{ button1: 'silent' }, true], seen.text);
  assert.match((await c.use('run_steps', { steps: [{ break: 'lamp7' }] })).failed.error, /there is no part "lamp7"/);
  const whole = await c.use('run_steps', { steps: [{ repair: 'all' }, { wait: 'Down' }] });
  assert.ok(whole.ok && !(await c.use('read_board', {})).broken, whole.text);
  await c.end();
});

test('wrong input gets an answer that helps, and changes nothing', async () => {
  const c = await client(), bad = async (tool, args, what) => { const r = await c.use(tool, args); assert.ok(r.isError, `${tool} ${JSON.stringify(args)}: ${r.text}`); assert.match(r.text, what); };
  await bad('read_project', {}, /"project" is missing/);
  await bad('read_project', { project: 5 }, /arguments\.project must be: string/);
  await bad('describe_parts', { types: 'led' }, /arguments\.types must be: array/);
  assert.equal((await c.use('describe_parts', { types: '["led"]' })).parts[0].type, 'led');   // many models do this
  await bad('read_project', { project: 'examples/blink' }, /Do you mean examples\/01-blink\?/);
  await bad('start_board', { project: 'x', speed: 1 }, /there is no "speed"/);
  await bad('describe_parts', { types: ['lamp'] }, /There is no part "lamp"/);
  await bad('write_project', { project: 'empty' }, /needs a sketch/);
  const wrongCircuit = { parts: [{ id: 'led1', type: 'LED' }, { id: 'r1', type: 'resistor', props: { ohms: 5 } }, { id: 'r1', type: 'resistor' }], wires: [] };
  await bad('write_project', { project: 'empty', files: [{ name: 'sketch.ino', text: lamp }], circuit: wrongCircuit }, /Nothing was changed[^]*no part type "LED"\. Do you mean led[^]*"ohms" cannot be 5\. It can be: 47[^]*Two parts have the id "r1"/);
  await bad('write_project', { project: 'empty', files: [{ name: 'sketch.ino', text: lamp }], circuit: { parts: circuit.parts, wires: [{ from: 'board.D99', to: 'led1.plus' }] } }, /board \(ESP32 DevKit V1\) has no pin "D99"[^]*led1 \(led\) has no pin "plus"\. Its pins are: anode, cathode/);
  await bad('write_project', { project: 'empty', files: [{ name: 'sketch.ino', text: lamp }], test: { steps: [{ waits: 'x' }] } }, /test, step 1: a step has no word "waits"/);
  assert.ok(!existsSync(join(folder, 'projects', 'empty')));

  // Every part finds a place next to the others, wherever the board is. The answer must come soon.
  const kinds = types.filter(t => t !== 'board').map((type, i) => ({ id: `p${i}`, type }));
  for (const at of [{}, { x: 320, y: -3000 }, { x: -4000, y: 4000 }, { x: 4000, y: -4000 }]) { const r = await c.use('write_project', { project: 'full', files: [{ name: 'sketch.ino', text: lamp }], circuit: { parts: [{ id: 'esp', type: 'board', ...at }, ...kinds, ...kinds.map((k, i) => ({ ...k, id: `q${i}`, ...(i % 3 ? {} : { x: i * 9, y: -i }) }))], wires: [{ from: 'esp.D4', to: 'p0.anode' }] } }); assert.ok(!r.isError, r.text); }
  assert.ok(!(await c.use('write_project', { project: 'as-files', files: [{ name: 'sketch.ino', text: lamp }, { name: 'circuit.json', text: JSON.stringify(circuit) }, { name: 'test.json', text: '{"steps":[{"wait":"Ready"}]}' }] })).isError);
  assert.deepEqual((await c.use('run_test', { project: 'as-files' })).ok, true);
  await bad('write_project', { project: 'as-files', files: [{ name: 'circuit.json', text: '{' }] }, /circuit\.json is not right JSON/);
  await bad('write_project', { project: 'as-files', files: [{ name: 'circuit.json', text: '{"parts":[]}' }] }, /wires. is missing/);
  await bad('write_project', { project: 'as-files', edits: [{ file: 'circuit.json', old_text: 'a', new_text: 'b' }] }, /in the field "circuit"/);
  assert.match((await c.use('write_project', { project: 'copied', copy_from: 'examples/02-button', files: [{ name: 'sketch.ino', text: lamp }] })).text, /Does it still fit/);
  await bad('write_project', { project: 'full', circuit: { parts: [{ id: 'esp', type: 'board', x: 1e9, y: 0 }], wires: [] } }, /esp: x and y are numbers from -4000 to 4000/);
  await c.use('write_project', { project: 'wrong', files: [{ name: 'sketch.ino', text: lamp }], circuit: { parts: [...circuit.parts, { id: 'dht1', type: 'dht22' }, { id: 'led2', type: 'led' }], wires: [...circuit.wires, { from: 'dht1.data', to: 'board.D5' }] } });
  await bad('write_project', { project: 'wrong', edits: [{ file: 'sketch.ino', old_text: 'Serial', new_text: 'x' }] }, /old_text is 3 times in this file/);
  assert.deepEqual((await c.use('check_project', { project: 'wrong' })).circuit.warnings, ['dht1 (dht22) has no power. Check its wires to a power pin and to GND.', 'led2 (led) has no wires.']);
  await bad('run_steps', { steps: [{ wait: 'Ready' }] }, /No board runs/);
  await c.use('start_board', { project: 'wrong' });
  await bad('run_steps', { steps: [] }, /steps is empty/);
  await bad('run_steps', { steps: [{ press: 'button1.presed' }] }, /button1 \(button\) has no input "presed"\. Its inputs are: pressed/);
  await bad('run_steps', { steps: [{ press: 'button1.pressed' }, { set: 'dht1.celsius', to: 500 }] }, /Nothing was done\. Step 2[^]*goes from -20 to 60/);
  await bad('run_steps', { steps: [{ wait: 'x', within: 9e9 }] }, /at most 45000/);
  await bad('run_steps', { steps: [{ lit: 'led1' }] }, /lit is for the points of an oled or tft display\. For led1 \(led\) use/);
  await bad('run_steps', { steps: [{ run: true }] }, /only for the steps of a test/);
  await bad('run_test', { project: 'wrong' }, /has no test/);
  assert.match((await c.use('run_steps', { steps: [{ pin: 'D77' }] })).text, /the board has no pin/);
  const r = await c.ask('tools/call', { name: 'delete_everything', arguments: {} });
  assert.deepEqual([r.error.code, r.error.message], [-32602, 'Unknown tool: delete_everything']);
  await c.end();
});

test('without the parts of real hardware mode, an agent hears how the user gets them, and nothing starts', async () => {
  const c = await client({ env: { SIMULATOR_ENGINE: join(folder, 'no-engine') } });
  await c.use('write_project', { project: 'hard', files: [{ name: 'sketch.ino', text: lamp }], circuit, test: { steps: [{ wait: 'Ready' }] } });
  for (const tool of ['check_project', 'start_board', 'run_test']) {
    const r = await c.use(tool, { project: 'hard', real_hardware: true });
    assert.ok(r.isError && /Real hardware mode is not complete on this computer\. Missing: .+ \(\d+ MB\)\. Ask the user to get it: .*--install real/.test(r.text), `${tool}: ${r.text}`);
  }
  assert.deepEqual((await c.use('read_board', {})).boards, []);
  assert.equal((await c.use('run_test', { project: 'hard' })).ok, true);   // the usual way still works
  await c.end();
});

test('an Uno says nothing by itself, so an agent does not wait for its first text', async t => {
  const { state } = await import('../server/real/install.mjs'); if (!(await state('atmega328p')).ready) return t.skip('the package arduino:avr is not on this computer');
  const agent = new Agent(), use = async (name, args) => look(await agent.call(name, args));
  try {
    await use('write_project', { project: 'silent', files: [{ name: 'sketch.ino', text: 'void setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, HIGH); delay(5); }\n' }], circuit: { parts: [{ id: 'board', type: 'board', props: { model: 'Arduino Uno R3' } }], wires: [] } });
    assert.ok(!(await use('start_board', { project: 'silent', real_hardware: true })).isError);   // this one compiles
    const from = Date.now(), r = await use('start_board', { project: 'silent', real_hardware: true });
    assert.equal(r.isError, false, r.text); assert.ok(Date.now() - from < 7000, `${Date.now() - from} ms`);
  } finally { await agent.close(); }
});

test('the keys of the user never reach the agent', async () => {
  const key = 'invented-key-48213', odd = 'odd"key\\48213', other = 'other-project-key-77', dir = join(folder, 'secrets'), c = await client();
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'arduino_secrets.h'), `#define SECRET_API "${key}"\n#define SECRET_ODD "${odd.replace(/[\\"]/g, '\\$&')}"\n`);
  writeFileSync(join(dir, 'other.h'), `#define SECRET_API "${other}"\n`);
  const sketch = `#include "arduino_secrets.h"
#include <LittleFS.h>
#include <WebServer.h>
#include <WiFi.h>
WebServer server(80);
void setup() {
  Serial.begin(115200); Serial2.begin(9600, SERIAL_8N1, 16, 17);
  Serial.println("Key " SECRET_API " odd " SECRET_ODD);
  for (const char *p = SECRET_API; *p; p++) { Serial.print(*p); delay(1); }
  Serial.println(" in pieces");
  Serial2.println("Terminal " SECRET_API);
  LittleFS.begin(true); File f = LittleFS.open("/key.txt", "w"); f.print("File " SECRET_API); f.close();
  WiFi.begin("Simulator-WiFi", "12345678"); while (WiFi.status() != WL_CONNECTED) delay(20);
  server.on("/", [] { server.send(200, "text/plain", "Page " SECRET_API " and " SECRET_ODD); });
  server.begin(); Serial.println("Page is open");
}
void loop() { server.handleClient(); delay(2); }
`;
  await c.use('write_project', { project: 'keys', files: [{ name: 'sketch.ino', text: sketch }], circuit: { parts: [{ id: 'device1', type: 'terminal' }], wires: [{ from: 'device1.rx', to: 'board.TX2' }, { from: 'device1.gnd', to: 'board.GND.1' }] } });
  assert.match((await c.use('read_project', { project: 'keys' })).text, /"names_of_keys":\["SECRET_API","SECRET_ODD"\]/);
  assert.match((await c.use('start_board', { project: 'keys' })).serial, /Key •••••••• odd ••••••••/);
  const used = await c.use('run_steps', { steps: [{ wait: 'in pieces' }, { wait: 'Page is open' }, { part: 'device1.text', within: 2000 }, { file: 'littlefs/key.txt' }, { visit: '/' }, { wait: 'never comes', within: 100 }] });
  assert.ok(used.text.includes('File ') && used.text.includes('Page '), used.text);
  await until(async () => /Terminal ••••/.test((await c.use('read_board', { include: ['serial', 'parts', 'files', 'pictures', 'phone'] })).text), 'the text of the terminal');
  // Errors and warnings of the compiler repeat texts of the sketch. And a user can have a key directly in a sketch.
  await c.use('write_project', { project: 'keys', files: [{ name: 'sketch.ino', text: '#include "arduino_secrets.h"\nstatic_assert(false, SECRET_API);\nstatic_assert(false, SECRET_ODD);\nvoid setup() {}\nvoid loop() {}\n' }] });
  assert.match((await c.use('check_project', { project: 'keys' })).text, /••••••••/);
  assert.ok((await c.use('start_board', { project: 'keys' })).isError);
  mkdirSync(join(folder, 'projects', 'direct')); writeFileSync(join(folder, 'projects', 'direct', 'circuit.json'), JSON.stringify({ title: `Mine ${other}`, parts: [], wires: [] }));
  writeFileSync(join(folder, 'projects', 'direct', 'sketch.ino'), `// ${key}\nvoid setup() { Serial.begin(115200); Serial.println("${other}"); delay(2000); for (const char *p = "${other}"; *p; p++) { Serial.print(*p); delay(40); } Serial.println(" slowly"); }\nvoid loop() { delay(10); }\n`);
  await c.use('list_projects', {});
  assert.match((await c.use('read_project', { project: 'direct' })).text, /\/\/ ••••••••/);
  const direct = await c.use('start_board', { project: 'direct' }); assert.match(direct.serial, /••••••••/);
  for (let at = 0, text = ''; !text.includes('slowly'); await sleep(60)) { const r = await c.use('read_board', { board: 'direct', since: at }); text += r.serial || ''; at = r.next_serial; }   // no answer shows a half of it
  assert.match((await c.use('write_project', { project: 'direct', files: [{ name: 'sketch.ino', text: '// ••••••••\nvoid setup() {}\nvoid loop() {}\n' }] })).text, /stand for a key/);   // else the key of the user would be lost
  assert.match((await c.use('write_project', { project: 'direct', files: [{ name: 'Arduino_Secrets.h', text: '' }] })).text, /only the user writes the keys/);
  // The same board with another project: now the keys and the memory of that one count.
  await c.use('write_project', { project: 'other', files: [{ name: 'sketch.ino', text: '#include "arduino_secrets.h"\nvoid setup() { Serial.begin(115200); Serial.printf("%d letters: ", (int)strlen(SECRET_API)); Serial.println(SECRET_API); }\nvoid loop() { delay(10); }\n' }] });
  assert.match((await c.use('start_board', { project: 'other', board: 'keys' })).serial, new RegExp(`${other.length} letters: ••••••••`));
  assert.ok(!(await c.use('read_board', { board: 'keys', include: ['files'] })).files);
  for (const secret of [key, odd, JSON.stringify(odd).slice(1, -1), other, other.slice(0, 10), other.slice(8)]) for (const from of [c.all.text, c.all.errors]) assert.ok(!from.includes(secret), `an answer contains ${secret}`);
  await c.end();
});

test('an agent works only inside of the project folders, and does not overwrite what it does not know', async () => {
  const c = await client(), files = [{ name: 'sketch.ino', text: lamp }], refuses = async (tool, args, what) => { const r = await c.use(tool, args); assert.ok(r.isError, r.text); assert.match(r.text, what); };
  for (const project of ['../secrets', 'examples/../secrets', '/etc', '..', '', 'a/b', 'C:\\x']) for (const tool of ['read_project', 'check_project', 'start_board', 'run_test']) await refuses(tool, { project }, /not the name of a project/);
  await refuses('write_project', { project: 'examples/01-blink', files }, /Examples stay as they are/);
  for (const name of ['../x.ino', '/x.h', 'data/../../x', 'data/', 'sd/./x', 'data/a:b', 'circuit.json', '.env', 'run.sh', 'data\\x', 'data/a\nb']) { await refuses('write_project', { project: 'inside', files: [...files, { name, text: 'x' }] }, /Nothing was changed/); await refuses('write_project', { project: 'inside', files, remove: [name] }, /no such file/); }
  await c.use('write_project', { project: 'inside', files: [...files, { name: 'data/www/index.html', text: '<h1>Hi</h1>' }], circuit });
  assert.equal(readFileSync(join(folder, 'projects', 'inside', 'data', 'www', 'index.html'), 'utf8'), '<h1>Hi</h1>');
  await c.use('start_board', { project: 'inside' });
  for (const [step, what] of [[{ visit: '@example.com/' }, /needs a path/], [{ file: 'littlefs/../../../secrets/arduino_secrets.h' }, /not allowed/], [{ file: '../secrets' }, /not allowed/]]) { const r = await c.use('run_steps', { steps: [{ ...step, within: 50 }] }); assert.equal(r.ok, false); assert.match(r.text, what); }
  // The user, or another agent, made a project with the same name, or changed it in the meantime.
  const mine = join(folder, 'projects', 'users-own'); mkdirSync(mine); writeFileSync(join(mine, 'sketch.ino'), '// mine'); writeFileSync(join(mine, 'circuit.json'), '{"parts":[],"wires":[]}');
  await refuses('write_project', { project: 'users-own', files }, /exists already\. Look at it first/);
  await refuses('write_project', { project: 'users-own', copy_from: 'examples/01-blink' }, /exists already/);
  await c.use('read_project', { project: 'users-own' }); writeFileSync(join(mine, 'sketch.ino'), '// mine, and newer');
  await refuses('write_project', { project: 'users-own', files }, /changed by somebody else/);
  assert.equal(readFileSync(join(mine, 'sketch.ino'), 'utf8'), '// mine, and newer');
  if (process.platform !== 'win32') {   // there only an administrator may make links
    writeFileSync(join(folder, 'outside.ino'), '// outside'); symlinkSync(join(folder, 'outside.ino'), join(mine, 'more.ino')); symlinkSync(folder, join(folder, 'projects', 'linked'));
    await refuses('read_project', { project: 'users-own' }, /link to another place/); await refuses('read_project', { project: 'linked' }, /link to another place/);
    rmSync(join(mine, 'more.ino')); rmSync(join(folder, 'projects', 'linked'));
  }
  const blink = readdirSync(join(root, 'examples', '01-blink')).join();
  const copy = await c.use('write_project', { project: 'my-blink', copy_from: 'examples/01-blink', title: 'Mine' });
  assert.ok(copy.files.includes('test.json') && !copy.placed, copy.text);
  assert.equal(readdirSync(join(root, 'examples', '01-blink')).join(), blink);
  await c.end();
});

test('old and new versions of the protocol work, and mistakes in it get the right numbers', async () => {
  const c = await client(), code = async (method, params, meta) => (await c.ask(method, params, meta)).error?.code;
  const discovered = (await c.ask('server/discover')).result;
  assert.deepEqual([discovered.resultType, discovered.supportedVersions, discovered.capabilities, discovered._meta[`${P}serverInfo`].name], ['complete', [now], { tools: {} }, 'tuts-esp32-simulator']);
  const listed = (await c.ask('tools/list')).result;
  assert.ok(listed.ttlMs > 0 && listed.cacheScope === 'public' && listed.resultType === 'complete');
  for (const t of listed.tools) { assert.match(t.name, /^[a-z_]{1,60}$/); assert.ok(t.description.length > 40 && t.inputSchema.type === 'object' && typeof t.annotations.readOnlyHint === 'boolean', t.name); }
  assert.equal(await code('tools/list', {}, { [`${P}protocolVersion`]: undefined }), -32602);
  assert.equal(await code('tools/list', {}, { [`${P}clientCapabilities`]: undefined }), -32602);
  const future = (await c.ask('tools/list', {}, { [`${P}protocolVersion`]: '2099-01-01' })).error;
  assert.deepEqual([future.code, future.data], [-32022, { supported: [now], requested: '2099-01-01' }]);
  assert.equal(await code('resources/list'), -32601);
  c.write('this is not JSON'); c.write('[]'); c.write({ jsonrpc: '2.0', id: null, method: 'tools/list' }); c.write({ hello: 1 }); c.write({ jsonrpc: '2.0', id: 99, result: {} });
  await until(() => c.notes.length === 4, 'the answers to wrong lines');
  assert.deepEqual(c.notes.map(n => [n.id, n.error.code]), [[null, -32700], [null, -32600], [null, -32600], [null, -32600]]);
  c.notes.length = 0;
  const listening = c.ask('subscriptions/listen', { notifications: { toolsListChanged: true } });
  await until(() => c.notes.length, 'the acknowledgment');
  assert.deepEqual(c.notes[0], { jsonrpc: '2.0', method: 'notifications/subscriptions/acknowledged', params: { _meta: { [`${P}subscriptionId`]: listening.id }, notifications: {} } });
  await c.end();

  for (const version of ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']) {
    const old = await client({ modern: false, version });
    assert.deepEqual([old.hello.protocolVersion, old.hello.serverInfo.name, old.hello.capabilities], [version, 'tuts-esp32-simulator', { tools: {} }]);
    assert.deepEqual((await old.ask('ping')).result, {});
    const { result } = await old.ask('tools/call', { name: 'list_projects', arguments: {} });
    assert.ok(!('resultType' in result) && result.structuredContent.examples.length >= 50);
    if (version === '2025-03-26') { old.write([{ jsonrpc: '2.0', id: 'a', method: 'ping' }, { jsonrpc: '2.0', id: 'b', method: 'ping' }]); await until(() => old.notes.length, 'the list'); assert.deepEqual(old.notes[0].map(a => a.id), ['a', 'b']); }
    await old.end();
  }
  const strange = await client({ modern: false, version: '1999-01-01' });
  assert.equal(strange.hello.protocolVersion, '2025-11-25');
  await strange.end();
});

const process_ = 'void setup() { Serial.begin(115200); Serial.printf("Process %d.\\n", (int)getpid()); }\nvoid loop() { delay(10); }\n';
test('a call can be cancelled, a board can be stopped while somebody waits, and nothing goes on when the client is gone', async () => {
  const c = await client(), files = [{ name: 'sketch.ino', text: `#include <unistd.h>\n${process_}` }];
  await c.use('write_project', { project: 'waits', files });
  const pid = +/Process (\d+)\./.exec((await c.use('start_board', { project: 'waits' })).serial)[1], second = +/Process (\d+)\./.exec((await c.use('start_board', { project: 'waits', board: 'second' })).serial)[1];
  assert.ok(isAlive(pid) && isAlive(second) && pid !== second);
  assert.match((await c.use('run_steps', { steps: [{ pause: 1 }] })).text, /Which board\? These run: waits, second/);
  const slow = c.ask('tools/call', { name: 'run_steps', arguments: { board: 'waits', steps: [{ wait: 'never comes', within: 30000 }] } });
  let answered = false; slow.then(() => { answered = true; });
  await sleep(150);
  const next = c.use('run_steps', { board: 'waits', steps: [{ pin: 'D4' }] });   // waits for its turn
  c.write({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: slow.id } });
  assert.ok((await next).ok); assert.equal(answered, false);
  const also = c.use('run_steps', { board: 'second', steps: [{ wait: 'never comes', within: 30000 }] });
  await sleep(100); await c.use('stop_board', { board: 'second' });
  assert.match((await also).text, /The board was stopped/);
  await until(() => !isAlive(second), 'the end of the second board');
  await c.end();
  await until(() => !isAlive(pid), 'the end of the board after the client');

  if (process.platform === 'win32') return;   // there a program cannot be ended in this way
  const d = await client(), alone = +/Process (\d+)\./.exec((await d.use('start_board', { project: 'waits' })).serial)[1];
  d.child.kill('SIGKILL');
  await until(() => !isAlive(alone), 'the end of the board after a crash of the simulator');
});

test('boards that nobody uses stop, and there is a limit for them', async () => {
  const agent = new Agent({ idle: 400 }), use = async (name, args) => look(await agent.call(name, args));
  try {
    await use('write_project', { project: 'idle', files: [{ name: 'sketch.ino', text: lamp }] });
    await use('start_board', { project: 'idle' });
    await until(() => !agent.boards.size, 'the end of a board without calls');
    assert.match((await use('read_board', { board: 'idle' })).text, /without a call/);
  } finally { await agent.close(); }
  const many = new Agent(), start = async n => look(await many.call('start_board', { project: 'idle', board: `b${n}` }));
  try { assert.ok((await Promise.all([1, 2, 3, 4, 5, 6].map(start))).every(r => !r.isError)); assert.match((await start(7)).text, /There are 6 boards already/); assert.equal(look(await many.call('read_board', {})).boards.length, 6); } finally { await many.close(); }
  assert.ok(!readdirSync(join(process.env.SIMULATOR_CACHE, 'sketches')).some(f => f.includes(`agent${many.id}`)));
});

test('all parts are described, and the check finds nothing wrong in the examples', async () => {
  assert.deepEqual(Object.keys(notes).filter(type => !parts[type]), []);
  for (const type of types) { const d = await describe(type); assert.ok(d.pins.length && d.example, `${type} has no example`); for (const [k, i] of Object.entries(d.inputs || {})) assert.ok(i.do, `nobody knows how to use ${type}.${k}`); }
  for (const name of readdirSync(join(root, 'examples')).filter(n => /^\d/.test(n))) { const { problems, warnings } = inspect(JSON.parse(readFileSync(join(root, 'examples', name, 'circuit.json'), 'utf8'))); assert.deepEqual([...problems, ...warnings], [], name); }
  const fed = (type, pin) => inspect({ parts: [{ id: 'board', type: 'board', x: 0, y: 0 }, { id: 's', type, x: 400, y: 0 }], wires: [{ from: 's.vcc', to: `board.${pin}` }, { from: 's.gnd', to: 'board.GND.1' }] }).warnings;
  assert.deepEqual(fed('rain', 'D25'), [], 'a pin can feed a small sensor'); assert.match(fed('rain', 'D34').join(), /no power/, 'this pin can only read'); assert.match(fed('gas', 'D25').join(), /no power/, 'the heater of this one needs too much');
  for (const [name, t] of Object.entries(tools)) assert.deepEqual(wrong(t.input, Object.fromEntries((t.input.required || []).map(k => [k, t.input.properties[k].type === 'array' ? [{}] : 'x']))), [], name);
});

test('MCP over HTTP: only for this computer, with the headers of the new version, and a page can watch the board', async t => {
  const server = await serve(0), { port } = server.address(), address = `http://127.0.0.1:${port}/mcp`;
  t.after(async () => { server.close(); server.closeAllConnections(); await closeBoards(); });
  let id = 0;
  const post = (body, headers = {}) => fetch(address, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const message = (method, params = {}, meta = {}) => ({ jsonrpc: '2.0', id: ++id, method, params: { ...params, _meta: { ...about, ...meta } } });
  const ask = (method, params, headers = {}, meta) => post(message(method, params, meta), { 'mcp-protocol-version': now, 'mcp-method': method, ...(params?.name ? { 'mcp-name': params.name } : {}), ...headers });
  const use = async (name, args) => look((await (await ask('tools/call', { name, arguments: args })).json()).result);

  // Another web page, or another name for this computer, must not get in.
  assert.equal((await ask('tools/list', {}, { origin: 'http://example.com' })).status, 403);
  assert.equal(await new Promise((ok, no) => request({ port, host: '127.0.0.1', path: '/mcp', method: 'POST', headers: { host: 'evil.example:80', 'content-type': 'application/json' } }, r => { r.resume(); ok(r.statusCode); }).on('error', no).end('{}')), 403);
  assert.equal((await post(message('tools/list'), { 'content-type': 'text/plain' })).status, 415);
  const get = await fetch(address); assert.deepEqual([get.status, get.headers.get('allow')], [405, 'POST']);

  const listed = await ask('tools/list'); assert.equal(listed.status, 200); assert.match(listed.headers.get('content-type'), /application\/json/); assert.equal((await listed.json()).result.tools.length, Object.keys(tools).length);
  const code = async (answer, status) => { const r = await answer; assert.equal(r.status, status); return (await r.json()).error.code; };
  assert.equal(await code(ask('tools/list', {}, { 'mcp-method': 'tools/call' }), 400), -32020);
  assert.equal(await code(ask('tools/call', { name: 'stop_board' }, { 'mcp-name': 'read_board' }), 400), -32020);
  assert.equal(await code(ask('tools/list', {}, { 'mcp-protocol-version': '2025-06-18' }), 400), -32020);
  assert.equal(await code(post(message('tools/list')), 400), -32020);
  assert.equal(await code(ask('tools/list', {}, { 'mcp-protocol-version': '2099-01-01' }, { [`${P}protocolVersion`]: '2099-01-01' }), 400), -32022);
  assert.equal(await code(ask('prompts/list'), 404), -32601);
  assert.equal(await code(post('{'), 400), -32700);
  assert.equal((await ask('tools/call', { name: 'stop_board', arguments: {} }, { 'mcp-name': `=?base64?${Buffer.from('stop_board').toString('base64')}?=` })).status, 200);
  // An older client: "initialize", then messages with only the version in the header.
  const hello = await (await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } })).json();
  assert.equal(hello.result.protocolVersion, '2025-06-18');
  assert.equal((await post({ jsonrpc: '2.0', method: 'notifications/initialized' }, { 'mcp-protocol-version': '2025-06-18' })).status, 202);
  assert.ok((await (await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'mcp-protocol-version': '2025-06-18' })).json()).result.tools.length);
  assert.equal((await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' }, { 'mcp-protocol-version': '1999-01-01' })).status, 400);

  await use('write_project', { project: 'over-http', files: [{ name: 'sketch.ino', text: lamp }], circuit });
  const started = await use('start_board', { project: 'over-http' });
  assert.ok(started.serial.includes('Ready'), started.text);
  const watch = new URL(started.watch); assert.equal(watch.port, String(port));
  // The page sees what came before, and closing it does not stop the board.
  const page = new AbortController(), events = await fetch(`http://127.0.0.1:${port}/api/events?session=${watch.searchParams.get('board')}`, { signal: page.signal }), reader = events.body.getReader();
  let seen = ''; await until(async () => { seen += Buffer.from((await reader.read()).value).toString(); return seen.includes('Ready') && seen.includes('"running"'); }, 'the first events');
  page.abort(); await sleep(100);
  assert.equal((await use('read_board', {})).status, 'running');
  // With a progress token the answer is a stream. When the client closes it, the call is over.
  const stream = await ask('tools/call', { name: 'run_test', arguments: { project: 'examples/02-button' } }, {}, { progressToken: 7 });
  const all = await stream.text();
  assert.ok(/text\/event-stream|application\/json/.test(stream.headers.get('content-type')) && all.includes('"ok":true'), all);
  const gone = new AbortController();
  const waiting = fetch(address, { method: 'POST', signal: gone.signal, headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': now, 'mcp-method': 'tools/call', 'mcp-name': 'run_steps' }, body: JSON.stringify(message('tools/call', { name: 'run_steps', arguments: { steps: [{ wait: 'never comes', within: 30000 }] } })) }).catch(() => 'closed');
  await sleep(200); gone.abort(); assert.equal(await waiting, 'closed');
  const began = Date.now(); assert.ok((await use('run_steps', { steps: [{ pin: 'D4' }] })).ok); assert.ok(Date.now() - began < 5000);
  await use('stop_board', {});
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/events?session=${watch.searchParams.get('board')}`)).status, 400);
});
