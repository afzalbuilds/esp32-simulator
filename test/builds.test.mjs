// Several builds at once: how many compilers work, what happens to a build that nobody wants any more, and that no half file is ever used. The compiler here is a small script that only
// copies its files and says so. It waits when a test wants it to wait, so no test hopes that a computer is fast enough.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const folder = mkdtempSync(join(tmpdir(), 'simulator-builds-')), windows = process.platform === 'win32', here = dirname(fileURLToPath(import.meta.url)), pause = ms => new Promise(r => setTimeout(r, ms));
after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const put = (file, text = '') => { const at = join(folder, file); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text); return at; };
for (const d of ['hold', 'works']) mkdirSync(join(folder, d));
// hold/<name>: the compiler waits with this file until the test deletes it. works/<name>: the number of the process that works on it. log: + and - for the beginning and the end of each one.
const tool = put('compiler', `#!/bin/sh
here='${folder}'
[ "$1" = --version ] && { echo 'A compiler for tests 1.0'; exit 0; }
out=; before=; last=; for a; do if [ "$before" = -o ]; then out=$a; elif [ "$a" != -o ]; then last=$a; fi; before=$a; done
case " $* " in *" -M "*)
  printf 'x.o: %s' "$last"
  sed -n 's/^#include [<"]\\(.*\\)[>"]$/\\1/p' "$last" | while read -r h; do for a; do case "$a" in -I*) [ -e "\${a#-I}/$h" ] && { h="\${a#-I}/$h"; break; };; esac; done; printf ' %s' "$h"; done
  echo; exit 0;;
esac
case " $* " in *" -c "*) name=$(basename "$last");; *) name=link;; esac
echo + >> "$here/log"; echo $$ > "$here/works/$name"
if [ "$name" = link ]; then
  echo half > "$out"
  for a; do case "$a" in *.o) [ "$(tail -n 1 "$a")" = end ] || { echo "half file: $a" >&2; exit 1; };; esac; done
  for a; do case "$a" in *.o) cat "$a";; esac; done >> "$out"
else echo half > "$out"; cat "$last" >> "$out"; fi
while [ -e "$here/hold/$name" ]; do sleep 0.02; done
echo end >> "$out"; echo - >> "$here/log"
`);
chmodSync(tool, 0o755);
Object.assign(process.env, { SIMULATOR_DATA: folder, SIMULATOR_CACHE: join(folder, '.cache'), SIMULATOR_COMPILERS: '2', ...(windows ? {} : { CXX: tool, CC: tool }) });
const script = { skip: windows && 'Windows does not start a script in place of the compiler' };
const { build, starts } = await import('../server/build.mjs'), { queue } = await import('../server/queue.mjs'), { launch } = await import('../server/launch.mjs'), { Session } = await import('../server/session.mjs'), { tidy } = await import('../server/http.mjs');

const ino = (text, ...includes) => `${includes.map(i => `#include <${i}.h>\n`).join('')}void setup() { Serial.println("${text}"); }\nvoid loop() {}\n`, at = name => join(folder, 'work', name);
const start = (name, files, options) => build(files, at(name), undefined, options), objects = () => readdirSync(join(folder, '.cache', 'obj'));
const hold = name => put(`hold/${name}`), release = name => rmSync(join(folder, 'hold', name)), alive = pid => { try { process.kill(pid, 0); return process.platform !== 'linux' || !/\) Z /.test(readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; } };
/** Waits until the compiler works on this file, and returns the number of its process. */
const works = async name => { const f = join(folder, 'works', name); while (!existsSync(f) || !readFileSync(f, 'utf8').trim()) await pause(5); const pid = +readFileSync(f, 'utf8'); rmSync(f); return pid; };
const library = (name, files = 1) => { put(`libraries/${name}/library.properties`, `name=${name}\nversion=1.0.0\n`); put(`libraries/${name}/src/${name}.h`, '#pragma once\n'); for (let i = 1; i <= files; i++) put(`libraries/${name}/src/${name}${i}.cpp`, `#include "${name}.h"\nint number${i};\n`); };

