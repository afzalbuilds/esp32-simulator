// Builds and runs the examples without a browser and checks what test.json says. The folder test/sketches has more of them, only for the tests.
//   npm test                    everything
//   npm test -- 03-slider       only this one
//   npm test -- --offline       skip the tests that need the internet
//   npm test -- --memory        the examples look for wrong memory access (or --threads: for two threads that disturb each other)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { availableParallelism } from 'node:os';
import { basename, join } from 'node:path';
import { parts } from '../parts/index.mjs';
import { home, root } from '../server/build.mjs';
import { getFile } from '../server/files.mjs';
import { open } from '../server/http.mjs';
import { prepareSecrets } from '../server/secrets.mjs';
import { Session } from '../server/session.mjs';
import { Cloud } from './cloud.mjs';

const args = process.argv.slice(2), offline = args.includes('--offline'), names = args.filter(a => !a.startsWith('--'));
const watch = args.includes('--memory') ? 'memory' : args.includes('--threads') ? 'threads' : '', found = join(home, '.cache', 'checks');
if (watch) { process.env.SIMULATOR_CHECK = watch; rmSync(found, { recursive: true, force: true }); mkdirSync(found, { recursive: true }); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const places = [join(root, 'examples'), join(root, 'test', 'sketches')], dirOf = name => join(places.find(p => existsSync(join(p, name, 'test.json'))), name), load = name => open('examples', name, dirOf(name));
// Many tests look at the time. A small computer, like the ones of GitHub, must not do everything at once, or they come too late.
const small = availableParallelism() < 6;
await prepareSecrets();

/** One simulated board, and the text that it sent. */
class Board {
  constructor(name, number, project, test) {
    this.log = ''; this.from = 0; this.built = null; this.project = project;
    const s = this.s = new Session(`test${number > 1 ? number : ''}${name}`, `test-${name}${number > 1 ? `-${number}` : ''}`);
    s.source = dirOf(name); s.servers = {};
    s.on('event', e => { if (e.type === 'serial') this.log += e.text; if (e.type === 'build') this.built = e; });
    s.setCircuit(project.circuit);
  }
  async start() {
    const r = await this.s.run(this.project.files);
    if (r.missingLibraries?.length) throw Object.assign(new Error(''), { missing: r.missingLibraries });
    if (!r.ok) throw new Error(`does not compile: ${r.errors.map(e => `${e.file}:${e.line} ${e.text}`).join(' | ')}`);
  }
}
/** A server of the internet, played by this test: { "api.example.com:80": { "text": "the answer" } } */
async function answers(list, servers) {
  const open_ = [];
  for (const [name, { text }] of Object.entries(list || {})) {
    const server = createServer((req, res) => res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' }).end(text)).listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    servers[name] = { host: '127.0.0.1', port: server.address().port }; open_.push(server);
  }
  return open_;
}
const until = async (ok, ms, say) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error(say()); await sleep(10); } };

