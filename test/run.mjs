// Builds and runs the examples without a browser and checks what test.json says. The folder test/sketches has more of them, only for the tests.
//   npm test                    everything
//   npm test -- 03-slider       only this one
//   npm test -- --offline       skip the tests that need the internet
//   npm test -- --real          the examples run in real hardware mode, see docs/REAL-HARDWARE.md. It needs the ESP32 package of the Arduino IDE
//   npm test -- --real --slower=5     the same, as if this computer were five times slower
//   npm test -- --real --part=1/3     only every third example, from the first one. So several computers can share the work
//   npm test -- --memory        the examples look for wrong memory access (or --threads: for two threads that disturb each other)
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statfsSync } from 'node:fs';
import { availableParallelism, freemem, totalmem } from 'node:os';
import { basename, join } from 'node:path';
import { changeBoard } from '../parts/boards/change.mjs';
import { boardIn, onlyReal } from '../parts/boards/index.mjs';
import { home, root } from '../server/build.mjs';
import { open, programOf } from '../server/http.mjs';
import { prepareSecrets } from '../server/secrets.mjs';
import { state as realHardware } from '../server/real/install.mjs';
import { Session } from '../server/session.mjs';
import { casesOf, kinds, runTest, speedOf } from '../server/steps.mjs';
import { Cloud } from './cloud.mjs';

const args = process.argv.slice(2), offline = args.includes('--offline'), real = args.includes('--real'), names = args.filter(a => !a.startsWith('--')), slower = +(args.find(a => a.startsWith('--slower=')) || '').slice(9) || 1;
const asked = args.find(a => a.startsWith('--part')), [part, parts] = asked ? (/^--part=(\d+)\/(\d+)$/.exec(asked) || []).slice(1).map(Number) : [1, 1];
if (!(part >= 1 && part <= parts)) { console.error('Write the part like this: --part=1/3. That is the first of three parts.'); process.exit(1); }
const watch = args.includes('--memory') ? 'memory' : args.includes('--threads') ? 'threads' : '', found = join(home, '.cache', 'checks');
if (watch) { process.env.SIMULATOR_CHECK = watch; rmSync(found, { recursive: true, force: true }); mkdirSync(found, { recursive: true }); }
const places = [join(root, 'examples'), join(root, 'test', 'sketches')], dirOf = name => join(places.find(p => existsSync(join(p, name, 'test.json'))), name), testOf = name => JSON.parse(readFileSync(join(dirOf(name), 'test.json')));
/** "sketch": this test uses the sketch and the circuit of another one. So a long test has several folders that run at the same time. */
const load = name => { const from = testOf(name).sketch || name; return open('examples', from, dirOf(from)); };
// Many tests look at the time. No computer must do everything at once, or they come too late: half of the cores stay free for other programs, and a small computer, like the ones of GitHub, does three.
const cores = availableParallelism(), small = cores < 6, atOnce = real ? small ? 1 : 3 : small ? 3 : cores >> 1;
if (slower > 1) process.env.SIM_CHIP_SLOWER = slower;
await prepareSecrets();