test('four windows at once: never more compilers than the setting says', script, async () => {
  library('TutsQueueBig', 12);
  const all = await Promise.all([1, 2, 3, 4].map(n => start(`window-${n}`, { 'sketch.ino': ino(`window ${n}`, ...(n === 1 ? ['TutsQueueBig'] : [])), 'more.cpp': `int more${n};\n` })));
  assert.deepEqual(all.map(r => r.ok), [true, true, true, true], JSON.stringify(all.flatMap(r => r.errors)));
  let now = 0, most = 0; for (const s of readFileSync(join(folder, 'log'), 'utf8').trim().split('\n')) most = Math.max(most, now += s === '+' ? 1 : -1);
  assert.equal(now, 0); assert.equal(most, 2);
  for (const [i, r] of all.entries()) assert.match(readFileSync(r.binary, 'utf8'), new RegExp(`window ${i + 1}"`));
  assert.equal(queue.free, 2);
});

test('Stop ends the compiler at once, and leaves no half file', script, async () => {
  const stop = new AbortController(); hold('slow.cpp');
  const files = { 'sketch.ino': ino('stopped'), 'slow.cpp': 'int slow;\n' }, work = start('stop', files, { signal: stop.signal }), pid = await works('slow.cpp');
  assert.ok(alive(pid)); assert.ok(objects().some(f => f.endsWith('.part')));
  stop.abort();
  const r = await work;
  assert.equal(r.ok, false); assert.equal(r.cancelled, true); assert.deepEqual(r.errors, []);
  assert.ok(!alive(pid), 'the compiler is gone');
  while (objects().some(f => f.endsWith('.part'))) await pause(5);
  assert.ok(!objects().some(f => f.startsWith('slow.cpp')), 'nothing has the name of a finished file'); assert.equal(queue.free, 2);
  release('slow.cpp');
  const again = await start('stop', files); assert.ok(again.ok); assert.match(readFileSync(again.binary, 'utf8'), /int slow/);
  assert.equal((await start('stop', files, { signal: AbortSignal.abort() })).cancelled, true);
});

test('Stop while the program is put together: the old one stays whole', script, async () => {
  const old = { 'sketch.ino': ino('the old one') }, stop = new AbortController(), first = await start('link', old); assert.ok(first.ok); rmSync(join(folder, 'works', 'link'), { force: true });
  hold('link'); const work = start('link', { 'sketch.ino': ino('the new one') }, { signal: stop.signal }); await works('link'); stop.abort();
  assert.equal((await work).cancelled, true); release('link');
  assert.match(readFileSync(first.binary, 'utf8'), /the old one/); assert.match(readFileSync(first.binary, 'utf8'), /end\n$/);
  assert.equal((await start('link', old)).same, true);
  const next = await start('link', { 'sketch.ino': ino('the new one') }); assert.ok(next.ok && !next.same); assert.match(readFileSync(next.binary, 'utf8'), /the new one/);
});

test('two builds need the same file: it is compiled once, also when the first one is stopped', script, async () => {
  library('TutsQueueShared'); hold('TutsQueueShared1.cpp');
  const stop = new AbortController(), one = start('share-1', { 'sketch.ino': ino('one', 'TutsQueueShared') }, { signal: stop.signal }), pid = await works('TutsQueueShared1.cpp'), two = start('share-2', { 'sketch.ino': ino('two', 'TutsQueueShared') });
  // The second one has compiled all its own files, and now it waits only for this one.
  while (!objects().some(f => f.startsWith('sketch.ino.cpp') && f.endsWith('.o') && readFileSync(join(folder, '.cache', 'obj', f), 'utf8').includes('"two"'))) await pause(5);
  await pause(50); stop.abort(); assert.equal((await one).cancelled, true);
  assert.ok(alive(pid), 'somebody still wants it'); const before = starts.compile; release('TutsQueueShared1.cpp');
  assert.ok((await two).ok); assert.equal(starts.compile, before); assert.equal(queue.free, 2);
  // And when nobody wants it any more, it ends.
  library('TutsQueueNobody'); hold('TutsQueueNobody1.cpp');
  const stops = [new AbortController(), new AbortController()], both = stops.map((s, i) => start(`share-${i + 1}`, { 'sketch.ino': ino('nobody', 'TutsQueueNobody') }, { signal: s.signal })), last = await works('TutsQueueNobody1.cpp');
  for (const s of stops) { s.abort(); await pause(20); }
  for (const r of await Promise.all(both)) assert.equal(r.cancelled, true);
  assert.ok(!alive(last)); release('TutsQueueNobody1.cpp');
});

