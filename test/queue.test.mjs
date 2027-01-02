// How many compilers may work at once, and who gets the next place. Nothing here measures time: every job ends when the test says so.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { placesFor, Queue, teller } from '../server/queue.mjs';

const GB = 2 ** 30, soon = () => new Promise(setImmediate);
/** A job that works until end() is called. */
const job = () => { const j = { runs: false }, over = new Promise(r => { j.end = r; }); j.work = async () => { j.runs = true; await over; }; return j; };

test('the number of places fits the cores and the memory', () => {
  const of = (cores, gb) => { const { most, usual, together, cli } = placesFor({ cores, memory: gb * GB }); return [most, usual, together, cli]; };
  assert.deepEqual(of(10, 16), [40, 9, 10, 10]);   // much memory: one window gets as many as before, all cores but one, and arduino-cli all cores
  assert.deepEqual(of(8, 8), [17, 7, 8, 8]);       // from here on, the memory decides
  assert.deepEqual(of(16, 8), [17, 15, 16, 16]);
  assert.deepEqual(of(16, 4), [5, 5, 5, 4]);
  assert.deepEqual(of(4, 4), [5, 3, 4, 4]);
  assert.deepEqual(of(2, 4), [5, 2, 2, 2]);       // with two cores, both of them work
  assert.deepEqual(of(1, 4), [4, 1, 2, 1]);
  assert.deepEqual(of(4, 2), [2, 2, 2, 1]);
  for (const [cores, gb] of [[1, 1], [1, 0.5], [1, 0.1], [64, 0.25]]) assert.deepEqual(of(cores, gb), [1, 1, 1, 1], 'always one');
  for (let cores = 1; cores <= 64; cores++) for (let gb = 0.25; gb <= 64; gb *= 2) { const [most, usual, together, cli] = of(cores, gb); assert.ok(usual >= 1 && usual <= together && together <= most && cli >= 1 && cli <= most && most <= cores * 4); assert.ok(most === 1 || most * 350 * 2 ** 20 <= gb * GB / 2 || gb >= 4); }
});

test('the setting: a right value, and a clear answer to a wrong one', () => {
  const of = wish => placesFor({ cores: 4, memory: 4 * GB, wish });
  for (const [wish, n] of [['1', 1], ['2', 2], [' 8 ', 8], ['100', 100], ['08', 8]]) assert.deepEqual(of(wish), { most: n, usual: n, together: n, cli: Math.max(1, n - 1), wrong: '' });
  for (const wish of ['', undefined, '  ']) assert.deepEqual(of(wish), { most: 5, usual: 3, together: 4, cli: 4, wrong: '' });
  for (const wish of ['0', '-1', '101', '1.5', 'many', '2 3', '1e1', '0x2']) { const r = of(wish); assert.equal(r.most, 5); assert.match(r.wrong, /^SIMULATOR_COMPILERS is ".+"\. It must be a whole number from 1 to 100/); }
});

test('never more jobs than places, and a job that fails gives its place back', async () => {
  const q = new Queue({ most: 3 }), a = q.join(), b = q.join(), jobs = Array.from({ length: 6 }, job), done = jobs.map((j, i) => (i % 2 ? a : b).run(j.work));
  await soon();
  assert.equal(jobs.filter(j => j.runs).length, 3);
  const bad = a.run(async () => { throw new Error('This file is wrong'); });
  for (const j of jobs) j.end();
  await Promise.all(done); await assert.rejects(bad, /This file is wrong/);
  assert.equal(q.free, 3); assert.equal(q.builds.size, 0);
});

test('one build takes at most the usual number, and the place more is for another one', async () => {
  const q = new Queue({ most: 9, usual: 2, together: 3 }), big = q.join(), jobs = Array.from({ length: 9 }, job), all = jobs.map(j => big.run(j.work));
  await soon();
  assert.equal(jobs.filter(j => j.runs).length, 2);
  const small = job(), other = q.join().run(small.work);
  await soon();
  assert.ok(small.runs, 'a small sketch starts at once beside a big library');
  const more = job(), third = q.join().run(more.work); await soon();
  assert.ok(!more.runs, 'all windows together do not get more than the cores'); const cli = await q.join().take(); assert.equal(cli.places, 6, 'arduino-cli counts for itself'); cli.done(); small.end(); await soon(); assert.ok(more.runs); more.end(); await third;
  small.end(); for (const j of jobs) j.end(); await Promise.all([other, ...all]);
});

test('a small build waits for one file of a big one, not for all of them', async () => {
  const q = new Queue({ most: 2 }), big = q.join(), files = Array.from({ length: 50 }, job), all = files.map(j => big.run(j.work));
  await soon();
  const small = Array.from({ length: 3 }, job), other = q.join(), mine = small.map(j => other.run(j.work));
  await soon();
  assert.ok(!small[0].runs);
  files[0].end(); await soon();
  assert.ok(small[0].runs, 'the next place is for the one who has nothing');
  files[1].end(); await soon();
  assert.ok(files[2].runs || small[1].runs);
  let ended = 2;
  for (let i = 2; i < files.length && !small.every(j => j.runs); i++) { for (const j of small) if (j.runs) j.end(); await soon(); if (small.every(j => j.runs)) break; files[i].end(); ended++; await soon(); }
  assert.ok(small.every(j => j.runs)); assert.ok(ended < 8, `the small one waited for ${ended} files`);
  for (const j of [...files, ...small]) j.end(); await Promise.all([...all, ...mine]);
});

