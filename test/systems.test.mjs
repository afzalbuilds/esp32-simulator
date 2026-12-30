// What Windows, Linux and macOS say in different words. These tests need none of the other systems.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { arduinoFolder, knownHeaders, missingHeaders, readErrors, root, undefinedNames } from '../server/build.mjs';
import { explainHeader } from '../server/explain.mjs';
import { openBridge } from '../server/netbridge.mjs';
import { crashReason } from '../server/session.mjs';
import { toCpp } from '../server/sketch.mjs';

test('the list of missing headers, also with spaces and Windows paths', () => {
  assert.deepEqual(missingHeaders('sketch.ino.o: C:/Users/name\\ B/src/sketch.ino.cpp \\\n  C:/Users/name\\ B/include/Arduino.h DHT.h \\\n  utility/x.h\n'), ['DHT.h', 'utility/x.h']);
  assert.deepEqual(missingHeaders('sketch.ino.o: /home/name\\ b/sketch.ino.cpp WiFiManager.h\n'), ['WiFiManager.h']);
});

test('every library of the examples is known by its name', () => {
  // On a computer without this library the page names it, and the tests leave the example out.
  let checked = 0;
  for (const place of ['examples', 'test/sketches']) for (const name of readdirSync(join(root, place))) {
    const dir = join(root, place, name), files = existsSync(join(dir, 'sketch.ino')) ? readdirSync(dir) : [];
    for (const file of files.filter(f => /\.(ino|cpp|h)$/.test(f))) for (const [, header] of readFileSync(join(dir, file), 'utf8').matchAll(/^\s*#\s*include\s*[<"]([^>"]+\.h)[>"]/gm))
      assert.ok(knownHeaders[header] || explainHeader(header) || header === 'arduino_secrets.h' || existsSync(join(root, 'runtime/include', header)) || existsSync(join(dir, header)), `${header} of ${name}`), checked++;
  }
  assert.ok(checked > 50, `only ${checked} headers`);
});

test('the libraries can be installed with only the files that the Dockerfile has at that moment', t => {
  if (!existsSync(join(root, 'Dockerfile'))) return;   // in the container itself
  const step = readFileSync(join(root, 'Dockerfile'), 'utf8').split(/^FROM /m).find(s => s.startsWith('tools AS libraries')), dir = mkdtempSync(join(tmpdir(), 'simulator-step-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const names = [...step.matchAll(/^COPY (.+) \S+$/gm)].flatMap(m => m[1].split(' '));
  assert.ok(names.includes('server'), names.join(' '));
  for (const name of names) cpSync(join(root, name), join(dir, name), { recursive: true });
  const r = spawnSync(process.execPath, ['simulator.mjs', '--install'], { cwd: dir, encoding: 'utf8' });   // without a name it installs nothing
  assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /Which library/);
});

test('compiler errors of Clang and GCC', () => {
  assert.deepEqual(readErrors("C:/Users/name B/src/sketch.ino:2:21: error: expected ';' after expression\n", 'sketch.ino.cpp').map(e => [e.file, e.line, e.text]), [['sketch.ino', 2, "expected ';' after expression"]]);
  assert.deepEqual(readErrors("sketch.ino:2:21: error: expected ';' before '}' token\nsketch.ino:7: warning: unused [-Wunused-value]\n", 'sketch.ino.cpp').map(e => [e.kind, e.line, e.text]), [['error', 2, "expected ';' before '}' token"], ['warning', 7, 'unused']]);
});

test('a missing loop() in the words of four linkers', () => {
  for (const text of ['Undefined symbols for architecture arm64:\n  "loop()", referenced from:\n      _main in core.o', "core.cpp:(.text+0x1): undefined reference to `loop()'", "ld.exe: core.o:core.cpp:(.text+0x1): undefined reference to 'loop()'", 'ld.lld: error: undefined symbol: loop()\n>>> referenced by core.o'])
    assert.deepEqual(undefinedNames(text), ['loop()'], text);
});

test('why a sketch crashed: signals, and the numbers of Windows', () => {
  assert.match(crashReason(null, 'SIGSEGV', false), /memory/);
  assert.match(crashReason(0xC0000005, null, true), /memory/);
  assert.match(crashReason(0xC0000094, null, true), /zero/);
  assert.match(crashReason(0xC00000FD, null, true), /again and again/);
  assert.equal(crashReason(0xC0000142, null, true), 'Code 0xc0000142.');
  for (const [code, windows] of [[0, true], [75, true], [0, false], [75, false], [1, false]]) assert.ok(!crashReason(code, null, windows));
});

test('the folder of the Arduino IDE', () => {
  assert.equal(arduinoFolder('board_manager:\n    additional_urls: []\ndirectories:\n    builtin:\n        libraries: C:\\x\n    data: C:\\Users\\a\\AppData\\Local\\Arduino15\n    user: C:\\Users\\a\\OneDrive\\Dokumente\\Arduino\r\nlibrary:\n    user: no\n'), 'C:\\Users\\a\\OneDrive\\Dokumente\\Arduino');
  assert.equal(arduinoFolder('directories:\n  user: "/home/name b/Arduino"\n'), '/home/name b/Arduino');
  assert.equal(arduinoFolder('logging:\n  user: x\n'), '');
});

test('a sketch with the line ends of Windows', () => {
  assert.equal(toCpp('s.ino', 'void setup() {}\r\n#define A \\\r\n 1\r\nvoid loop() { go(); }\r\nvoid go() {}\r\n'), toCpp('s.ino', 'void setup() {}\n#define A \\\n 1\nvoid loop() { go(); }\nvoid go() {}\n'));
});

test('without the password nobody gets a connection', async t => {
  let channels = 0;
  const b = openBridge(() => true, () => channels++); t.after(() => b.close());
  await b.ready;
  const answer = line => new Promise(done => { let text = ''; const s = net.connect(b.port, '127.0.0.1', () => s.write(line)); s.on('data', d => { text += d; }); s.on('error', () => {}); s.on('close', () => done(text)); });
  assert.equal(await answer('POST / HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n'), '');
  assert.equal(await answer('wrong channel\n'), '');
  assert.equal(await answer(` channel\n`), '');
  assert.match(await answer(`${b.token} tcp ${Buffer.from('127.0.0.1').toString('hex')} 1 -\n`), /^no the server refused the connection/);
  assert.equal(channels, 0);
});
