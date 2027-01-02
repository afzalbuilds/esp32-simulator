// When does a Start need the compiler, and when not? A program that is older than its sketch or its libraries would be the worst answer.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The libraries of these tests are in a folder of their own. What was compiled before is used again.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), folder = mkdtempSync(join(tmpdir(), 'simulator-build-')), windows = process.platform === 'win32';
process.env.SIMULATOR_CACHE ||= join(process.env.SIMULATOR_DATA || root, '.cache');
process.env.SIMULATOR_DATA = folder;
after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const put = (file, text) => { const at = join(folder, file); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text); return at; };
// A small program in front of the compiler. It gives the answer about the headers of the file $LATE only after the answer about another file, and before it compiles the file $CHANGE, it takes $WITH in place of its header. Windows does not start a script in place of a program.
if (!windows) process.env.CXX = (() => {
  const at = put('late-compiler', `#!/bin/sh
for last; do :; done
case " $* " in
  *" -M "*) ;;
  *" -c "*) if [ -n "$CHANGE" ]; then case " $* " in *"/$CHANGE.cpp "*) cp "$WITH" "$HEADER";; esac; fi; exec ${process.env.CXX || 'c++'} "$@";;
  *) exec ${process.env.CXX || 'c++'} "$@";;
esac
${process.env.CXX || 'c++'} "$@" > "$0.$$"; code=$?
if [ -n "$LATE" ]; then case "$last" in
  *"$LATE") n=0; while [ ! -e "$0.first" ] && [ $n -lt 50 ]; do sleep 0.1; n=$((n+1)); done; sleep 0.3;;
  *) : > "$0.first";;
esac; fi
cat "$0.$$"; rm -f "$0.$$"; exit $code
`);
  rmSync(`${at}.first`, { force: true }); execFileSync('chmod', ['+x', at]);
  return at;
})();
const { build, missingIn, starts } = await import('../server/build.mjs'), { Session } = await import('../server/session.mjs');
const script = { skip: windows && 'Windows does not start a script in place of the compiler' }, none = { headers: 0, compile: 0, link: 0 };

/** A library with one header and one source file. */
const library = (name, header = '', source = '') => {
  put(`libraries/${name}/library.properties`, `name=${name}\nversion=1.0.0\n`);
  put(`libraries/${name}/src/${name}.h`, `#pragma once\nint ${name}();\n${header}`);
  put(`libraries/${name}/src/${name}.cpp`, `#include "${name}.h"\n${source}\nint ${name}() { return 1; }\n`);
};
/** Builds, and says what the compiler had to do for it. has: is this text in the program? */
async function built(files, dir, options) {
  const before = { ...starts }, r = await build(files, join(folder, 'work', dir), undefined, options);
  return { ...r, starts: Object.fromEntries(Object.entries(starts).map(([what, n]) => [what, n - before[what]])), has: text => readFileSync(r.binary).includes(text) };
}
/** A text that the compiler cannot hide in its commands, because it is long. */
const text = name => `this is the text with the name ${name}, as it is now`;

test('the missing headers come in the order of the files, also when the answers come in another order', async () => {
  const give = {}, asked = missingIn(['a', 'b', 'c'], f => new Promise(r => { give[f] = r; }));
  for (const [f, list] of [['c', ['both.h', 'c.h']], ['b', ['b.h']], ['a', ['a.h', 'both.h']]]) { give[f](list); await new Promise(setImmediate); }
  assert.deepEqual([...await asked], [['a.h', 'a'], ['both.h', 'a'], ['b.h', 'b'], ['c.h', 'c']]);
});

test('the libraries keep their order, so no file of a library is compiled again', script, async () => {
  library('TutsTestOne'); library('TutsTestTwo');
  const files = { 'sketch.ino': '#include <TutsTestOne.h>\nvoid setup() { TutsTestOne(); }\nvoid loop() {}\n', 'second.cpp': '#include <TutsTestTwo.h>\nint second() { return TutsTestTwo(); }\n' };
  try {
    for (const late of ['sketch.ino.cpp', 'second.cpp']) {   // the last answer is about this file
      process.env.LATE = late; rmSync(`${process.env.CXX}.first`, { force: true });
      const r = await built({ ...files, 'sketch.ino': `${files['sketch.ino']}// ${late}\n` }, 'order');
      assert.ok(r.ok, JSON.stringify(r.errors));
      assert.deepEqual(r.libraries, ['TutsTestOne 1.0.0', 'TutsTestTwo 1.0.0']);
      if (late === 'second.cpp') assert.equal(r.starts.compile, 2, 'only the two files of the sketch');
    }
  } finally { delete process.env.LATE; }
});