test('a build that waits for another one says so', script, async () => {
  const names = ['wait-a.cpp', 'wait-b.cpp'], said = []; names.forEach(hold);
  const big = start('wait-big', { 'sketch.ino': ino('big'), ...Object.fromEntries(names.map(n => [n, `int ${n[5]};\n`])) }); for (const n of names) await works(n);
  const small = build({ 'sketch.ino': ino('small, and it waits') }, at('wait-small'), (step, file, waits) => { if (waits !== undefined) said.push(waits); });
  while (!said.length) await pause(5);
  assert.deepEqual(said, ['build']);
  release(names[0]); assert.ok((await small).ok, 'one place is enough, the other file still waits'); assert.equal(said.at(-1), '');
  release(names[1]); assert.ok((await big).ok);
});

test('a window: a new Start ends the build before it, and Stop ends every build', script, async () => {
  const s = new Session('window', 'window'); s.placeholders = true; s.setCircuit({ parts: [{ id: 'board', type: 'board', x: 0, y: 0 }], wires: [] });
  try {
    hold('old.cpp'); const old = s.run({ 'sketch.ino': ino('old'), 'old.cpp': 'int old;\n' }, { start: false }), pid = await works('old.cpp');
    const fresh = await s.run({ 'sketch.ino': ino('fresh') }, { start: false });   // the other one still hangs, so without an end this would wait forever
    assert.equal((await old).cancelled, true); assert.ok(fresh.ok); assert.ok(!alive(pid)); assert.match(readFileSync(fresh.binary, 'utf8'), /fresh/);
    const third = s.run({ 'sketch.ino': ino('third'), 'old.cpp': 'int third;\n' }, { start: false }), next = await works('old.cpp'); s.stop();
    assert.equal((await third).cancelled, true); assert.ok(!alive(next)); assert.equal(s.status, 'stopped');
    const fourth = s.run({ 'sketch.ino': ino('fourth'), 'old.cpp': 'int fourth;\n' }, { start: false }), last = await works('old.cpp'), dir = s.dir; await s.close();   // the window was closed
    assert.equal((await fourth).cancelled, true); assert.ok(!alive(last)); assert.ok(!existsSync(dir)); assert.equal(queue.free, 2);
  } finally { release('old.cpp'); }
});

test('three simulator programs build the same sketch with one empty cache', script, async () => {
  const cache = join(folder, 'together'), code = name => `import { build } from ${JSON.stringify(new URL('../server/build.mjs', import.meta.url).href)};
    const r = await build({ 'sketch.ino': ${JSON.stringify(ino('together', 'TutsQueueBig'))} }, ${JSON.stringify(join(cache, 'work'))} + '/' + ${JSON.stringify(name)});
    if (!r.ok) { console.error(JSON.stringify(r.errors)); process.exit(1); }`;
  const ends = await Promise.all(['one', 'same', 'same'].map(name => new Promise(r => spawn(process.execPath, ['--input-type=module', '-e', code(name)], { cwd: here, stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, SIMULATOR_CACHE: cache } }).on('exit', r))));
  assert.deepEqual(ends, [0, 0, 0]);   // the linker of this test looks at every file, and a half one is a mistake
  assert.ok(!readdirSync(join(cache, 'obj')).some(f => f.endsWith('.part')));
});

