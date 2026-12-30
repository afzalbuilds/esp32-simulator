// Tests the projects of a folder and writes reports, for a terminal and for computers that test after every change. docs/TESTING.md explains it.
//   node simulator.mjs --test                      all of your own projects that have a test.json
//   node simulator.mjs --test my-lamp ../sketches  these projects, and all projects in these folders
// Options: --junit file   --json file   --limit seconds for one test (300)   --patience how many times longer the steps may wait (1)
//          --real: real hardware mode, see docs/REAL-HARDWARE.md. There the limit is 600 and the patience 3, because the compiler and the chip need more time
// Ends with 0 when everything is good, with 1 when a test failed, and with 2 when there was nothing to test.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { boardIn, boards as known, onlyReal } from '../parts/boards/index.mjs';
import { compiler, noCompiler } from './build.mjs';
import { base, cleanName, isCode } from './http.mjs';
import { installReal, state as realHardware } from './real/install.mjs';
import { loadSecrets, prepareSecrets } from './secrets.mjs';
import { badStep, Board, casesOf, runTest, speedOf } from './steps.mjs';

const quote = v => JSON.stringify(v);

/** All folders with a test.json, in this one and below it. */
async function find(dir, deep = 0) {
  if (existsSync(join(dir, 'test.json'))) return [dir];
  const inside = deep < 6 ? await readdir(dir, { withFileTypes: true }).catch(() => []) : [];
  return (await Promise.all(inside.filter(e => e.isDirectory() && !/^\.|^node_modules$/.test(e.name)).sort((a, b) => a.name.localeCompare(b.name)).map(e => find(join(dir, e.name), deep + 1)))).flat();
}
/** A folder, or the name of a project: "my-lamp", "examples/01-blink". */
async function foldersOf(names) {
  if (!names.length) return find(base('projects'));
  const all = [];
  for (const name of names) {
    const [, folder = 'projects', project] = /^(?:(examples|projects)\/)?([\w-]+)$/.exec(name) || [], places = [resolve(name), ...(project ? [join(base(folder), project)] : [])].filter(existsSync);
    const found = (await Promise.all(places.map(p => find(p)))).find(f => f.length);
    if (!found) throw new Error(places.length ? `There is no test.json in ${name}.` : `There is no folder and no project "${name}".`);
    all.push(...found);
  }
  return [...new Set(all)];
}

/** One board for each chip of these projects, and of the boards that their tests choose. A file that nobody can read says so in its own test. */
async function chipsOf(folders) {
  const names = await Promise.all(folders.map(async dir => {
    const [circuit, test] = await Promise.all(['circuit.json', 'test.json'].map(f => readFile(join(dir, f), 'utf8').then(JSON.parse).catch(() => null)));
    return casesOf(test).flatMap(t => t.model ?? boardIn(circuit).name);
  }));
  return [...new Map(names.flat().map(name => known.get(name)).filter(Boolean).map(b => [b.chipId, b])).values()];
}

/** A test may not go on for ever, and a board that stopped does nothing any more. */
class Watched extends Board {
  halt(waiting) { return Date.now() > this.end_ ? 'The time for this test is over (--limit)' : waiting && ['stopped', 'error'].includes(this.s.status) ? 'The board is not running' : ''; }
}