const sayWarning = w => `${w.file}:${w.line} ${w.text}`;
/** The finished firmware of another example or test sketch. */
async function firmwareOf(name) {
  const { image, errors } = await programOf({ name, real, air: true, ...await load(name) });
  if (!image) throw new Error(`${name} does not compile: ${JSON.stringify(errors)}`);
  return image;
}
/** Pages of a stand-in for the internet can be the finished program of another sketch: { "firmware": "blink" }. */
async function withFirmware(test) {
  const pages = Object.values(test.answers || {}).flatMap(site => Object.values(site.pages || {}));
  for (const page of pages) if (page.firmware) page.text = await firmwareOf(page.firmware);
  return test;
}
/** Another choice for a setting of the board, see parts/board.mjs. */
const setting = key => (b, step) => { const c = b.project.circuit; b.project.circuit = { ...c, parts: c.parts.map(p => p.type === 'board' ? { ...p, props: { ...p.props, [key]: step[key] } } : p) }; b.s.setCircuit(b.project.circuit); };
/** More steps, only for our own tests. */
const moreSteps = {
  stop: b => b.s.stop(),
  /** The board's own network: its name, or null when there is none. */
  network: (b, step, within) => b.until(() => b.s.state().network === step.network, within, () => `the own network is ${b.s.state().network}`),
  /** The sketch must not compile, and the simulator must say why. */
  async fails(b, step) { const r = await b.s.run(b.project.files), all = (r.errors || []).map(e => e.text).join(' | '); if (r.missingLibraries?.length) throw Object.assign(new Error('library missing'), { missing: r.missingLibraries }); if (r.ok || !all.includes(step.fails)) throw new Error(r.ok ? 'it compiles, but it must not' : `the error is ${all}`); },
  /** The compiler must warn of this line, also when it had nothing to compile again. */
  warns(b, step) { const all = b.built.warnings.map(sayWarning); if (!all.some(w => w.includes(step.warns))) throw new Error(`the compiler warns of ${all.join(' | ') || 'nothing'}`); },
  /** How the flash memory is shared, for real hardware mode. And what a number in the sketch means, for an Arduino Nano ESP32. */
  scheme: setting('scheme'), numbering: setting('numbering'), usb: setting('usb'),
  /** { "ota": "blink" } sends the program of another sketch. */
  ota: async (b, step, within) => kinds.ota(b, typeof step.ota === 'string' ? { ...step, image: await firmwareOf(step.ota) } : step, within),
  /** { "firmware": "blink" } sends the finished program of another sketch to the page of the board. */
  async visit(b, step, within) {
    const { firmware } = step.upload || {};
    return kinds.visit(b, typeof firmware === 'string' ? { ...step, upload: { ...step.upload, firmware: false, text: await firmwareOf(firmware) } } : step, within);
  }
};
/** For the examples with Arduino Cloud: a value that came to the stand-in for it, or that somebody changes there. See test/cloud.mjs. */
const cloudSteps = cloud => ({
  arrives: (b, step) => b.until(() => JSON.stringify(cloud.value(step.arrives)) === JSON.stringify(step.is), step.within ?? 400, () => `${step.arrives} is ${JSON.stringify(cloud.value(step.arrives))}`),
  dashboard(b, step) { for (const [n, v] of Object.entries(step.dashboard)) cloud.set(n, v); }
});

