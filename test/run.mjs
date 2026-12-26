// Builds and runs the examples without a browser and checks what test.json says.
//   npm test                    everything
//   npm test -- 03-slider       only this one
//   npm test -- --offline       skip the tests that need the internet
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { root } from '../server/build.mjs';
import { open } from '../server/http.mjs';
import { prepareSecrets } from '../server/secrets.mjs';
import { Session } from '../server/session.mjs';
import { Cloud } from './cloud.mjs';

const args = process.argv.slice(2), offline = args.includes('--offline'), names = args.filter(a => !a.startsWith('--'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Many tests look at the time. A small computer, like the ones of GitHub, must not do everything at once, or they come too late.
const small = availableParallelism() < 6;
await prepareSecrets();

async function check(name) {
  const project = await open('examples', name), test = JSON.parse(readFileSync(join(root, 'examples', name, 'test.json')));
  if (test.network && offline) return { name, skipped: 'needs the internet' };
  const s = new Session(`test${name}`, `test-${name}`);
  let log = '', from = 0, built = null;
  s.on('event', e => { if (e.type === 'serial') log += e.text; if (e.type === 'build') built = e; });
  s.setCircuit(project.circuit);
  const cloud = test.cloud ? await new Cloud({ things: test.cloud.things }).start() : null;   // see test/cloud.mjs
  if (cloud) { s.servers['iot.arduino.cc:8884'] = cloud.address; for (const [n, v] of Object.entries(test.cloud.values || {})) cloud.set(n, v); }
  const until = async (ok, ms, say) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error(say()); await sleep(10); } };
  const start = async () => { const r = await s.run(project.files); if (r.missingLibraries?.length) throw Object.assign(new Error(''), { missing: r.missingLibraries }); if (!r.ok) throw new Error(`does not compile: ${r.errors.map(e => `${e.file}:${e.line} ${e.text}`).join(' | ')}`); };
  let n = 0;
  try {
    if (!test.steps[0].erase) await start();
    for (const step of test.steps) {
      n++;
      const began = Date.now(), within = step.within ?? 4000;
      if (step.wait) {
        await until(() => log.indexOf(step.wait, from) >= 0, within, () => `"${step.wait}" did not come within ${within} ms. Last text: ${JSON.stringify(log.slice(-160))}`);
        from = log.indexOf(step.wait, from) + step.wait.length;
        if (step.after && Date.now() - began < step.after) throw new Error(`"${step.wait}" came after ${Date.now() - began} ms, too early`);
      } else if (step.never) {
        await sleep(step.for);
        if (log.indexOf(step.never, from) >= 0) throw new Error(`"${step.never}" came, but it must not`);
      } else if (step.part || step.pin || step.arrives) {
        const read = () => { if (step.arrives) return cloud.value(step.arrives); if (step.pin) return s.circuit.board.levels?.[step.pin]; const [id, key] = step.part.split('.'); return s.circuit.byId.get(id).view[key]; };
        const fits = v => ('is' in step ? JSON.stringify(v) === JSON.stringify(step.is) : true) && ('above' in step ? v > step.above : true) && ('below' in step ? v < step.below : true);
        await until(() => fits(read()), step.within ?? 400, () => `${step.part || step.pin || step.arrives} is ${JSON.stringify(read())}`);
      } else if (step.set) { const [id, key] = step.set.split('.'); s.setInput(id, key, step.to); if (s.circuit.byId.get(id).input[key] !== step.to) throw new Error(`cannot set ${step.set}`); }
      else if (step.dashboard) for (const [n, v] of Object.entries(step.dashboard)) cloud.set(n, v);
      else if (step.pulse) s.pulse(...step.pulse.split('.'));
      else if (step.cut) { const c = project.circuit; s.setCircuit({ ...c, parts: s.circuit.parts.map(p => ({ ...p })), wires: c.wires.filter(w => w.from !== step.cut && w.to !== step.cut) }); }
      else if (step.hint) await until(() => s.hints.some(h => h.includes(step.hint)), within, () => `no hint with "${step.hint}", only ${JSON.stringify(s.hints)}`);
      else if (step.type) s.serialIn(step.type);
      else if (step.router) s.setRouter(step.router);
      else if (step.baud) s.setBaud(step.baud);
      else if (step.restart) { from = log.length; await s.restart(); }
      else if (step.erase) await s.eraseFlash();
      else if (step.run) await start();
      else if (step.pause) await sleep(step.pause);
      else throw new Error(`unknown step ${JSON.stringify(step)}`);
    }
    const missing = (test.libraries || []).filter(l => !built.libraries.some(b => b.toLowerCase().startsWith(l.toLowerCase())));
    if (missing.length) throw new Error(`library not used: ${missing.join(', ')}`);
    if (built.warnings.length) throw new Error(`compiler warning: ${built.warnings[0].file}:${built.warnings[0].line} ${built.warnings[0].text}`);
    return { name, ok: true, seconds: built.seconds, steps: n };
  } catch (e) { if (e.missing) return { name, skipped: `not tested, library missing: ${e.missing.join(', ')}` }; return { name, ok: false, error: `step ${n}: ${e.message}${s.hints.length ? ` Hints: ${s.hints.join(' | ')}` : ''}`, step: test.steps[n - 1] }; } finally { s.close(); cloud?.stop(); }
}

const all = readdirSync(join(root, 'examples')).filter(n => existsSync(join(root, 'examples', n, 'test.json')) && (!names.length || names.includes(n))).sort();
if (names.length && all.length !== names.length) { console.error(`There is no example ${names.filter(n => !all.includes(n)).join(', ')}.`); process.exit(1); }

// First only the compiler works, and then the tests. What it made stays in .cache, so the tests do not wait for it.
await Promise.all(all.map(async name => { const project = await open('examples', name); await new Session(`test${name}`, `test-${name}`).run(project.files, { start: false }); }));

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
const skipped = results.filter(r => r.skipped).length;
console.log(`\n${bad ? `${bad} failed.` : 'Everything that ran passed.'}${skipped ? ` ${skipped} not tested.` : ''}`);
process.exit(bad ? 1 : 0);