test('nothing changed: the program is ready without the compiler, with the same warnings and libraries', async () => {
  library('TutsTestSame', `#define SAME_TEXT "${text('same')}"`);
  const files = { 'sketch.ino': '#include <TutsTestSame.h>\nvoid setup() {\n  int r = TutsTestSame(), g = 20;\n  uint8_t color[] = { r, g };\n  Serial.println(color[1]);\n  Serial.println(SAME_TEXT);\n}\nvoid loop() {}\n' };
  const first = await built(files, 'same');
  assert.ok(first.ok, JSON.stringify(first.errors)); assert.ok(!first.same); assert.equal(first.starts.link, 1); assert.ok(first.has(text('same')));
  assert.equal(first.warnings[0]?.line, 4);
  for (let i = 0; i < 2; i++) {
    const r = await built(files, 'same');
    assert.equal(r.same, true); assert.deepEqual(r.starts, none);
    for (const key of ['ok', 'binary', 'warnings', 'libraries', 'errors']) assert.deepEqual(r[key], first[key], key);
  }
});

test('whatever changes, the program is a new one', async t => {
  const outside = put('elsewhere/outside.h', `#define OUTSIDE "${text('outside 1')}"\n`), one = (name, more = '') => library('TutsTestNew', `#define NEW_TEXT "${text(name)}"\n${more}`, `const char *newText() { return NEW_TEXT; }`);
  const look = '#if __has_include("TutsTestLook.h")\n#define LOOK "' + text('look yes') + '"\n#else\n#define LOOK "' + text('look no') + '"\n#endif\n';
  one('header 1', look); library('Another TutsTestPick', `#define PICK "${text('pick 1')}"`);
  put('libraries/Another TutsTestPick/src/TutsTestPick.h', readFileSync(join(folder, 'libraries/Another TutsTestPick/src/Another TutsTestPick.h'), 'utf8').replace(/int .*\n/, '')); rmSync(join(folder, 'libraries/Another TutsTestPick/src/Another TutsTestPick.cpp'));
  const sketch = `#include <TutsTestNew.h>\n#include <TutsTestPick.h>\n#include "${outside.replaceAll('\\', '/')}"\n#include "notes.h"\nconst char *newText();\nconst char *model = ARDUINO_BOARD;\nvoid setup() { for (const char *t : { NEW_TEXT, LOOK, PICK, OUTSIDE, NOTES, SECRET_KEY, "${text('sketch 1')}", newText(), model }) Serial.println(t); TutsTestNew(); }\nvoid loop() {}\n`;
  let files = { 'sketch.ino': sketch, 'notes.h': `#define NOTES "${text('notes 1')}"\n`, 'arduino_secrets.h': `#define SECRET_KEY "${text('key 1')}"\n` }, options = {}, last = await built(files, 'new', options);
  assert.ok(last.ok, JSON.stringify(last.errors));
  const now = ['header 1', 'look no', 'pick 1', 'outside 1', 'notes 1', 'key 1', 'sketch 1'];
  const change = (file, from, to) => { files = { ...files, [file]: files[file].replace(text(from), text(to)) }; };
  for (const [what, job, was, is] of [
    ['the sketch', () => change('sketch.ino', 'sketch 1', 'sketch 2'), 'sketch 1', 'sketch 2'],
    ['another file of the sketch', () => change('notes.h', 'notes 1', 'notes 2'), 'notes 1', 'notes 2'],
    ['a key', () => change('arduino_secrets.h', 'key 1', 'key 2'), 'key 1', 'key 2'],
    ['one more file', () => { files = { ...files, 'more.cpp': `extern const char *const more = "${text('more')}";\n` }; }],
    ['one file less', () => { const { 'more.cpp': _, ...rest } = files; files = rest; }],
    ['another board', () => { options = { model: 'XIAO ESP32C3' }; }],
    ['another Partition Scheme', () => { options = { ...options, scheme: 'Huge APP (3MB No OTA/1MB SPIFFS)' }; }],
    ['a header of a library', () => one('header 2', look), 'header 1', 'header 2'],
    ['a source file of a library', () => put('libraries/TutsTestNew/src/TutsTestNew.cpp', `#include "TutsTestNew.h"\nint TutsTestNew() { Serial.println("${text('source')}"); return 2; }\nconst char *newText() { return NEW_TEXT; }\n`.replace('"TutsTestNew.h"', '<Arduino.h>\n#include "TutsTestNew.h"')), undefined, 'source'],
    ['a new file of a library that only looks for it', () => put('libraries/TutsTestNew/src/TutsTestLook.h', ''), 'look no', 'look yes'],
    ['a header from any other folder', () => put('elsewhere/outside.h', `#define OUTSIDE "${text('outside 2')}"\n`), 'outside 1', 'outside 2'],
    ['a new library that fits better', () => { library('TutsTestPick', `#define PICK "${text('pick 2')}"`); }, 'pick 1', 'pick 2'],
    ['this library is gone again', () => rmSync(join(folder, 'libraries/TutsTestPick'), { recursive: true }), 'pick 2', 'pick 1'],
    ['a new version of a library', () => put('libraries/TutsTestNew/library.properties', 'name=TutsTestNew\nversion=1.0.1\n')],
    ['a folder for the compiler', () => { process.env.CPATH = join(root, 'docs'); }],
    ['another check', () => { process.env.SIMULATOR_CHECK = 'nothing'; }],
    ['the program is gone', () => rmSync(last.binary)],
    ['the program is another one', () => writeFileSync(last.binary, 'x')],
    ['the note about it is damaged', () => writeFileSync(join(folder, 'work/new/.last.json'), '{"state":')],
    ['the note about it is empty', () => writeFileSync(join(folder, 'work/new/.last.json'), '{}')]
  ]) await t.test(what, async () => {
    job();
    try {
      const r = await built(files, 'new', options);
      assert.ok(r.ok, JSON.stringify(r.errors)); assert.ok(!r.same, 'a new build'); assert.equal(r.starts.link, 1);
      if (was) now.splice(now.indexOf(was), 1, is); else if (is) now.push(is);
      for (const t of now) assert.ok(r.has(text(t)), `"${t}" is in the program`);
      if (was) assert.ok(!r.has(text(was)), `"${was}" is not in the program any more`);
      const again = await built(files, 'new', options);
      assert.equal(again.same, true, 'and then it is ready'); assert.deepEqual(again.starts, none);
      last = r;
    } finally { delete process.env.CPATH; delete process.env.SIMULATOR_CHECK; }
  });
});