async function check(name) {
  const project = await load(name), test = testOf(name);
  if (test.network && offline) return { name, skipped: 'needs the internet' };
  // An Arduino Uno, a Nano, a Nano R4 or a Raspberry Pi Pico always runs the real program, with or without --real. That needs the package of the Arduino IDE.
  const board = boardIn(project.circuit), lacks = onlyReal(board) && (await realHardware(board.chipId)).pieces.filter(p => !p.have);
  if (lacks?.length) return { name, skipped: `missing: ${lacks.map(p => p.name).join(', ')}` };
  // The real firmware only accepts the certificate of the real server, so the stand-in is no help there. The real server must refuse the placeholder keys.
  const cloud = test.cloud && !real ? await new Cloud({ things: test.cloud.things }).start() : null;
  const made = boards => {
    for (const b of boards) { b.s.real = real; b.s.placeholders = real && !!test.cloud; b.patience = b.s.real ? Math.max(3, slower) : 1; if (onlyReal(b.s.circuit.model)) b.s.setBaud(speedOf(b.project.files)); }   // the emulated chip needs a computer for itself, and its start needs time as on the real board
    if (cloud) { boards[0].s.servers['iot.arduino.cc:8884'] = cloud.address; for (const [n, v] of Object.entries(test.cloud.values || {})) cloud.set(n, v); }
  };
  const after = boards => {
    const all = casesOf(test).flatMap(t => t.steps).flatMap(s => s.real === !real ? [] : real && s.real ? [{ ...s, ...s.real }] : [s]), { libraries, warnings: said } = boards[0].built || { libraries: [], warnings: [] }, warnings = said.map(sayWarning).filter(w => !all.some(s => s.warns && w.includes(s.warns))), missing = (test.libraries || []).filter(l => !libraries.some(b => b.toLowerCase().startsWith(l.toLowerCase())));
    if (missing.length) throw new Error(`library not used: ${missing.join(', ')}`);
    // The sketch complains, but the test did not wait for that: then something is wrong here.
    const trouble = boards.flatMap(b => b.log.match(/^.*Check the wires.*$/gm) || []).find(line => !all.some(s => s.wait && line.includes(s.wait)));
    if (trouble) throw new Error(`the sketch says "${trouble}"`);
    if (warnings.length) throw new Error(`compiler warning: ${warnings[0]}`);
    // The page would show this hint to everybody who tries the example.
    const hint = boards.flatMap(b => b.s.hints).find(h => !all.some(s => s.hint && h.includes(s.hint)) && !(process.platform === 'win32' && h.includes('this computer cannot copy such a name')));   // the sketch "files" writes a name with a question mark
    if (hint) throw new Error(`a hint that no step waits for: "${hint}"`);
  };
  const cases = casesOf(await withFirmware(test));
  let steps = 0;
  try {
    for (const one of cases) {
      const r = await runTest({ id: `test-${name}`, project, source: dirOf(name), test: one, more: { ...moreSteps, ...(test.cloud ? cloudSteps(cloud) : {}) }, made, after, fresh: true, keep: one !== cases.at(-1) });
      if (!r.ok) return { name, ...r, error: one.name ? `${one.name}: ${r.error}` : r.error };
      steps += r.steps;
    }
    return { name, ok: true, steps };
  } finally { cloud?.stop(); }
}

const only = dir => { const t = JSON.parse(readFileSync(join(dir, 'test.json'))); return t.onlyReal ? 'real' : t.onlyUsual ? 'usual' : ''; };   // for example the texts of a crash, which come from the real firmware, or a long test with the stand-in for Arduino Cloud
const every = places.flatMap(p => readdirSync(p).filter(n => existsSync(join(p, n, 'test.json')) && only(join(p, n)) !== (real ? 'usual' : 'real') && (!names.length || names.includes(n))).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })));
for (const n of names.filter(n => !every.includes(n))) { console.error(places.some(p => existsSync(join(p, n, 'test.json'))) ? `${n} is only for ${real ? 'the usual way. Leave --real out.' : 'real hardware mode. Add --real.'}` : `There is no example ${n}.`); process.exitCode = 1; }
if (process.exitCode) process.exit();
const all = every.filter((_, i) => i % parts === part - 1);

// First only the compiler works, and then the tests. What it made stays in .cache, so the tests do not wait for it.
const live = !!process.env.CI;   // on GitHub, each step shows at once. When something hangs there, nobody can look what it was
/** How full this computer is. GitHub's Windows computers disappeared two times in the middle of the tests, and then there is no log. */
const room = when => { if (!live) return; const d = statfsSync(root), GB = n => (n / 2 ** 30).toFixed(1); console.log(`${when}: ${GB(d.bavail * d.bsize)} of ${GB(d.blocks * d.bsize)} GB free on this disk, ${GB(freemem())} of ${GB(totalmem())} GB of memory`); };
room('Before the compiler');
const building = all.values(), make = async () => {
  for (const name of building) {
    const project = await load(name), s = new Session(`test-${name}`, `test-${name}`), models = new Set(casesOf(JSON.parse(readFileSync(join(dirOf(name), 'test.json')))).flatMap(t => t.model ?? ''));
    s.real = real;
    for (const model of models) { s.setCircuit(model ? changeBoard(project.circuit, model).circuit : project.circuit); const r = await s.run(project.files, { start: false }), own = (r.errors || []).find(e => e.file && existsSync(join(root, 'runtime', 'src', e.file)));
      if (own) { console.log(`FAILED  The simulator itself does not compile on this computer: ${own.file}, line ${own.line}: ${own.text}`); process.exit(1); }   // then every test would fail, and that takes hours
      if (live) console.log(`built   ${name}${model && ` for ${model}`}${r.ok ? '' : `: it does not compile. ${(r.errors || []).map(e => `${e.file}:${e.line} ${e.text}`).join(' | ').slice(0, 400)}`}`); }
    s.close(true);
  }
};
await Promise.all(Array.from({ length: real ? 3 : all.length }, make));
room('After the compiler');

