// The command "--test": which projects it finds, what it prints, its reports, and what it hides. docs/TESTING.md explains it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { root } from '../server/build.mjs';
import { runTest } from '../server/steps.mjs';

const top = realpathSync(mkdtempSync(join(tmpdir(), 'simulator-testing-'))), data = join(top, 'data'), work = join(top, 'work');
after(() => rmSync(top, { recursive: true, force: true, maxRetries: 5 }));
const put = (path, text) => { const file = join(top, path); mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, typeof text === 'string' ? text : JSON.stringify(text)); };
/** Runs the simulator like a person in a terminal, in the folder "work". */
function run(args, env = {}) {
  const child = spawn(process.execPath, [join(root, 'simulator.mjs'), ...args], { cwd: work, env: { ...process.env, GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '', GITHUB_WORKSPACE: '', SIMULATOR_DATA: data, ...env }, windowsHide: true }), r = { out: '', err: '' };
  child.stdout.on('data', d => { r.out += d; }); child.stderr.on('data', d => { r.err += d; });
  return Object.assign(new Promise(done => child.on('close', code => done({ ...r, code }))), { child });
}
const starts = `#include <Preferences.h>\nPreferences p;\nvoid setup() { Serial.begin(9600); p.begin("a"); int n = p.getInt("n") + 1; p.putInt("n", n); Serial.printf("start %d reason %d\\n", n, esp_reset_reason()); }\nvoid loop() { delay(10); }\n`;
put('work/starts/starts.ino', starts);
put('work/starts/test.json', { tests: [{ name: 'the first start', steps: [{ wait: 'start 1 reason 1' }] }, { name: 'a voltage dip', steps: [{ wait: 'start 1' }, { break: 'power' }, { wait: 'start 2 reason 9' }] }] });