// ---------- programs that start more programs ----------
// Like arduino-cli, which gives each compiler a group of its own: "-far". And both do not listen to a friendly word.
const family = put('family.mjs', `import { spawn } from 'node:child_process'; import { writeFileSync } from 'node:fs';
const name = process.argv[2]; if (/-(child|far)$/.test(name)) process.on('SIGTERM', () => {}); else for (const more of ['-child', '-far']) spawn(process.execPath, [import.meta.filename, name + more], { stdio: 'inherit', detached: more === '-far' });
writeFileSync(${JSON.stringify(join(folder, 'works'))} + '/' + name, String(process.pid)); setInterval(() => {}, 1000);`);
test('a program for a build ends with all that it has started, also when they do not want to', async () => {
  await Promise.all([[false, 'stopped'], [false, 'late'], [true, 'stopped'], [true, 'late']].map(async ([guard, why]) => {
    const name = `${why}-${guard}`, stop = new AbortController(), run = launch(process.execPath, [family, name], { guard, signal: stop.signal, timeout: why === 'late' ? 4000 : 0 }), pids = [await works(name), await works(`${name}-child`), await works(`${name}-far`)];
    if (why === 'stopped') stop.abort();
    const r = await run;
    assert.equal(r.ok, false); assert.equal(r[why], true); assert.deepEqual(pids.map(alive), [false, false, false], name);
  }));
});
test('what a program says comes back, and a program that is not there is no surprise', async () => {
  for (const guard of [false, true]) {
    const r = await launch(process.execPath, ['-e', 'console.log("to you"); console.error("a mistake"); process.exitCode = 3'], { guard });
    assert.deepEqual([r.ok, r.code, r.stdout, r.stderr], [false, 3, 'to you\n', 'a mistake\n']);
    const good = await launch(process.execPath, ['-e', 'process.stdout.write("x".repeat(3000000))'], { guard }); assert.equal(good.ok, true); assert.equal(good.stdout.length, 3000000);
    const none = await launch(join(folder, 'not-here'), [], { guard }); assert.equal(none.ok, false); assert.match(none.stderr, /not-here|ENOENT/);
  }
});
test('somebody kills the simulator: the guard ends arduino-cli and its compilers', async () => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', `import { launch } from ${JSON.stringify(new URL('../server/launch.mjs', import.meta.url).href)}; await launch(process.execPath, [${JSON.stringify(family)}, 'orphan'], { guard: true });`], { stdio: 'ignore' });
  const pids = [await works('orphan'), await works('orphan-child'), await works('orphan-far')]; child.kill('SIGKILL');
  while (pids.some(alive)) await pause(20);
});

test('old answers about headers and left-over files go away, and the ones in use stay', script, async () => {
  const files = { 'sketch.ino': ino('tidy', 'TutsQueueShared') }; assert.ok((await start('tidy', files)).ok);
  const headers = () => readdirSync(join(folder, '.cache', 'headers')), day = 86400000, old = new Date(Date.now() - 8 * day), used = headers().length; assert.ok(used);
  for (const f of headers()) utimesSync(join(folder, '.cache', 'headers', f), old, old);
  put('.cache/obj/left.o.1234.part'); utimesSync(join(folder, '.cache/obj/left.o.1234.part'), old, old); put('.cache/obj/fresh.o.1234.part'); put('.cache/obj/old.o'); utimesSync(join(folder, '.cache/obj/old.o'), old, old);
  assert.ok((await start('tidy', { 'sketch.ino': ino('tidy again', 'TutsQueueShared') })).ok);   // this asks for its answer, so it is used
  const kept = headers().filter(f => statSync(join(folder, '.cache', 'headers', f)).mtimeMs > Date.now() - day); assert.ok(kept.length >= 1 && kept.length < used);
  await tidy();
  assert.deepEqual(headers().sort(), kept.sort()); assert.ok(!existsSync(join(folder, '.cache/obj/left.o.1234.part'))); assert.ok(existsSync(join(folder, '.cache/obj/fresh.o.1234.part'))); assert.ok(existsSync(join(folder, '.cache/obj/old.o')));
  await tidy(Date.now() + 8 * day); assert.deepEqual(headers(), []); assert.ok((await start('tidy', { 'sketch.ino': ino('tidy at last', 'TutsQueueShared') })).ok);
});