/** Every kind of step in a test.json. `b` is the board, `step` the step, `within` the time that it may need. */
const does = {
  async wait(b, step, within) {
    const began = Date.now();
    await until(() => b.log.indexOf(step.wait, b.from) >= 0, within, () => `"${step.wait}" did not come within ${within} ms. Last text: ${JSON.stringify(b.log.slice(-160))}`);
    b.from = b.log.indexOf(step.wait, b.from) + step.wait.length;
    if (step.after && Date.now() - began < step.after) throw new Error(`"${step.wait}" came after ${Date.now() - began} ms, too early`);
  },
  async never(b, step) { await sleep(step.for); if (b.log.indexOf(step.never, b.from) >= 0) throw new Error(`"${step.never}" came, but it must not`); },
  // A value: of a part (led1.light), of a pin, of the cloud, or what a display shows.
  part(b, step) { const [id, key] = step.part.split('.'); return compare(step, step.part, () => b.s.circuit.byId.get(id).view[key]); },
  pin: (b, step) => compare(step, step.pin, () => b.s.circuit.board.levels?.[step.pin]),
  arrives: (b, step) => compare(step, step.arrives, () => b.cloud.value(step.arrives)),
  lit(b, step) { const p = b.s.circuit.byId.get(step.lit), [x, y, w, h] = step.area; return compare(step, step.lit, () => Array.from({ length: w * h }, (_, i) => parts[p.type].pixel(p, x + i % w, y + Math.floor(i / w))).filter(Boolean).length); },
  pixel(b, step) { const p = b.s.circuit.byId.get(step.pixel); return compare(step, step.pixel, () => parts[p.type].pixel(p, ...step.at)); },
  colors(b, step) { const p = b.s.circuit.byId.get(step.colors); return compare(step, step.colors, () => `#${(p.view.colors || '').slice(step.led * 6, step.led * 6 + 6)}`); },
  hint: (b, step, within) => until(() => b.s.hints.some(h => h.includes(step.hint)), within, () => `no hint with "${step.hint}", only ${JSON.stringify(b.s.hints)}`),
  // What a hand does.
  set(b, step) { const [id, key] = step.set.split('.'); b.s.setInput(id, key, step.to); if (step.keep !== false && b.s.circuit.byId.get(id).input[key] !== step.to) throw new Error(`cannot set ${step.set}`); },
  pulse: (b, step) => b.s.pulse(...step.pulse.split('.')),
  cut(b, step) { const c = b.project.circuit; b.s.setCircuit({ ...c, parts: b.s.circuit.parts.map(p => ({ ...p })), wires: c.wires.filter(w => w.from !== step.cut && w.to !== step.cut) }); },
  type: (b, step) => b.s.serialIn(step.type),
  router: (b, step) => b.s.setRouter(step.router),
  baud: (b, step) => b.s.setBaud(step.baud),
  async restart(b) { b.from = b.log.length; await b.s.restart(); },
  erase: b => b.s.eraseFlash(),
  run: b => b.start(),
  pause: (b, step) => sleep(step.pause),
  dashboard(b, step) { for (const [n, v] of Object.entries(step.dashboard)) b.cloud.set(n, v); },
  /** The phone of the page: a text that it must show, or something to do: connect, say, read, write, listen ... see server/phone.mjs */
  async phone(b, { phone }, within) {
    if (typeof phone === 'string') return until(() => JSON.stringify(b.s.phone.view).includes(phone), within, () => `the phone does not show "${phone}", only ${JSON.stringify(b.s.phone.view)}`);
    if (phone.what === 'connect') await until(() => b.s.phone.view.finds.some(f => f.kind === phone.kind), within, () => `the phone finds nothing of the kind ${phone.kind}`);
    b.s.phone.do(phone);
  },
  /** Somebody opens the web page of the board, or sends it a form or a file. */
  async visit(b, step, within) {
    const port = step.port || 80, door = () => b.s.state().doors.find(d => d.port === port);
    await until(door, within, () => `the board has no server at port ${port}`);
    const file = step.upload && new FormData();
    file?.append('file', new Blob([step.upload.text]), step.upload.name);
    const seen = await fetch(`http://127.0.0.1:${door().address}${step.visit}`, { ...(step.form || file ? { method: 'POST', body: file || new URLSearchParams(step.form) } : {}), headers: { ...(step.user ? { Authorization: `Basic ${btoa(step.user)}` } : {}), ...(step.browser ? { Accept: 'text/html,*/*' } : {}) }, signal: AbortSignal.timeout(within) }).then(async r => ({ status: r.status, text: await r.text() }), e => ({ status: 0, text: e.message }));
    if (seen.status !== (step.status || 200) || (step.has && !seen.text.includes(step.has))) throw new Error(`${step.visit} answered ${seen.status}: ${seen.text.slice(0, 200)}`);
  },
  /** A page opens a WebSocket to the board, sends a text and gets an answer. */
  async socket(b, step, within) {
    const door = () => b.s.state().doors.find(d => d.port === (step.port || 80));
    await until(door, within, () => `the board has no server at port ${step.port || 80}`);
    const socket = new WebSocket(`ws://127.0.0.1:${door().address}${step.socket}`, step.protocol || []);
    let got = '';
    socket.onmessage = m => { got += `${m.data}\n`; };
    try {
      await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = () => no(new Error('the WebSocket does not open')); setTimeout(() => no(new Error('the WebSocket does not open in time')), within); });
      if (step.send) socket.send(step.send);
      await until(() => got.includes(step.has), within, () => `the WebSocket got ${JSON.stringify(got)}`);
    } finally { socket.close(); }
  },
  /** A file on the board or on its card, for example "sd-card1/log.csv". */
  async file(b, step, within) {
    const [place, ...path] = step.file.split('/'), end = Date.now() + within;
    for (let text = ''; !text.includes(step.has);) { if (Date.now() > end) throw new Error(`${step.file} contains ${JSON.stringify(text.slice(0, 200))}`); await sleep(40); text = await getFile(b.s.project, place, path.join('/')).then(String, () => ''); }
  }
};
function compare(step, name, read) {
  const fits = v => (!('is' in step) || JSON.stringify(v) === JSON.stringify(step.is)) && (!('above' in step) || v > step.above) && (!('below' in step) || v < step.below);
  return until(() => fits(read()), step.within ?? 400, () => `${name} is ${JSON.stringify(read())}`);
}