test('finds projects by folder and by name, starts each test with an empty board, and writes reports', async () => {
  cpSync(join(root, 'examples', '02-button'), join(work, 'deep', 'er', 'button'), { recursive: true });
  put('work/.hidden/no/test.json', '{'); put('work/node_modules/no/test.json', '{');
  put('data/projects/mine/sketch.ino', starts); put('data/projects/mine/test.json', { steps: [{ wait: 'start 1' }] });
  const [all, twice, mine] = [await run(['--test', '.', '--junit', 'reports/a.xml', '--json=reports/a.json']), await run(['--test', 'starts', 'examples/01-blink', 'starts']), await run(['--test'])];
  assert.equal(all.code, 0, all.out + all.err);
  assert.match(all.out, /ok {6}starts: a voltage dip \(3 steps, [\d.]+ s\)/); assert.match(all.out, /ok {6}button \(\d+ steps/); assert.match(all.out, /3 of 3 tests passed\./);
  const report = JSON.parse(readFileSync(join(work, 'reports', 'a.json'), 'utf8')), xml = readFileSync(join(work, 'reports', 'a.xml'), 'utf8');
  assert.deepEqual([report.ok, report.passed, report.failed, report.tests.map(t => t.folder)], [true, 3, 0, ['deep/er/button', 'starts', 'starts']]);
  assert.match(xml, /<testsuites name="Tuts ESP32 Simulator" tests="3" failures="0"/); assert.match(xml, /<testsuite name="starts" tests="2"[^]*<testcase classname="starts" name="a voltage dip" time="[\d.]+"\/>/);
  assert.equal(twice.code, 0); assert.match(twice.out, /3 of 3 tests passed/);   // the same folder counts once
  assert.equal(mine.code, 0); assert.match(mine.out, /ok {6}mine \(1 step,[^]*1 of 1 tests passed/);
  assert.ok(!readdirSync(join(data, '.cache', 'flash')).some(f => f.startsWith('test-')), 'nothing stays in the memory of the boards');
  assert.deepEqual(readdirSync(join(work, 'starts')).sort(), ['starts.ino', 'test.json']);
});

test('two boards run two projects, and a broker of the test brings their messages', async t => {
  const mqtt = (topic, loop) => `#include <ArduinoMqttClient.h>\n#include <WiFi.h>\nWiFiClient net; MqttClient mqtt(net);\nvoid take(int) { String t = mqtt.messageTopic(); Serial.println(t + " = " + mqtt.readString()); }\nvoid setup() {\n  Serial.begin(115200); mqtt.onMessage(take); WiFi.begin("Simulator-WiFi", "12345678"); while (WiFi.status() != WL_CONNECTED) delay(50);\n  Serial.println(mqtt.connect("broker.example.com", 1883) ? "connected" : "no broker"); mqtt.subscribe("${topic}");\n}\nvoid loop() { mqtt.poll(); ${loop} delay(20); }\n`;
  put('pair/ask/ask.ino', mqtt('pair/+/answer', 'static bool said; if (!said && millis() > 1500) { said = true; mqtt.beginMessage("pair/ask", true); mqtt.print("how warm"); mqtt.endMessage(); }'));
  put('pair/reply/sketch.ino', mqtt('pair/#', '')); put('pair/reply/circuit.json', { parts: [{ id: 'board', type: 'board', x: 0, y: 0, props: { model: 'XIAO ESP32C3' } }], wires: [] });
  const more = { others: ['reply'], answers: { 'broker.example.com:1883': { mqtt: true } } };
  put('pair/ask/test.json', { ...more, tests: [
    { name: 'talk', steps: [{ wait: 'connected', within: 9000 }, { board: 2, wait: 'connected', within: 9000 }, { board: 2, wait: 'pair/ask = how warm', within: 9000 }, { mqtt: 'pair/+', has: 'warm' }, { publish: 'pair/7/answer', text: '21' }, { wait: 'pair/7/answer = 21' }, { never: 'pair/ask', for: 300 }] },
    { name: 'kept', steps: [{ publish: 'pair/old', text: 'from before', keep: true }, { board: 2, wait: 'pair/old = from before', within: 12000 }] },
    { name: 'nobody listens', steps: [{ publish: 'other/topic', within: 300 }] },
    { name: 'no such project', others: ['nothing'], steps: [{ pause: 1 }] }] });
  const r = await run(['--test', join(top, 'pair', 'ask')]);
  if (r.out.includes('Library missing: ArduinoMqttClient')) return t.skip('library missing: ArduinoMqttClient');
  assert.match(r.out, /ok {6}ask: talk/, r.out + r.err); assert.match(r.out, /ok {6}ask: kept/, r.out);
  assert.match(r.out, /FAILED {2}ask: nobody listens: .*no board has subscribed to other\/topic/); assert.match(r.out, /FAILED {2}ask: no such project: .*there is no project "nothing" next to this one/);
});

test('a test begins with an empty memory card, too, and the memory of other projects stays', async () => {
  cpSync(join(root, 'examples', '36-data-logger'), join(work, 'card'), { recursive: true });
  put('work/card/sketch.ino', `#include <SD.h>\nvoid setup() {\n  Serial.begin(115200); SD.begin(5);\n  File f = SD.open("/a.txt", FILE_APPEND); f.println("x"); f.close();\n  f = SD.open("/a.txt"); Serial.printf("lines %u\\n", (unsigned)f.size() / 3); f.close();\n}\nvoid loop() { delay(10); }\n`);
  put('work/card/test.json', { tests: [1, 2].map(n => ({ name: `card ${n}`, steps: [{ wait: 'lines 1' }, { restart: true }, { wait: 'lines 2' }] })) });
  put('data/.cache/flash/test-card.txt', 'of another project'); put('data/.cache/flash/test-card/sd-card1/a.txt', 'keep');
  const r = await run(['--test', 'card']);
  assert.equal(r.code, 0, r.out + r.err); assert.match(r.out, /2 of 2 tests passed/);
  assert.equal(readFileSync(join(data, '.cache', 'flash', 'test-card', 'sd-card1', 'a.txt'), 'utf8'), 'keep'); assert.ok(existsSync(join(data, '.cache', 'flash', 'test-card.txt')));
  rmSync(join(data, '.cache', 'flash'), { recursive: true });
});

test('a failed test says where and why, and GitHub gets marks for the lines', async () => {
  put('bad/line/line.ino', 'void setup() {\n  int a = 1\n}\nvoid loop() {}\n'); put('bad/line/test.json', { steps: [{ wait: 'x' }] });
  put('bad/library/a.ino', '#include <NoSuchThing.h>\nvoid setup() {}\nvoid loop() {}\n'); put('bad/library/test.json', { steps: [{ wait: 'x' }] });
  put('bad/json/a.ino', starts); put('bad/json/test.json', '{"steps":');
  put('bad/step/a.ino', starts); put('bad/step/test.json', { steps: [{ jump: 1 }] });
  put('bad/none/a.ino', starts); put('bad/none/test.json', { tests: [] });
  put('bad/empty/test.json', { steps: [{ wait: 'x' }] });
  put('bad/say/say.ino', 'void setup() { Serial.begin(115200); Serial.println("::error::a trick ##[error]too \\x1b[31m & <b>"); }\nvoid loop() { delay(10); }\n'); put('bad/say/test.json', { steps: [{ wait: 'trick' }, { wait: 'more', within: 200 }] });
  const summary = join(top, 'summary.md'), r = await run(['--test', join(top, 'bad'), '--junit', '-'], { GITHUB_ACTIONS: 'true', GITHUB_WORKSPACE: top, GITHUB_STEP_SUMMARY: summary });
  assert.equal(r.code, 1);
  for (const line of [/FAILED {2}json: test\.json is not right JSON/, /FAILED {2}step: test\.json, step 1: a step has no word "jump"/, /FAILED {2}none: test\.json has no tests/, /FAILED {2}empty: This folder has no sketch/, /FAILED {2}say: step 2: "more" did not come/, /Step 2: \{"wait":"more","within":200\}/, /0 of 7 tests passed/]) assert.match(r.err, line);
  assert.match(r.err, /^::error file=bad\/line\/line\.ino,line=[23],title=line::expected .*';'/m);   // GCC names the line after it
  assert.match(r.err, /^::error file=bad\/say\/test\.json,title=say::step 2: /m);
  // What a sketch says never becomes a command for GitHub or for the terminal.
  assert.deepEqual(r.err.split('\n').filter(l => /::error|##\[/.test(l) && !l.startsWith('::error file=bad/')), []);
  assert.ok(!r.err.includes('\x1b'));
  assert.match(r.out, /^<\?xml/); assert.match(r.out, /<testsuites name="Tuts ESP32 Simulator" tests="7" failures="7"/); assert.match(r.out, /<system-out>[^]*a trick[^]*&amp; &lt;b&gt;/); assert.ok(!r.out.includes('\x1b'));
  assert.match(readFileSync(summary, 'utf8'), /0 of 7 tests passed[^]*\| ❌ \| line \| [\d.]+ \| The sketch does not compile\. \|/);
});

test('a failed test has cleaned up when it ends, so a second try can use the same folder', async () => {
  const project = { name: 'again', files: { 'again.ino': 'void setup() { Serial.begin(115200); Serial.println("here"); }\nvoid loop() { delay(10); }\n' }, circuit: { parts: [{ id: 'board', type: 'board', props: {} }], wires: [] } };
  let dir; const once = text => runTest({ id: `again-${process.pid}`, name: 'again', project, test: { steps: [{ wait: text, within: 300 }] }, fresh: true, made: ([b]) => { dir = () => b.s.dir; } });
  for (let i = 0; i < 3; i++) {
    assert.match((await once('never')).error, /"never" did not come/); assert.ok(dir() && !existsSync(dir()), 'the folder is gone');
    const r = await once('here'); assert.equal(r.ok, true, r.error);
  }
});

test('a long report arrives complete, also when somebody reads it slowly', async () => {
  put('big/a/a.ino', 'void setup( {'); put('big/a/test.json', { tests: [{ name: 'x'.repeat(2e5), steps: [{ wait: 'x' }] }] });
  const child = spawn(process.execPath, [join(root, 'simulator.mjs'), '--test', join(top, 'big'), '--junit', '-'], { env: { ...process.env, GITHUB_ACTIONS: '', GITHUB_STEP_SUMMARY: '', SIMULATOR_DATA: data }, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  await new Promise(r => setTimeout(r, 3000));   // longer than the test needs
  let text = '';
  for await (const piece of child.stdout) text += piece;
  assert.ok(text.length > 2e5 && text.trimEnd().endsWith('</testsuites>'), `only ${text.length} letters`);
});

test('the keys do not get into the output or a report', async () => {
  const key = 'Very-secret-\\"4711', plain = 'Very-secret-"4711';
  put('data/secrets/keys.h', `#define SECRET_X "${key}"\n`); put('data/secrets/other.h', '#define SECRET_Y "Another-one-0815"\n');
  put('keys/keys/keys.ino', '#include "arduino_secrets.h"\nvoid setup() { Serial.begin(115200); Serial.println(SECRET_X); for (char c : String(SECRET_X)) { Serial.print(c); delay(2); } Serial.println("\\nAnother-one-0815 end"); }\nvoid loop() { delay(10); }\n');
  put('keys/keys/test.json', { steps: [{ wait: 'end' }, { wait: 'more', within: 100 }] });
  const summary = join(top, 'summary-keys.md'), r = await run(['--test', join(top, 'keys'), '--junit', 'k.xml', '--json', 'k.json'], { GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: summary });
  assert.equal(r.code, 1);
  const all = [r.out, r.err, ...[join(work, 'k.xml'), join(work, 'k.json'), summary].map(f => readFileSync(f, 'utf8'))];
  assert.match(all[0], /••••/);
  for (const text of all) for (const word of [plain, key, 'Very-secret', '4711', 'Another-one', '0815']) assert.ok(!text.includes(word), `${word} is in ${text}`);
});

test('wrong words end with 2, a test ends at its limit, and nothing goes on after a stop', async () => {
  for (const [args, why] of [[['nowhere'], /no folder and no project "nowhere"/], [['--junit'], /--junit needs a value/], [['--colour', 'red'], /There is no option --colour/], [['--limit', '0'], /--limit is a number/], [[data], /There is no test\.json in/]]) {
    if (args[0] === data) { mkdirSync(join(top, 'empty')); args[0] = join(top, 'empty'); }
    const r = await run(['--test', ...args]);
    assert.equal(r.code, 2, `${args}: ${r.out}`); assert.match(r.err, why);
  }
  // Real hardware mode, on a computer that has nothing of it.
  const real = await run(['--test', 'starts', '--real'], { SIMULATOR_ENGINE: join(top, 'no-engine') });
  assert.equal(real.code, 2, real.out); assert.match(real.err, /^Real hardware mode is not complete on this computer\. Get it with: node simulator\.mjs --install real$/m);
  put('other/other.ino', starts); put('other/test.json', { tests: [{ model: 'XIAO ESP32C3', steps: [] }, { model: ['XIAO ESP32S3', 'XIAO ESP32S3 Sense'], steps: [] }, { model: 'No such board', steps: [] }] });
  const others = await run(['--test', join(top, 'other'), '--real'], { SIMULATOR_ENGINE: join(top, 'no-engine') });
  assert.equal(others.code, 2, others.out); assert.match(others.err, /--install real "XIAO ESP32C3" "XIAO ESP32S3 Sense"$/m);   // one board for each chip
  put('long/long.ino', `${starts}// long\n`); put('long/test.json', { steps: [{ wait: 'start 1' }, { wait: 'never', within: 60000 }] });
  const r = await run(['--test', join(top, 'long'), '--limit', '6']);
  assert.equal(r.code, 1); assert.match(r.out, /FAILED {2}long: The time for this test is over: 6 seconds/);
  const going = run(['--test', join(top, 'long')]), boards = () => existsSync(join(data, '.cache', 'flash')) && readdirSync(join(data, '.cache', 'flash')).some(f => f.startsWith('test-long-'));
  for (const end = Date.now() + 30000; !boards();) { assert.ok(Date.now() < end, 'the board starts'); await new Promise(r => setTimeout(r, 50)); }
  going.child.kill();
  await going;   // the output closes only when the sketch is gone, too
});

test('--install takes a file with names, and says when it is missing', async () => {
  put('work/none.txt', '# nothing here\n\n');
  const r = await run(['--install', 'none.txt']);
  assert.deepEqual([r.code, r.out, r.err], [0, '', '']);
});
