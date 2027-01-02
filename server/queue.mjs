// How many compilers work at the same time, and which build gets the next place. All windows of this program share one queue, for the usual way and for arduino-cli.
import { availableParallelism, totalmem } from 'node:os';

const GB = 2 ** 30, setting = 'SIMULATOR_COMPILERS';
/**
 * What one compiler needs at its peak, when several work on a big library. Measured: three GCC 14 with FastLED had 1052 MB together, and one of them alone had 456 MB at most.
 * Others need less: GCC 14 with ArduinoIoTCloud 233 MB, Clang with FastLED 273 MB, the compiler for the ESP32 206 MB and its linker 303 MB, for the Pico 140 MB, for the Uno R4 113 MB.
 */
const each = 350 * 2 ** 20;
/**
 * The number of places. wish: what somebody wrote into the setting. cores: of this computer, or what a container may use. memory: in bytes. 2 GB stay free for the browser and the boards that
 * run, on a small computer half of the memory. Returns:
 * most    for all builds together. The memory decides. Four times the cores are always enough: then four windows have as many as if each of them was alone.
 * usual   for one build in the usual way: one core stays free for the rest of the computer. But two cores both work: then the example with Arduino Cloud needs 18 seconds in place of 32.
 * together  for all builds in the usual way: all cores. So a small sketch does not wait behind a big library.
 * cli     for one arduino-cli. It takes all cores itself, too. It keeps its places to the end, but mostly only one program works: for the example with Arduino Cloud about 29 of 35 seconds.
 *         So several of them may have more places than there are cores. When they had to share the cores, four windows with four boards needed 51 seconds in place of 40, and there were never more than 18 compilers at once.
 * wrong   a text, when the setting is wrong
 */
export function placesFor({ wish = '', cores, memory }) {
  const fits = Math.max(1, Math.floor((memory - Math.min(memory / 2, 2 * GB)) / each)), own = /^\s*0*([1-9]\d?|100)\s*$/.exec(wish)?.[1];
  const most = own ? +own : Math.min(cores * 4, fits), rest = Math.max(1, most - 1);
  return { most, usual: own ? most : Math.min(most, Math.max(Math.min(2, cores), cores - 1)), together: own ? most : Math.min(most, Math.max(2, cores)), cli: own ? rest : Math.min(rest, cores), wrong: wish.trim() && !own ? `${setting} is "${wish.slice(0, 40)}". It must be a whole number from 1 to 100: so many compilers work at the same time. Without it, the simulator chooses the number itself.` : '' };
}
/** In a container, totalmem() is the memory of the whole computer. constrainedMemory() knows the limit, and without a limit it is 0 or much too big. availableParallelism() knows the limit of the cores. */
export const memory = () => Math.min(totalmem(), process.constrainedMemory?.() || Infinity);
export const places = placesFor({ wish: process.env[setting], cores: availableParallelism(), memory: memory() });

/** What a build gets when nobody wants it any more. */
export const stopped = () => Object.assign(new Error('This build was stopped.'), { name: 'AbortError', stopped: true });

/**
 * Two kinds of builds come here. The usual way asks for one place for every file. arduino-cli gets some places at its start and keeps them to its end.
 * - Who has nothing yet comes first, and then who waits longest. So a small sketch never waits for all files of a big library.
 * - heavy: arduino-cli also has to make the core of a board, which takes long. All heavy builds together leave one place for the others. They wait for some places: with only one, such a build would take very long.
 * - Places that get free are kept for a heavy build that waits. In this time all others together have one place. So nobody waits forever.
 */
export class Queue {
  constructor({ most, usual = most, together = most, cli = most }) { Object.assign(this, { most, usual, together, cli, free: most, heavy: 0, others: 0, files: 0, tick: 0, big: Math.max(1, most - 1), least: Math.ceil(cli / 3) }); this.builds = new Set(); }
  /** One build. signal: it ends when nobody wants the build any more. waits(true): the build stands still, because others have all places. waits(false): it goes on. */
  join({ signal, waits = () => {} } = {}) {
    const queue = this, build = { held: 0, since: ++this.tick, jobs: [], waits };
    const ask = (more, end = signal) => new Promise((got, no) => {
      if (end?.aborted) return no(stopped());
      const job = { ...more, got: n => { end?.removeEventListener('abort', give); got(n); } }, give = () => { build.jobs.splice(build.jobs.indexOf(job), 1); no(stopped()); queue.next(); };
      end?.addEventListener('abort', give, { once: true });
      build.jobs.push(job); queue.builds.add(build); queue.next();
    });
    return {
      /** Waits for a place and does the job there. end: another signal for this job, when another build needs it, too. */
      async run(job, end) { await ask({ most: queue.usual }, end); try { return await job(); } finally { queue.files--; queue.back(build, 1); } },
      /** Some places for a program that starts compilers itself: how many it got, and what to call at its end. want: more would not help it. */
      async take(heavy = false, want = Infinity) { const n = await ask({ many: true, heavy, most: Math.min(queue.cli, queue.big, want) }); let once = false; return { places: n, done() { if (!once) { once = true; queue.back(build, n, heavy); } } }; }
    };
  }
  back(build, n, heavy) { build.held -= n; this.free += n; this[heavy ? 'heavy' : 'others'] -= n; this.next(); }
  /** Gives away what is free. */
  next() {
    for (let more = true; more;) {
      more = false;
      let kept = false;   // a heavy build waits for more places
      for (const b of [...this.builds].filter(b => b.jobs.length).sort((a, b) => !!a.held - !!b.held || a.since - b.since)) {
        const job = b.jobs[0], most = Math.min(this.free, job.many ? job.most : Math.min(job.most - b.held, this.together - this.files), job.heavy ? this.big - this.heavy : Infinity, kept && !job.heavy ? 1 - this.others : Infinity), least = job.heavy ? Math.min(this.least, this.big) : 1;
        if (most < least) { kept ||= !!job.heavy; continue; }
        const same = [...this.builds].filter(o => o.jobs[0]?.many && !!o.jobs[0].heavy === !!job.heavy).length, n = job.many ? Math.max(least, Math.ceil(most / same)) : 1;
        b.jobs.shift(); b.held += n; b.since = ++this.tick; this.free -= n; if (!job.many) this.files++; this[job.heavy ? 'heavy' : 'others'] += n;
        job.got(n); more = true; break;
      }
    }
    for (const b of this.builds) { b.waits(b.jobs.length > 0 && !b.held); if (!b.jobs.length && !b.held) this.builds.delete(b); }
  }
}
/** For the page: a build stands still, and why. Not when it is only a moment. say(why): with '' it goes on. */
export function teller(say) {
  let now = '', told = false, timer;
  return why => {
    if (why === now) return;
    now = why; clearTimeout(timer);
    if (told) { told = !!why; say(why); } else if (why) timer = setTimeout(() => { told = true; say(now); }, 400);
  };
}
export const queue = new Queue(places);