async function check(name) {
  const project = await load(name), test = JSON.parse(readFileSync(join(dirOf(name), 'test.json')));
  if (test.network && offline) return { name, skipped: 'needs the internet' };
  const boards = Array.from({ length: test.boards || 1 }, (_, i) => new Board(name, i + 1, project, test)), first = boards[0];
  const cloud = test.cloud ? await new Cloud({ things: test.cloud.things }).start() : null;   // see test/cloud.mjs
  if (cloud) { first.cloud = cloud; first.s.servers['iot.arduino.cc:8884'] = cloud.address; for (const [n, v] of Object.entries(test.cloud.values || {})) cloud.set(n, v); }
  const servers = await answers(test.answers, first.s.servers), hints = () => { const all = boards.flatMap(b => b.s.hints); return all.length ? ` Hints: ${all.join(' | ')}` : ''; };
  let n = 0;
  try {
    if (!test.steps[0].erase) for (const b of boards) await b.start();
    for (const step of test.steps) {
      n++;
      const kind = Object.keys(does).find(k => k in step);
      if (!kind) throw new Error(`unknown step ${JSON.stringify(step)}`);
      await does[kind](boards[(step.board || 1) - 1], step, step.within ?? 4000);
    }
    const { libraries, warnings, seconds } = first.built, missing = (test.libraries || []).filter(l => !libraries.some(b => b.toLowerCase().startsWith(l.toLowerCase())));
    if (missing.length) throw new Error(`library not used: ${missing.join(', ')}`);
    // The sketch complains, but the test did not wait for that: then something is wrong here.
    const trouble = boards.flatMap(b => b.log.match(/^.*Check the wires.*$/gm) || []).find(line => !test.steps.some(s => s.wait && line.includes(s.wait)));
    if (trouble) throw new Error(`the sketch says "${trouble}"`);
    if (warnings.length) throw new Error(`compiler warning: ${warnings[0].file}:${warnings[0].line} ${warnings[0].text}`);
    return { name, ok: true, seconds, steps: n };
  } catch (e) {
    if (e.missing) return { name, skipped: `not tested, library missing: ${e.missing.join(', ')}` };
    return { name, ok: false, error: `step ${n}: ${e.message}${hints()}`, step: test.steps[n - 1] };
  } finally { for (const b of boards) b.s.close(); cloud?.stop(); for (const server of servers) server.close(); }
}

const all = places.flatMap(p => readdirSync(p).filter(n => existsSync(join(p, n, 'test.json')) && (!names.length || names.includes(n))).sort());
if (names.length && all.length !== names.length) { console.error(`There is no example ${names.filter(n => !all.includes(n)).join(', ')}.`); process.exit(1); }

// First only the compiler works, and then the tests. What it made stays in .cache, so the tests do not wait for it.
await Promise.all(all.map(async name => { const project = await load(name); await new Session(`test${name}`, `test-${name}`).run(project.files, { start: false }); }));

let bad = 0;
if (!names.length) {
  const files = readdirSync(join(root, 'test')).filter(f => f.endsWith('.test.mjs')).map(f => join(root, 'test', f));
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...(small ? ['--test-concurrency=1'] : []), ...files], { encoding: 'utf8' });
  if (r.status) { bad++; console.log(r.stdout, r.stderr); }
  console.log(`${r.status ? 'FAILED' : 'ok    '}  small tests of the parts (${files.length} files)`);
  for (const [, name, why] of r.stdout.matchAll(/^\s*﹣ (.+?) \([\d.]+ms\) # (.+)$/gm)) console.log(`skip    ${name}: ${why}`);
}
const results = [], waiting = all.entries(), lane = async () => { for (const [i, name] of waiting) results[i] = await check(name); };
await Promise.all(Array.from({ length: small ? 3 : all.length }, lane));
for (const r of results) {
  if (!r.ok && !r.skipped) bad++;
  console.log(r.skipped ? `skip    ${r.name}: ${r.skipped}` : r.ok ? `ok      ${r.name} (${r.steps} steps)` : `FAILED  ${r.name}: ${r.error}`);
}
// Two tasks of a sketch or of a library may share a variable of their own, as on the real board. Only our own code must not do that.
const ours = new Set(readdirSync(join(root, 'runtime'), { recursive: true }).map(f => basename(f)));
const notOurs = report => { const first = [...report.matchAll(/^\s+#0 .*$/gm)].slice(0, 2).map(m => /[ /]([\w.-]+\.(?:ino|cpp|c)):\d+/.exec(m[0])?.[1]); return first.length === 2 && first.every(f => f && !ours.has(f)); };
for (const file of watch ? readdirSync(found) : []) {
  const text = readFileSync(join(found, file), 'utf8'), reports = watch === 'threads' ? text.split('==================').filter(r => r.includes('WARNING') && !notOurs(r)) : [text];
  if (!reports.length) continue;
  bad++;
  console.log(`FAILED  ${watch}: ${file}\n${reports.join('\n').split('\n').filter(l => /ERROR|WARNING|runtime error|^\s+#\d|SUMMARY/.test(l)).slice(0, 14).join('\n')}`);
}
const skipped = results.filter(r => r.skipped).length;
console.log(`\n${bad ? `${bad} failed.` : 'Everything that ran passed.'}${skipped ? ` ${skipped} not tested.` : ''}`);
process.exit(bad ? 1 : 0);