/** Does all tests of one folder. */
async function testFolder(dir, { limit, patience, real }) {
  // Two folders can have the same name, so the name of their memory on this computer also has some letters that only fit this folder.
  const name = basename(dir), clean = cleanName(name) || 'sketch', id = `test-${clean}-${createHash('sha256').update(dir).digest('hex').slice(0, 8)}`, out = more => ({ project: name, dir, ...more });
  let cases, project;
  try {
    const read = async (f, or) => { const text = await readFile(join(dir, f), 'utf8').catch(e => { if (or && e.code === 'ENOENT') return or; throw e; }); try { return JSON.parse(text); } catch (e) { throw new Error(`${f} is not right JSON: ${e.message}`); } };
    const files = {};
    for (const f of await readdir(dir)) if (isCode(f)) files[f] = await readFile(join(dir, f), 'utf8');
    if (!Object.keys(files).some(f => f.endsWith('.ino'))) throw new Error('This folder has no sketch (a file that ends with .ino).');
    project = { files, circuit: await read('circuit.json', '{"parts":[],"wires":[]}'), keys: clean };
    cases = casesOf(await read('test.json'));
    if (!cases.length) throw new Error('test.json has no tests.');
    for (const { name: test, steps } of cases) (steps || []).forEach((s, i) => { const why = badStep(s); if (why) throw new Error(`test.json${test ? `, "${test}"` : ''}, step ${i + 1}: ${why}.`); });
    if (cases.some(c => c.cloud)) throw new Error('This test needs a stand-in for Arduino Cloud. That works only with "npm test" in the folder of the simulator.');
  } catch (e) { return [out({ ok: false, error: e.message, seconds: 0 })]; }
  const results = [];
  for (const test of cases) {
    let boards = [];
    const began = Date.now(), late = setTimeout(() => boards.forEach(b => b.s.stop()), limit * 1000);
    const baud = speedOf(project.files);
    const made = all => { boards = all; for (const b of all) { b.end_ = began + limit * 1000; b.s.real = real; b.patience = b.s.real ? Math.max(3, patience) : patience; b.s.setBaud(baud); } };
    const r = await runTest({ id, name: id, Kind: Watched, project, source: dir, test, made, fresh: true }).catch(e => ({ ok: false, error: e.message }));
    clearTimeout(late);
    for (const b of boards) await b.s.eraseFlash(true).catch(() => {});
    const over = !r.ok && Date.now() - began >= limit * 1000 ? `The time for this test is over: ${limit} seconds (--limit).` : '';
    results.push(out({ test: test.name, ok: r.ok, steps: r.ok ? r.steps : Math.max(0, (r.step || 1) - 1), of: test.steps?.length || 0, seconds: +((Date.now() - began) / 1000).toFixed(1),
      ...(r.ok ? {} : { error: over || (r.missing ? `Library missing: ${r.missing.join(', ')}` : r.errors ? 'The sketch does not compile.' : r.error.replace(/^step 0: /, '')), step: r.step || undefined, what: r.step ? test.steps[r.step - 1] : undefined, errors: r.errors, missing_libraries: r.missing, serial: r.log?.slice(-3000) }) }));
    if (r.errors || r.missing) break;   // the other tests of this sketch cannot start, too
  }
  return results;
}

// ---------- reports ----------
const steps = r => `${r.steps} step${r.steps === 1 ? '' : 's'}`;
const title = r => r.test ? `${r.project}: ${r.test}` : r.project;
/** XML knows most control characters not at all, not even in the form &#7; */
const xml = t => String(t ?? '').toWellFormed().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '�').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const inOneLine = t => xml(t).replace(/\r?\n/g, '&#10;');
/** The form that Jenkins, GitLab and many others read. A project is a "testsuite". */
export function junit(results) {
  const sum = (list, f) => list.reduce((n, r) => n + f(r), 0), counts = list => `tests="${list.length}" failures="${list.filter(r => !r.ok).length}" errors="0" skipped="0" time="${sum(list, r => r.seconds).toFixed(1)}"`;
  const one = r => `    <testcase classname="${inOneLine(r.project)}" name="${inOneLine(r.test || r.project)}" time="${r.seconds.toFixed(1)}"${r.ok ? '/>' : `>\n      <failure message="${inOneLine(r.error)}">${xml(details(r).join('\n'))}</failure>${r.serial ? `\n      <system-out>${xml(r.serial)}</system-out>` : ''}\n    </testcase>`}`;
  const groups = [...Map.groupBy(results, r => r.dir).values()];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="Tuts ESP32 Simulator" ${counts(results)}>\n${groups.map(g => `  <testsuite name="${inOneLine(g[0].project)}" ${counts(g)}>\n${g.map(one).join('\n')}\n  </testsuite>`).join('\n')}\n</testsuites>\n`;
}
/** What helps to find the mistake: the step, or the lines that the compiler does not like. */
const details = r => [...(r.what ? [`Step ${r.step}: ${quote(r.what)}`] : []), ...(r.errors || []).slice(0, 20).map(e => `${e.file ? `${e.file}${e.line ? `:${e.line}` : ''}: ` : ''}${e.text}`), ...(r.missing_libraries ? [`Install it with: node simulator.mjs --install ${r.missing_libraries.map(quote).join(' ')}`] : [])];

/** GitHub reads commands from the output of a program ("::error …" and "##[…]"). Text of a sketch must never be one. */
const harmless = line => line.replace(/##\[/g, '# #[').replace(/::/g, ': :');
const command = (t, all = false) => String(t).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A').replace(all ? /[:,]/g : /$^/, c => c === ':' ? '%3A' : '%2C');
/** Marks the lines with mistakes in the pull request. */
export function marks(r, top) {
  const at = file => command(relative(top, join(r.dir, file)).replaceAll('\\', '/'), true), found = (r.errors || []).filter(e => e.file && e.line);
  return found.length ? found.slice(0, 10).map(e => `::error file=${at(e.file)},line=${+e.line},title=${command(title(r), true)}::${command(e.text)}`) : [`::error file=${at('test.json')},title=${command(title(r), true)}::${command([r.error, ...details(r)].join('\n'))}`];
}
const cell = t => String(t ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]).replace(/([\\|`*_[\]])/g, '\\$1').replace(/\s*\n\s*/g, ' ').slice(0, 400);
export const summary = results => `### Tuts ESP32 Simulator: ${results.filter(r => r.ok).length} of ${results.length} tests passed\n\n| | Test | Seconds | What happened |\n|---|---|---|---|\n${results.map(r => `| ${r.ok ? '✅' : '❌'} | ${cell(title(r))} | ${r.seconds} | ${r.ok ? steps(r) : cell(r.error)} |`).join('\n')}\n`;

