// Starts a program for a build, and ends it with everything that it has started. A compiler starts more programs, and each of them could go on alone.
import { execFile, spawn } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const windows = process.platform === 'win32', linux = process.platform === 'linux', most = 32 << 20, pause = ms => new Promise(r => setTimeout(r, ms));
const running = new Set();
process.on('exit', () => { for (const pid of running) kill(pid, 'SIGKILL'); });
const kill = (pid, how) => { try { process.kill(-pid, how); return true; } catch { return false; } };
/** All programs that still live: [number, number of the one that started it, its group]. A small Linux, like the one in our image, does not have "ps". */
async function everybody() {
  if (!linux) return new Promise(done => execFile('ps', ['-axo', 'pid=,ppid=,pgid='], { maxBuffer: most }, (error, out) => done(String(out).split('\n').map(l => l.trim().split(/\s+/).map(Number)).filter(l => l.length === 3))));
  const texts = await Promise.all((await readdir('/proc').catch(() => [])).filter(n => /^\d+$/.test(n)).map(n => readFile(`/proc/${n}/stat`, 'utf8').catch(() => '')));
  // The name in brackets can have spaces. After it: Z for a program that has ended, but nobody asked how. In a container without an init program it stays like that.
  return texts.map(t => [parseInt(t), ...t.slice(t.lastIndexOf(')') + 2).split(' ')]).filter(l => l.length > 3 && l[1] !== 'Z').map(l => [l[0], +l[2], +l[3]]);
}
/**
 * Ends the program and all that came from it, and waits until they are gone: after that, nobody writes into a file any more. Only for a program that was started with "detached".
 * arduino-cli gives every compiler a group of its own, and without arduino-cli nobody knows any more where they came from. So it has to stand still first. Then it also starts no new ones.
 */
export async function endAll(pid) {
  if (windows) return new Promise(done => execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => done()));
  if (!kill(pid, 'SIGSTOP')) return;
  const all = await everybody(), family = new Set([pid]);
  for (let n = 0; n < family.size;) { n = family.size; for (const [one, from] of all) if (family.has(from)) family.add(one); }
  const groups = new Set([pid, ...all.filter(([one, , group]) => one === group && family.has(one)).map(([one]) => one)]), send = how => { for (const g of groups) if (!kill(g, how)) groups.delete(g); };
  // With SIGTERM a compiler deletes its half files. A second one would stop it while it does that. Who is still there after 3 seconds gets no choice.
  send('SIGTERM'); send('SIGCONT');
  for (let i = 0; groups.size && i < 100; i++) { await pause(i < 10 ? 10 : 50); send(i < 60 ? 0 : 'SIGKILL'); if (linux) { const now = new Set((await everybody()).map(([, , group]) => group)); for (const g of groups) if (!now.has(g)) groups.delete(g); } }
}
/**
 * Runs a program to its end. Returns { ok, code, stdout, stderr, late, stopped }. late: it needed more than "timeout" milliseconds. stopped: the signal came. In both cases it is ended.
 * guard: for arduino-cli. Another small program starts it then, and ends it also when this program here is killed, see guard.mjs.
 */
export function launch(file, args, { signal, timeout = 0, guard = false, ...options } = {}) {
  if (signal?.aborted) return Promise.resolve({ ok: false, stopped: true, stdout: '', stderr: '' });
  return new Promise(done => {
    const all = { stdout: '', stderr: '' }, r = { ok: false };
    let child, timer, ending, size = 0;
    const end = why => { if (ending) return; r[why] = true; ending = guard ? child.stdin.end() : endAll(child.pid); };
    const stop = () => end('stopped'), over = async () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); await ending; running.delete(child?.pid); done({ ...r, ...all }); };
    try { child = guard ? spawn(process.execPath, [fileURLToPath(new URL('./guard.mjs', import.meta.url)), file, ...args], { windowsHide: true, ...options }) : spawn(file, args, { windowsHide: true, detached: !windows, stdio: ['ignore', 'pipe', 'pipe'], ...options }); } catch (e) { all.stderr = e.message; return over(); }
    if (!guard && !windows && child.pid) running.add(child.pid);
    child.stdin?.on('error', () => {});
    for (const from of ['stdout', 'stderr']) child[from].setEncoding('utf8').on('data', text => { if ((size += text.length) > most) end('much'); else all[from] += text; });
    child.on('error', e => { all.stderr ||= e.message; if (!child.pid) over(); });
    child.on('close', code => { r.code = code; r.ok = code === 0 && !ending; over(); });
    if (timeout) timer = setTimeout(end, timeout, 'late');
    signal?.addEventListener('abort', stop, { once: true });
  });
}