test('after a mistake, the program of the text before it is still right', async () => {
  const good = { 'sketch.ino': `void setup() { Serial.println("${text('good')}"); }\nvoid loop() {}\n` };
  assert.ok((await built(good, 'mistake')).ok);
  const wrong = await built({ 'sketch.ino': good['sketch.ino'].replace(';', '') }, 'mistake');
  assert.equal(wrong.ok, false); assert.ok(!wrong.same); assert.ok(wrong.errors.length);
  assert.equal((await built({ 'sketch.ino': good['sketch.ino'].replace(';', '') }, 'mistake')).ok, false, 'a mistake is never "nothing changed"');
  const back = await built(good, 'mistake');
  assert.equal(back.same, true); assert.ok(back.has(text('good')));
  // Here the linker finds the mistake. It may have deleted the program.
  assert.equal((await built({ 'sketch.ino': good['sketch.ino'].replace('void loop() {}', '') }, 'mistake')).ok, false);
  const again = await built(good, 'mistake');
  assert.ok(again.ok); assert.ok(!again.same); assert.ok(again.has(text('good')));
});

test('two builds in one folder: the program is the one of the last', async () => {
  const sketch = n => ({ 'sketch.ino': `void setup() { Serial.println("${text(`number ${n}`)}"); }\nvoid loop() {}\n` });
  const all = await Promise.all([1, 2, 3].map(n => built(sketch(n), 'two')));
  assert.ok(all.every(r => r.ok)); assert.ok(all[2].has(text('number 3')));
  const r = await built(sketch(3), 'two');
  assert.equal(r.same, true); assert.ok(r.has(text('number 3')));
});

test('somebody changes a library while the compiler works', script, async () => {
  const header = name => `#pragma once\nint TutsTestWhile();\n#define WHILE_TEXT "${text(name)}"\n`, file = join(folder, 'libraries/TutsTestWhile/src/TutsTestWhile.h'), files = { 'sketch.ino': '#include <TutsTestWhile.h>\nvoid setup() { TutsTestWhile(); }\nvoid loop() {}\n' };
  library('TutsTestWhile', '', '#include <Arduino.h>\nstatic int say() { Serial.println(WHILE_TEXT); return 1; }\nstatic int said = say();'); writeFileSync(file, header('while 1'));
  Object.assign(process.env, { CHANGE: 'TutsTestWhile', WITH: put('elsewhere/while.h', header('while 2')), HEADER: file });
  try { const r = await built(files, 'while'); assert.ok(r.ok, JSON.stringify(r.errors)); assert.ok(r.has(text('while 2')), 'the compiler saw the new text'); } finally { for (const name of ['CHANGE', 'WITH', 'HEADER']) delete process.env[name]; }
  const next = await built(files, 'while');
  assert.ok(!next.same, 'the next start sees the change'); assert.ok(next.has(text('while 2')));
  writeFileSync(file, header('while 1'));   // back to the first text: what the compiler made at that time must not count for it
  const back = await built(files, 'while');
  assert.ok(back.has(text('while 1'))); assert.ok(!back.has(text('while 2')));
});

test('a board starts again without a new build, and says so', async () => {
  const s = new Session('t-same', 't-same'), events = [], until = async ok => { for (const end = Date.now() + 15000; !ok(); await new Promise(r => setTimeout(r, 10))) assert.ok(Date.now() < end, 'waited too long'); };
  s.on('event', e => events.push(e));
  try {
    for (const same of [false, true]) {
      events.length = 0;
      const r = await s.run({ 'sketch.ino': 'void setup() { Serial.begin(115200); Serial.println("here I am"); }\nvoid loop() { delay(10); }\n' });
      assert.ok(r.ok, JSON.stringify(r.errors)); assert.equal(events.find(e => e.type === 'build').same, same);
      await until(() => events.filter(e => e.type === 'serial').map(e => e.text).join('').includes('here I am'));
    }
  } finally { await s.close(); }
  assert.ok(!existsSync(s.dir), 'the folder is gone with the window');
});
