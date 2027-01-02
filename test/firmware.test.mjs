// Real hardware mode: several builds at once, in one program and in several, and what stays of a build that was stopped or killed. arduino-cli is a small script here. Like the real one, it
// writes the core of a board piece by piece into the folder that all sketches share, and takes what it finds there without a look. It waits when a test wants it to wait.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, beforeEach, test } from 'node:test';

const folder = mkdtempSync(join(tmpdir(), 'simulator-firmware-')), windows = process.platform === 'win32', pause = ms => new Promise(r => setTimeout(r, ms)), running = new Set();
after(() => { for (const c of running) c.kill('SIGKILL'); rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
const put = (file, text = '') => { const at = join(folder, file); mkdirSync(dirname(at), { recursive: true }); writeFileSync(at, text); return at; };
put('data/packages/arduino/hardware/avr/1.8.7/platform.txt');
const cli = put('arduino-cli', `#!${process.execPath}
const fs = require('fs'), path = require('path'), { createHash } = require('crypto'), here = ${JSON.stringify(folder)}, a = process.argv.slice(2), md5 = t => createHash('md5').update(t).digest('hex');
if (a[0] === 'version') { console.log('{"VersionString":"1.4.1"}'); process.exit(0); }
const source = a.at(-1), name = path.basename(path.dirname(source)), fqbn = a[a.indexOf('--fqbn') + 1], jobs = +a[a.indexOf('--jobs') + 1], cache = process.env.ARDUINO_BUILD_CACHE_PATH, log = t => fs.appendFileSync(path.join(here, 'log'), t + '\\n');
const dir = path.join(cache, 'sketches', md5(source).toUpperCase()), core = path.join(cache, 'cores', fqbn.replaceAll(':', '_') + '_' + md5(path.join(here, 'data/packages/arduino/hardware/avr/1.8.7')), 'core.a');
const wait = what => { fs.writeFileSync(path.join(here, 'works', name + '-' + what), String(process.pid)); while (fs.existsSync(path.join(here, 'hold', name + '-' + what))) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20); };
const write = (file, text, what) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text.subarray(0, text.length / 2)); wait(what); fs.writeFileSync(file, text); };
const elf = Buffer.alloc(400); elf.write('\\x7fELF', 'latin1'); elf[4] = 1; elf.writeUInt32LE(360, 32); elf.writeUInt16LE(40, 46); elf.writeUInt16LE(1, 48);
log('+' + jobs + ' ' + name);
fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'build.options.json'), JSON.stringify({ sketchLocation: source }));
const busy = path.join(dir, 'busy'); try { process.kill(+fs.readFileSync(busy, 'utf8'), 0); log('two in one folder'); } catch {} fs.writeFileSync(busy, String(process.pid));
const good = Buffer.from('core '.repeat(100) + 'end');
if (!fs.existsSync(core)) { log('core ' + fqbn); write(path.join(dir, 'core', 'core.a'), good, 'core'); write(core, good, 'copy'); }
if (!fs.readFileSync(core, 'utf8').endsWith('end')) { log('half core'); console.error('undefined reference to setup'); process.exit(1); }
write(path.join(dir, 'sketch', 'first.cpp.o'), elf, 'first'); write(path.join(dir, 'sketch', 'sketch.ino.cpp.o'), elf, 'object');
if (fs.readFileSync(path.join(source, 'sketch.ino'), 'utf8').includes('missing')) { fs.rmSync(busy); log('-' + jobs + ' ' + name); console.error('undefined reference to missing'); process.exit(1); }
fs.writeFileSync(path.join(dir, 'sketch.ino.elf'), elf); fs.writeFileSync(path.join(dir, 'sketch.ino.hex'), fs.readFileSync(path.join(source, 'sketch.ino')));
fs.rmSync(busy); log('-' + jobs + ' ' + name);
console.log(JSON.stringify({ builder_result: { build_path: dir, used_libraries: [], build_properties: [], executable_sections_size: [] } }));
`);
chmodSync(cli, 0o755);
Object.assign(process.env, { SIMULATOR_DATA: folder, SIMULATOR_CACHE: join(folder, '.cache'), SIMULATOR_ENGINE: join(folder, 'engine'), SIMULATOR_COMPILERS: '4', ARDUINO_CLI: cli, ARDUINO_DIRECTORIES_DATA: join(folder, 'data') });
const script = { skip: windows && 'Windows does not start a script in place of arduino-cli' };
const { buildFirmware, coreOf } = await import('../server/real/firmware.mjs'), { queue } = await import('../server/queue.mjs'), { lock, times } = await import('../server/lock.mjs');

const ino = text => `void setup() { Serial.println("${text}"); }\nvoid loop() {}\n`, cache = join(folder, '.cache'), uno = 'Arduino Uno R3', nano = 'Arduino Nano';
const start = (name, { text = name, model = uno, ...options } = {}) => buildFirmware({ 'sketch.ino': ino(text) }, join(folder, 'work', name), options.report, { model, place: join(cache, 'real', name), ...options });
/** The same in another simulator program. Returns how it ended. */
const program = (name, { text = name, model = uno } = {}) => {
  const child = spawn(process.execPath, ['--input-type=module', '-e', `import { buildFirmware } from ${JSON.stringify(new URL('../server/real/firmware.mjs', import.meta.url).href)};
    const r = await buildFirmware({ 'sketch.ino': ${JSON.stringify(ino(text))} }, ${JSON.stringify(join(folder, 'work-of-another', name))} + process.pid, undefined, { model: ${JSON.stringify(model)}, place: ${JSON.stringify(join(cache, 'real', name))} });
    if (!r.ok) { console.error(JSON.stringify(r.errors)); process.exitCode = 1; }`], { stdio: ['ignore', 'inherit', 'inherit'] });
  running.add(child); return Object.assign(new Promise(r => child.once('exit', (code, signal) => { running.delete(child); r(signal || code); })), { child });
};
const hold = name => put(`hold/${name}`), release = name => rmSync(join(folder, 'hold', name), { force: true }), alive = pid => { try { process.kill(pid, 0); return process.platform !== 'linux' || !/\) Z /.test(readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; } };
const works = async name => { const f = join(folder, 'works', name); while (!existsSync(f) || !readFileSync(f, 'utf8').trim()) await pause(5); return +readFileSync(f, 'utf8'); };
const log = () => existsSync(join(folder, 'log')) ? readFileSync(join(folder, 'log'), 'utf8').trim().split('\n') : [], cores = () => log().filter(l => l.startsWith('core')), core = (fqbn = 'arduino:avr:uno') => join(coreOf(fqbn, join(folder, 'data/packages/arduino/hardware/avr/1.8.7')), 'core.a');
/** Nobody found a half core, or another build in the own folder, and there were never too many compilers. */
const clean = most => { const all = log(); assert.ok(!all.includes('half core') && !all.includes('two in one folder'), all.join(', ')); let now = 0, top = 0; for (const l of all) { const n = /^[+-]\d+/.exec(l); if (n) top = Math.max(top, now += +n[0]); } if (most) assert.ok(top <= most, `${top} compilers`); };
const whole = file => existsSync(file) && readFileSync(file, 'utf8').endsWith('end');
beforeEach(() => { for (const f of ['log', 'hold', 'works', '.cache']) rmSync(join(folder, f), { recursive: true, force: true }); for (const f of ['hold', 'works']) mkdirSync(join(folder, f)); });

test('four windows with the same board and an empty cache: one core, and never too many compilers', script, async () => {
  const all = await Promise.all(['a', 'b', 'c', 'd'].map(n => start(n)));
  assert.deepEqual(all.map(r => r.ok), [true, true, true, true], JSON.stringify(all)); clean(4);
  assert.deepEqual(cores(), ['core arduino:avr:uno']); assert.ok(whole(core())); assert.equal(queue.free, 4);
  for (const [i, r] of all.entries()) assert.match(readFileSync(`${r.binary}.hex`, 'utf8'), new RegExp(`"${'abcd'[i]}"`));
  assert.equal((await start('a')).same, true);
});

test('three simulator programs with the same board and an empty cache: one core', script, async () => {
  assert.deepEqual(await Promise.all(['a', 'b', 'c'].map(n => program(n))), [0, 0, 0]); clean();
  assert.deepEqual(cores(), ['core arduino:avr:uno']);
  assert.equal(await program('d'), 0); assert.equal(cores().length, 1);
});

test('three simulator programs build the same project: one after the other', script, async () => {
  assert.deepEqual(await Promise.all(['one', 'two', 'three'].map(text => program('same', { text }))), [0, 0, 0]); clean();
});

test('two boards do not wait for each other', script, async () => {
  hold('big-core'); const big = start('big'); await works('big-core');
  const other = await start('other', { model: nano }); assert.ok(other.ok, JSON.stringify(other.errors));
  const said = []; let over = false; const same = start('same-board', { report: (step, file, waits) => { if (waits !== undefined) said.push(waits); } }).then(r => { over = true; return r; });
  while (!said.length) await pause(5);
  assert.deepEqual(said, ['build']); assert.ok(!over);
  release('big-core'); assert.ok((await big).ok && (await same).ok); assert.equal(said.at(-1), ''); clean(4); assert.equal(cores().length, 2);
});

test('Stop while the core is copied: nobody gets the half one', script, async () => {
  const stop = new AbortController(); hold('a-copy'); const work = start('a', { signal: stop.signal }), pid = await works('a-copy'); assert.ok(existsSync(core()) && !whole(core()));
  const next = start('b'); stop.abort();
  const r = await work; assert.equal(r.cancelled, true); assert.ok(!alive(pid));
  assert.ok((await next).ok); assert.ok(whole(core())); release('a-copy'); assert.ok((await start('a')).ok); clean(); assert.equal(queue.free, 4);
});

test('Stop keeps what was finished, and only the half file goes', script, async () => {
  const stop = new AbortController(); hold('a-object'); const work = start('a', { signal: stop.signal }); await works('a-object'); stop.abort(); assert.equal((await work).cancelled, true);
  const [dir] = readdirSync(join(cache, 'arduino', 'sketches')); assert.deepEqual(readdirSync(join(cache, 'arduino', 'sketches', dir, 'sketch')), ['first.cpp.o']);
  release('a-object'); assert.ok((await start('a')).ok); clean();
});

test('a half core of an older simulator is made new, and a good one stays', script, async () => {
  const old = text => { mkdirSync(dirname(core()), { recursive: true }); writeFileSync(core(), text); };
  old('core core'); assert.ok((await start('a')).ok); assert.ok(whole(core())); assert.deepEqual(log().filter(l => /core/.test(l)), ['half core', 'core arduino:avr:uno']);
  rmSync(dirname(core()), { recursive: true }); old('core end'); assert.ok((await start('b')).ok); assert.equal(cores().length, 1, 'the good one is not made again');
  writeFileSync(core(), 'core core'); assert.ok((await start('c')).ok); assert.ok(whole(core())); assert.equal(cores().length, 2, 'the mark was for another one');
});

test('a mistake in the sketch makes the core new only once', script, async () => {
  mkdirSync(dirname(core()), { recursive: true }); writeFileSync(core(), 'core end');
  for (let i = 0; i < 3; i++) { const r = await start('a', { text: 'missing' + i }); assert.equal(r.ok, false); assert.match(JSON.stringify(r.errors), /undefined reference/); }
  assert.equal(cores().length, 1); assert.equal(queue.free, 4); clean(4);
});

test('a build that needs too long is stopped in the same way', script, async () => {
  assert.ok((await start('b', { model: nano })).ok);   // so the small script has started once on this computer
  hold('a-copy'); const r = await start('a', { limit: 2000 }); assert.equal(r.ok, false); assert.match(r.errors[0].text, /needed more than .* minutes/); assert.ok(!existsSync(core()));
  release('a-copy'); assert.ok((await start('a')).ok); clean();
});

test('a simulator program is killed while it makes the core: the next one cleans up', script, async () => {
  hold('a-copy'); const first = program('a'), pid = await works('a-copy'); first.child.kill('SIGKILL'); assert.equal(await first, 'SIGKILL');
  while (alive(pid)) await pause(10);   // the guard ends arduino-cli
  assert.ok(existsSync(core()) && !whole(core()), 'a half core is there'); release('a-copy');
  const before = { ...times }; Object.assign(times, { beat: 50, look: 10, dead: 300 });
  try { const r = await Promise.all([start('b'), start('a')]); assert.deepEqual(r.map(x => x.ok), [true, true], JSON.stringify(r)); } finally { Object.assign(times, before); }
  assert.ok(whole(core())); clean();
});

test('another program took the lock of the project, because this computer slept: the build starts again', script, async () => {
  hold('a-object'); const work = start('a'), pid = await works('a-object'); rmSync(join(folder, 'works', 'a-object'));
  const place = join(cache, 'real', 'a'), mine = readdirSync(place).find(f => /^\.lock\.\d+$/.test(f)), next = join(place, `.lock.${+mine.slice(6) + 1}`);
  writeFileSync(next, '');   // that is what the other program does
  const again = async () => { while (alive(pid)) await pause(10); release('a-object'); writeFileSync(next, ' '); };
  await again(); const r = await work; assert.ok(r.ok, JSON.stringify(r)); assert.equal(log().filter(l => l.startsWith('+')).length, 2);
  const l = await lock(join(place, '.lock')); assert.equal(l.broken, false); await l.free();
});
