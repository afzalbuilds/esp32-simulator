// Builds and runs the examples without a browser and checks what test.json says. The folder test/sketches has more of them, only for the tests.
//   npm test                    everything
//   npm test -- 03-slider       only this one
//   npm test -- --offline       skip the tests that need the internet
//   npm test -- --memory        the examples look for wrong memory access (or --threads: for two threads that disturb each other)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { basename, join } from 'node:path';
import { home, root } from '../server/build.mjs';
import { open } from '../server/http.mjs';
import { prepareSecrets } from '../server/secrets.mjs';
import { Session } from '../server/session.mjs';
import { casesOf, runTest } from '../server/steps.mjs';
import { Cloud } from './cloud.mjs';

const args = process.argv.slice(2), offline = args.includes('--offline'), names = args.filter(a => !a.startsWith('--'));
const watch = args.includes('--memory') ? 'memory' : args.includes('--threads') ? 'threads' : '', found = join(home, '.cache', 'checks');
if (watch) { process.env.SIMULATOR_CHECK = watch; rmSync(found, { recursive: true, force: true }); mkdirSync(found, { recursive: true }); }
const places = [join(root, 'examples'), join(root, 'test', 'sketches')], dirOf = name => join(places.find(p => existsSync(join(p, name, 'test.json'))), name), load = name => open('examples', name, dirOf(name));
// Many tests look at the time. A small computer, like the ones of GitHub, must not do everything at once, or they come too late.
const small = availableParallelism() < 6;
await prepareSecrets();

/** More steps, only for the examples with Arduino Cloud: a value that came to the stand-in for it, or that somebody changes there. See test/cloud.mjs. */
const cloudSteps = cloud => ({
  arrives: (b, step) => b.until(() => JSON.stringify(cloud.value(step.arrives)) === JSON.stringify(step.is), step.within ?? 400, () => `${step.arrives} is ${JSON.stringify(cloud.value(step.arrives))}`),
  dashboard(b, step) { for (const [n, v] of Object.entries(step.dashboard)) cloud.set(n, v); }
});

async function check(name) {
  const project = await load(name), test = JSON.parse(readFileSync(join(dirOf(name), 'test.json')));
  if (test.network && offline) return { name, skipped: 'needs the internet' };
  const cloud = test.cloud ? await new Cloud({ things: test.cloud.things }).start() : null;
  const made = boards => { if (cloud) { boards[0].s.servers['iot.arduino.cc:8884'] = cloud.address; for (const [n, v] of Object.entries(test.cloud.values || {})) cloud.set(n, v); } };
  const after = boards => {
    const { libraries, warnings } = boards[0].built, missing = (test.libraries || []).filter(l => !libraries.some(b => b.toLowerCase().startsWith(l.toLowerCase())));
    if (missing.length) throw new Error(`library not used: ${missing.join(', ')}`);
    // The sketch complains, but the test did not wait for that: then something is wrong here.
    const trouble = boards.flatMap(b => b.log.match(/^.*Check the wires.*$/gm) || []).find(line => !casesOf(test).flatMap(t => t.steps).some(s => s.wait && line.includes(s.wait)));
    if (trouble) throw new Error(`the sketch says "${trouble}"`);
    if (warnings.length) throw new Error(`compiler warning: ${warnings[0].file}:${warnings[0].line} ${warnings[0].text}`);
  };
  const cases = casesOf(test);
  let steps = 0;
  try {
    for (const one of cases) {
      const r = await runTest({ id: `test-${name}`, project, source: dirOf(name), test: one, more: cloud ? cloudSteps(cloud) : {}, made, after, fresh: cases.length > 1 });
      if (!r.ok) return { name, ...r, error: one.name ? `${one.name}: ${r.error}` : r.error };
      steps += r.steps;
    }
    return { name, ok: true, steps };
  } finally { cloud?.stop(); }
}

const all = places.flatMap(p => readdirSync(p).filter(n => existsSync(join(p, n, 'test.json')) && (!names.length || names.includes(n))).sort());
if (names.length && all.length !== names.length) { console.error(`There is no example ${names.filter(n => !all.includes(n)).join(', ')}.`); process.exit(1); }

// First only the compiler works, and then the tests. What it made stays in .cache, so the tests do not wait for it.
await Promise.all(all.map(async name => { const project = await load(name); await new Session(`test-${name}`, `test-${name}`).run(project.files, { start: false }); }));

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