// ---------- the command ----------
export async function testCommand(args, { version = '' } = {}) {
  const real = args.includes('--real'), names = [], options = { junit: '', json: '', limit: real ? 600 : 300, patience: real ? 3 : 1 };
  args = args.filter(a => a !== '--real');
  for (let i = 0; i < args.length; i++) {
    const [, key, value] = /^--(\w+)(?:=(.*))?$/s.exec(args[i]) || [];
    if (!key) { names.push(args[i]); continue; }
    if (!Object.hasOwn(options, key)) throw new Error(`There is no option --${key}. The options are: ${[...Object.keys(options), 'real'].map(o => `--${o}`).join(', ')}.`);
    const given = value ?? args[++i];
    if (!given) throw new Error(`--${key} needs a value.`);
    if (typeof options[key] === 'number' && !(+given > 0 && +given <= 3600)) throw new Error(`--${key} is a number from 1 to 3600.`);
    options[key] = typeof options[key] === 'number' ? +given : given;
  }
  await prepareSecrets();
  const folders = await foldersOf(names);
  if (!folders.length) throw new Error('No project has a test. A test is the file test.json next to the sketch, see docs/TESTING.md.');
  const missing = [], used = await chipsOf(folders);
  for (const board of used) if ((real && board.chip.real || onlyReal(board)) && !(await realHardware(board.chipId)).ready) missing.push(board);
  if (missing.length) throw new Error(`${real ? 'Real hardware mode is not complete on this computer.' : `This computer lacks something for the ${missing[0].name}.`} Get it with: ${installReal(...missing)}`);
  if (!real && !compiler && !used.every(onlyReal)) throw new Error(noCompiler);
  // A report can go to a public place, so the keys of all projects are covered in every word of it.
  const { mask } = await loadSecrets('', { all: true }), github = process.env.GITHUB_ACTIONS === 'true', top = process.env.GITHUB_WORKSPACE || process.cwd();
  const covered = v => typeof v === 'string' ? mask(v) : Array.isArray(v) ? v.map(covered) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, covered(x)])) : v;
  const print = [options.junit, options.json].includes('-') ? console.error : console.log, safe = t => { t = t.replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, '�'); return github ? harmless(t) : t; };   // "-": the report itself goes to the output

  // Tests look at the time, so a small computer does not do everything at once.
  const all = [], waiting = folders.entries(), small = availableParallelism() < 6, lane = async () => {
    for (const [i, dir] of waiting) {
      all[i] = covered(await testFolder(dir, { ...options, real }));
      for (const r of all[i]) {
        print(safe(r.ok ? `ok      ${title(r)} (${steps(r)}, ${r.seconds} s)` : `FAILED  ${title(r)}: ${r.error}`));
        if (r.ok) continue;
        for (const line of [...details(r), ...(r.serial?.trim() ? ['The last lines of the board:', ...r.serial.trimEnd().split('\n').slice(-12).map(l => `| ${l}`)] : [])]) print(safe(`        ${line}`));
        if (github) for (const line of marks(r, top)) print(line);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(folders.length, real ? small ? 1 : 3 : small ? 2 : 4) }, lane));
  const results = all.flat(), ok = results.every(r => r.ok);
  const write = async (to, text) => { if (to === '-') return void await new Promise(done => process.stdout.write(text, done)); await mkdir(dirname(resolve(to)), { recursive: true }); await writeFile(to, text); };
  if (options.junit) await write(options.junit, junit(results));
  if (options.json) await write(options.json, `${JSON.stringify({ simulator: version, ...(real ? { real_hardware: true } : {}), ok, passed: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, tests: results.map(({ dir, ...r }) => ({ ...r, folder: relative(top, dir).replaceAll('\\', '/') || '.' })) }, null, 2)}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary(results)).catch(() => {});
  print(`\n${results.filter(r => r.ok).length} of ${results.length} tests passed.`);
  for (const o of [process.stdout, process.stderr]) await new Promise(done => o.write('', done));   // the program ends after this, and a slow reader still needs the rest
  return ok ? 0 : 1;
}