let bad = 0;
if (!names.length && part === 1) {
  const files = (real ? ['chip.mjs', 'chip-port.mjs', 'chip-tools.mjs', 'faults.test.mjs', 'sound.test.mjs'] : [...readdirSync(join(root, 'test')).filter(f => f.endsWith('.test.mjs')), '../server/real/pico/test/worker.test.mjs', '../server/real/pico/test/wifi.test.mjs', '../server/real/ra4m1/test/worker.test.mjs', '../server/real/ra4m1/test/wifi.test.mjs']).map(f => join(root, 'test', f));
  // A file that never ends is stopped after this time, and then it has a name.
  const minutes = real ? 40 : 20, child = spawn(process.execPath, ['--test', '--test-reporter=spec', `--test-timeout=${minutes * 60000}`, ...(small ? ['--test-concurrency=1'] : real ? [] : [`--test-concurrency=${atOnce}`]), ...files], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...(real ? { TEST_REAL: '1' } : {}) } }), r = { stdout: '', stderr: '' };
  for (const from of ['stdout', 'stderr']) child[from].setEncoding('utf8').on('data', text => { r[from] += text; if (live) process.stdout.write(text); });
  r.status = await new Promise(done => { child.on('error', e => { r.stderr += e; done(1); }); child.on('close', code => done(code ?? 1)); });
  if (r.status) { bad++; if (!live) console.log(r.stdout, r.stderr); }
  console.log(`${r.status ? 'FAILED' : 'ok    '}  ${real ? 'Start, Stop and EN at bad moments, uploads through the port, faults, sound, AI agents' : `small tests of the parts (${files.length} files)`}`);
  for (const [, name, why] of r.stdout.matchAll(/^\s*﹣ (.+?) \([\d.]+ms\) # (.+)$/gm)) console.log(`skip    ${name}: ${why}`);
}
const results = [], waiting = all.entries(), lane = async () => { for (const [i, name] of waiting) { results[i] = await check(name); show(); } };
let shown = 0, second = 0;
const again = [];   // failed at the first try
const say = r => console.log(r.skipped ? `skip    ${r.name}: ${r.skipped}` : r.ok ? `ok      ${r.name} (${r.steps} steps)` : `FAILED  ${r.name}: ${r.error}${r.log && !r.error.includes('Last text') ? ` The board says: ${JSON.stringify(r.log.slice(-400))}` : ''}`);
/** Prints what is done, in the order of the list. */
function show() { for (let r; (r = results[shown]); shown++) if (r.ok || r.skipped) say(r); else { again.push(shown); console.log(`again   ${r.name}: ${r.error}`); } }
await Promise.all(Array.from({ length: atOnce }, lane));
// Many tests at the same time make a slow computer miss a moment. So a failed one gets a second try, alone, and the result says so. When a lot fails, that is not the reason.
for (const i of again) {
  if (again.length <= 12) results[i] = await check(all[i]);
  if (results[i].ok) second++; else bad++;
  say(results[i]);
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
room('After the tests');
const skipped = results.filter(r => r.skipped).length;
console.log(`\n${bad ? `${bad} failed.` : 'Everything that ran passed.'}${second ? ` ${second} needed a second try.` : ''}${skipped ? ` ${skipped} not tested.` : ''}`);
process.exit(bad ? 1 : 0);
