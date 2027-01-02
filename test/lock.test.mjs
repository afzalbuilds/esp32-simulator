// The lock for everything with the same name: inside of one program, and between two simulator programs that share a folder. The other programs here are real ones. They tell with a word how
// far they are, and wait for a word, so no test hopes that a computer is fast enough.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, test } from 'node:test';
import { lock, times } from '../server/lock.mjs';

const folder = mkdtempSync(join(tmpdir(), 'simulator-lock-')), windows = process.platform === 'win32', soon = () => new Promise(setImmediate), programs = new Set();
after(() => { for (const p of programs) p.child.kill('SIGKILL'); rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
Object.assign(times, { beat: 50, look: 10, dead: 600000 });   // here nobody is dead only because this computer has a lot to do
/** Another simulator program. tell(word) and the promise hears(word). Its words: lock, free, end. */
function other(path, set = {}) {
  const child = spawn(process.execPath, ['--input-type=module', '-e', `
    import { lock, times } from ${JSON.stringify(new URL('../server/lock.mjs', import.meta.url).href)};
    import { createInterface } from 'node:readline';
    Object.assign(times, ${JSON.stringify({ ...times, ...set })});
    let l; const say = word => process.stdout.write(word + '\\n');
    createInterface({ input: process.stdin }).on('line', async word => {
      if (word === 'lock') { l = await lock(${JSON.stringify(path)}, { waits: who => say('waits for a ' + who) }); l.lost.addEventListener('abort', () => say('lost')); say(l.broken ? 'has it, broken' : 'has it'); }
      if (word === 'free') { await l.free(); say('free'); }
      if (word === 'end') process.exit(0);
    });
    say('ready');`], { stdio: ['pipe', 'pipe', 'inherit'] });
  const words = [], waiting = new Set(), me = { child, words, tell: word => child.stdin.write(`${word}\n`),
    hears: word => new Promise((ok, no) => { const look = () => { const at = words.indexOf(word); if (at < 0) return; words.splice(0, at + 1); waiting.delete(look); ok(); }; waiting.add(look); look(); child.once('exit', code => setImmediate(() => no(new Error(`It ended with ${code} before it said "${word}"`)))); }),
    gone: new Promise(r => child.once('exit', r)) };
  createInterface({ input: child.stdout }).on('line', line => { words.push(line); for (const look of [...waiting]) look(); });
  programs.add(me); me.gone.then(() => programs.delete(me));
  return me;
}
const files = path => readdirSync(folder).filter(f => f.startsWith(`${path}.`));

test('in one program: one after the other, in the order of their wishes', async () => {
  const path = join(folder, 'turns'), a = await lock(path), order = [], said = [], rest = [1, 2, 3].map(n => lock(path, { waits: who => said.push(who) }).then(async l => { order.push(n); await soon(); await l.free(); }));
  await soon(); assert.deepEqual(order, []); assert.ok(said.every(w => w === 'build') && said.length);
  await a.free(); await Promise.all(rest);
  assert.deepEqual(order, [1, 2, 3]);
  const [x, y] = await Promise.all([lock(path), lock(join(folder, 'another'))]); await x.free(); await y.free();   // another name does not wait
});

test('in one program: who does not want to wait any more leaves, and nobody gets in too early', async () => {
  const path = join(folder, 'leaves'), a = await lock(path), stop = new AbortController(); let third = false;
  const second = lock(path, { signal: stop.signal }), last = lock(path).then(l => { third = true; return l; });
  await soon(); stop.abort();
  await assert.rejects(second, e => e.stopped === true);
  for (let i = 0; i < 20; i++) await soon();
  assert.ok(!third, 'the first one still works');
  await a.free(); await (await last).free();
  await assert.rejects(lock(path, { signal: AbortSignal.abort() }), e => e.stopped === true);
  await (await lock(path)).free();
});

test('the folder keeps one small file for each lock', async () => {
  for (let i = 0; i < 12; i++) await (await lock(join(folder, 'many'))).free();
  assert.deepEqual(files('many'), ['many.12']); assert.equal(statSync(join(folder, 'many.12')).size, 1);
});

test('two programs: the second one waits, and gets it when the first one is ready', async () => {
  const path = join(folder, 'two'), p = other(path), said = [];
  await p.hears('ready'); p.tell('lock'); await p.hears('has it');
  let mine; const wish = lock(path, { waits: who => said.push(who) }).then(l => { mine = l; return l; });
  while (said.length < 20) await new Promise(r => setTimeout(r, 5));
  assert.ok(!mine); assert.ok(said.every(w => w === 'program'));
  p.tell('free'); await p.hears('free');
  assert.equal((await wish).broken, false);
  p.tell('lock'); await p.hears('waits for a program'); await mine.free(); await p.hears('has it');
  // It ends in the usual way, for example with Ctrl+C, and did not give the lock back.
  p.tell('end'); await p.gone;
  const next = await lock(path); assert.equal(next.broken, false); await next.free();
});

test('two programs: Stop while it waits', async () => {
  const path = join(folder, 'stop'), p = other(path), stop = new AbortController();
  await p.hears('ready'); p.tell('lock'); await p.hears('has it');
  const wish = lock(path, { signal: stop.signal, waits: () => stop.abort() });
  await assert.rejects(wish, e => e.stopped === true);
  p.tell('free'); await p.hears('free'); p.tell('end');
  await (await lock(path)).free();
});

test('a program was killed: the next one gets the lock, and knows that the work can be half', async () => {
  const path = join(folder, 'killed'), p = other(path);
  await p.hears('ready'); p.tell('lock'); await p.hears('has it');
  p.child.kill('SIGKILL'); await p.gone;
  times.dead = 300;
  try { const l = await lock(path); assert.equal(l.broken, true); await l.free(); const again = await lock(path); assert.equal(again.broken, false); await again.free(); } finally { times.dead = 600000; }
});

test('this computer slept: the time of the sleep does not count, so the other program keeps its lock', async t => {
  const path = join(folder, 'slept'), p = other(path), now = performance.now.bind(performance); let sleep = 0, looks = 0, mine;
  await p.hears('ready'); p.tell('lock'); await p.hears('has it');
  t.mock.method(performance, 'now', () => now() + sleep);
  const wish = lock(path, { waits: () => { looks++; if (looks % 5 === 0) sleep += 3600000; } }).then(l => { mine = l; return l; });   // one more hour at every fifth look
  while (looks < 60) { await new Promise(r => setTimeout(r, 5)); assert.ok(!mine, 'the other program lives'); }
  t.mock.restoreAll();
  p.tell('free'); await p.hears('free');
  assert.equal((await wish).broken, false); await mine.free(); p.tell('end');
});

test('a program stood still for too long: another one takes the lock, and the first one learns it', { skip: windows && 'Windows cannot stop a program for a moment' }, async () => {
  const path = join(folder, 'still'), p = other(path);
  await p.hears('ready'); p.tell('lock'); await p.hears('has it');
  p.child.kill('SIGSTOP'); times.dead = 300;
  try {
    const l = await lock(path); assert.equal(l.broken, true); assert.equal(l.lost.aborted, false);
    p.child.kill('SIGCONT'); await p.hears('lost');
    p.tell('free'); await p.hears('free');   // it gives back what it does not have any more. That must not free the lock of the other one
    assert.equal(statSync(join(folder, files('still').at(-1))).size, 0); assert.equal(l.lost.aborted, false);
    await l.free();
  } finally { times.dead = 600000; p.tell('end'); }
});

test('the folder with the lock was deleted: its owner learns it', async () => {
  const path = join(folder, 'deep', 'lock'), l = await lock(path);
  rmSync(join(folder, 'deep'), { recursive: true, force: true });
  while (!l.lost.aborted) await new Promise(r => setTimeout(r, 5));
  await l.free();
  await (await lock(path)).free(); assert.ok(existsSync(`${path}.1`));
});

test('five programs count together, and no number is lost', async () => {
  const path = join(folder, 'count'), sum = join(folder, 'sum.txt'), rounds = 30; writeFileSync(sum, '0');
  const code = `
    import { lock, times } from ${JSON.stringify(new URL('../server/lock.mjs', import.meta.url).href)};
    import { readFileSync, writeFileSync, mkdirSync, rmdirSync } from 'node:fs';
    Object.assign(times, { beat: 50, look: 1, dead: 600000 });
    for (let i = 0; i < ${rounds}; i++) {
      const l = await lock(${JSON.stringify(path)});
      mkdirSync(${JSON.stringify(join(folder, 'inside'))});   // fails when two are inside
      const n = +readFileSync(${JSON.stringify(sum)}, 'utf8'); await new Promise(r => setTimeout(r, i % 3)); writeFileSync(${JSON.stringify(sum)}, String(n + 1));
      rmdirSync(${JSON.stringify(join(folder, 'inside'))});
      if (l.broken || l.lost.aborted) throw new Error('nobody was dead');
      await l.free();
    }`;
  const codes = await Promise.all(Array.from({ length: 5 }, () => new Promise(r => spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: ['ignore', 'inherit', 'inherit'] }).on('exit', r))));
  assert.deepEqual(codes, [0, 0, 0, 0, 0]); assert.equal(readFileSync(sum, 'utf8'), String(5 * rounds)); assert.equal(files('count').length, 1);
});
