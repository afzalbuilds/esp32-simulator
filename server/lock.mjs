// One after the other, for everything with the same name: in this program, and also between two simulator programs that share a folder.
//
// A lock is a file with a number at its end. An empty file: somebody works, and gives it a new time every two seconds. One byte in it: free. The highest number counts.
// Who wants a free lock creates the file with the next number. The system allows that only once, so two can never get the same one. The highest file always stays, and then
// nobody starts at 1 again. A lock whose time does not change any more belongs to a program that was killed, and the next one may take it.
// Nobody looks at the number of a process: two containers can have the same ones. And nobody compares clocks: who waits counts only its own time, and only while it is awake. So
// after the sleep of a computer, the other program has time to say that it is still there.
import { truncateSync } from 'node:fs';
import { mkdir, open, readdir, rm, stat, truncate, utimes } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { stopped } from './queue.mjs';

/** In milliseconds. beat: how often the owner gives a sign. look: how often the others look. dead: so long without a sign. */
export const times = { beat: 2000, look: 300, dead: 20000 };
const pause = (ms, signal) => new Promise((done, no) => { const end = () => { clearTimeout(timer); no(stopped()); }, timer = setTimeout(() => { signal?.removeEventListener('abort', end); done(); }, ms); if (signal?.aborted) end(); else signal?.addEventListener('abort', end, { once: true }); });
const orStopped = (work, signal) => !signal ? work : new Promise((done, no) => { const end = () => no(stopped()); if (signal.aborted) return end(); signal.addEventListener('abort', end, { once: true }); work.then(done, no).finally(() => signal.removeEventListener('abort', end)); });

// ---------- inside of this program ----------
const turns = new Map();
/** The turn of this one for a name. Returns what to call at the end. Who does not want to wait any more leaves, and the others keep their places. */
async function turnFor(name, signal, waits) {
  const before = turns.get(name), mine = Promise.withResolvers(), tail = Promise.resolve(before).then(() => mine.promise);
  turns.set(name, tail); tail.then(() => { if (turns.get(name) === tail) turns.delete(name); });
  if (before) try { waits('build'); await orStopped(before, signal); } catch (e) { mine.resolve(); throw e; }
  return mine.resolve;
}

// ---------- between two programs ----------
const held = new Set();
process.on('exit', () => { for (const h of held) try { truncateSync(h.file, 1); } catch { /* somebody has deleted it */ } });
let heart;
/** The sign of life for all locks of this program. Is the file gone, or is there a higher one? Then another program thought that we are dead, for example when this computer slept and the other one did not. */
async function beat() { for (const h of held) { const now = new Date(); if (await utimes(h.file, now, now).then(() => false, () => true) || await stat(`${h.path}.${h.number + 1}`).then(() => true, () => false)) { held.delete(h); h.lost.abort(); } } if (!held.size) { clearInterval(heart); heart = null; } }
async function highest(path) {
  const start = `${basename(path)}.`, all = (await readdir(dirname(path)).catch(() => [])).filter(f => f.startsWith(start) && /^\d+$/.test(f.slice(start.length))).map(f => +f.slice(start.length));
  return { number: Math.max(0, ...all), older: all.sort((a, b) => a - b).slice(0, -1) };
}
/** Takes the lock, or waits for it. broken: the one before was killed, so what it made can be half. */
async function fileLock(path, signal, waits) {
  await mkdir(dirname(path), { recursive: true });
  for (let seen = '', quiet = 0, last = performance.now(), broken = false, refused = 0; ; await pause(times.look, signal)) {
    const { number } = await highest(path), now = number ? await stat(`${path}.${number}`).catch(() => null) : { size: 1 }, passed = performance.now() - last;
    last = performance.now();
    if (!now) continue;   // it went away at this moment, so there is a higher one
    if (!now.size) {
      const sign = `${number} ${now.mtimeMs}`;
      quiet = sign === seen ? quiet + Math.min(passed, 2 * times.look) : 0; seen = sign;
      if (quiet < times.dead) { waits('program'); continue; }
      broken = true;
    }
    const mine = { path, number: number + 1, file: `${path}.${number + 1}`, lost: new AbortController() };
    try { await (await open(mine.file, 'wx')).close(); } catch (e) { if (e.code === 'EEXIST' || ['EPERM', 'EBUSY', 'EACCES'].includes(e.code) && ++refused < 20) continue; throw e; }   // another one was faster. Windows also refuses a file that goes away just now
    const after = await highest(path);
    if (after.number !== mine.number) { await rm(mine.file, { force: true }).catch(() => {}); continue; }   // we looked a long time ago, and the others are far ahead
    held.add(mine); heart ||= setInterval(beat, times.beat).unref();
    for (const n of after.older) await rm(`${path}.${n}`, { force: true }).catch(() => {});
    return { broken, lost: mine.lost.signal, async free() { if (held.delete(mine)) await truncate(mine.file, 1).catch(() => {}); } };
  }
}
/**
 * path: of the lock, in a folder that all programs share. Waits for its turn, first in this program and then between the programs. signal: nobody wants it any more.
 * waits(who): it has to wait, for another "build" of this program or for another "program". Returns { broken, lost, free() }. lost: a signal. Another program has taken the lock, so nothing that was made since then counts.
 */
export async function lock(path, { signal, waits = () => {} } = {}) {
  if (signal?.aborted) throw stopped();
  const end = await turnFor(path, signal, waits);
  try { const l = await fileLock(path, signal, waits); return { ...l, free: async () => { await l.free(); end(); } }; } catch (e) { end(); throw e; }
}