test('a build that nobody wants gives its turn away', async () => {
  const q = new Queue({ most: 1 }), first = job(), a = q.join().run(first.work), stop = new AbortController(), said = [], b = q.join({ signal: stop.signal, waits: on => said.push(on) }), never = job(), gone = b.run(never.work), last = job(), c = q.join().run(last.work);
  await soon();
  assert.ok(said.at(-1));
  stop.abort();
  await assert.rejects(gone, e => e.stopped === true && e.name === 'AbortError');
  await assert.rejects(b.run(never.work), e => e.stopped === true); await assert.rejects(b.take(), e => e.stopped === true);
  first.end(); await a; await soon();
  assert.ok(last.runs); assert.ok(!never.runs);
  last.end(); await c;
  assert.equal(q.free, 1); assert.equal(q.builds.size, 0);
});

test('arduino-cli: one alone gets nearly all places, two share, and a small sketch still gets in', async () => {
  const q = new Queue({ most: 9, usual: 7 }), one = await q.join().take(true);
  assert.equal(one.places, 8);
  const small = job(), other = q.join().run(small.work);
  await soon(); assert.ok(small.runs);
  const waiting = q.join().take(true); let got; waiting.then(t => { got = t; });
  await soon(); assert.ok(!got);
  one.done(); one.done();   // a second time changes nothing
  await soon(); assert.ok(got.places >= 3 && got.places <= 8);
  small.end(); await other; got.done();
  assert.equal(q.free, 9);
  // Both wait at the same moment: then each gets a part.
  const all = await q.join().take(false), pair = [q.join().take(true), q.join().take(true)]; await soon(); all.done();
  const [x, y] = await Promise.all(pair); assert.ok(Math.abs(x.places - y.places) <= 1 && x.places + y.places <= 8, `${x.places} and ${y.places}`);
  x.done(); y.done(); assert.equal(q.free, 9);
});

test('arduino-cli with many cores: the second one does not wait, because the first one leaves some places', async () => {
  const q = new Queue({ most: 17, usual: 9, together: 10, cli: 10 }), got = []; for (let i = 0; i < 3; i++) q.join().take(true).then(t => got.push(t));
  await soon(); assert.deepEqual(got.map(t => t.places), [10, 6]);
  const small = await q.join().take(false, 4); assert.equal(small.places, 1);
  got[0].done(); await soon(); assert.deepEqual(got.map(t => t.places), [10, 6, 10]); for (const t of [...got, small]) t.done(); assert.equal(q.free, 17);
});

test('a big build does not wait forever while small ones come all the time', async () => {
  const q = new Queue({ most: 8 }), running = new Set(), start = () => { const j = job(), p = q.join().run(j.work); running.add(j); p.then(() => running.delete(j)); };
  for (let i = 0; i < 20; i++) start();
  await soon();
  let got; q.join().take(true).then(t => { got = t; });
  let rounds = 0;
  for (; !got && rounds < 100; rounds++) { [...running].find(j => j.runs).end(); start(); await soon(); }
  assert.ok(got, 'it got its places'); assert.ok(rounds <= 20, `after ${rounds} small ones`);
  const before = [...running].filter(j => j.runs).length; assert.ok(before >= 1, 'and the small ones never stood still');
  got.done(); while (running.size) { for (const j of running) j.end(); await soon(); }
  assert.equal(q.free, 8);
});

test('10 000 builds by chance: never too many, and everybody comes to the end', async () => {
  let seed = 7; const chance = n => (seed = seed * 48271 % 2147483647) % n;
  for (let round = 0; round < 50; round++) {
    const most = 1 + chance(12), together = 1 + chance(most), q = new Queue({ most, usual: 1 + chance(together), together, cli: 1 + chance(most) }), busy = [], stops = [];
    let now = 0, over = 0, top = 0; const builds = 200;
    const use = async n => { now += n; assert.ok(q.files <= together); top = Math.max(top, now); assert.ok(now <= most, `${now} of ${most}`); await new Promise(r => busy.push(r)); now -= n; };
    const all = Array.from({ length: builds }, async (_, i) => {
      const stop = new AbortController(), b = q.join({ signal: stop.signal }); if (chance(4) === 0) stops.push(stop);
      try {
        if (chance(3)) for (const r of await Promise.allSettled(Array.from({ length: 1 + chance(8) }, () => b.run(async () => { await use(1); if (chance(9) === 0) throw Object.assign(new Error('bad file'), { stopped: true }); })))) if (r.status === 'rejected') throw r.reason;
        else { const t = await b.take(chance(2) === 0); assert.ok(t.places >= 1 && t.places <= q.big); try { await use(t.places); } finally { t.done(); } }
      } catch (e) { if (!e.stopped) throw e; } finally { over++; }
    });
    for (let quiet = 0; over < builds || busy.length;) { await soon(); if (stops.length && chance(3) === 0) stops.splice(chance(stops.length), 1)[0].abort(); if (busy.length) { busy.splice(chance(busy.length), 1)[0](); quiet = 0; } else assert.ok(++quiet < 50, `round ${round}: ${builds - over} builds wait forever`); }
    await Promise.all(all); await soon();
    assert.equal(q.free, most); assert.equal(q.heavy + q.others + q.files, 0); assert.equal(q.builds.size, 0); assert.ok(top === most || most > 9, 'and all places are used');
  }
});

test('the page hears of a longer wait only, and that it is over', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const said = [], waits = teller(why => said.push(why));
  waits('build'); t.mock.timers.tick(300); waits(''); t.mock.timers.tick(1000);
  assert.deepEqual(said, []);
  waits('build'); t.mock.timers.tick(200); waits('program'); t.mock.timers.tick(399); assert.deepEqual(said, []);
  t.mock.timers.tick(1); waits('program'); waits('build'); waits(''); waits('');
  assert.deepEqual(said, ['program', 'build', '']);
});
