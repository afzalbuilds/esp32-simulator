// Compares the simulator with a real ESP32. The same sketch runs on the board, in real hardware mode and in the usual way.
//   node test/board/compare.mjs --usual --chip              run the probes in both ways of the simulator
//   node test/board/compare.mjs --board --port <port>       run them on the board. This replaces the program that is on it!
//   node test/board/compare.mjs --show                      compare what is there already
//   ... --board --port <port> --wifi <file> home            the probe "home" on the board. It joins your network. The file is an arduino_secrets.h of yours
// Names of probes as further words: only these. BOARD_PROBES=<folder>: sketches from another folder, for experiments. What a place said is in .cache/board/<place>/<probe>.txt.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cache } from '../../server/build.mjs';
import { ide } from '../../server/real/install.mjs';
import { Session } from '../../server/session.mjs';

const here = fileURLToPath(new URL('.', import.meta.url)), args = process.argv.slice(2), has = a => args.includes(a), after = a => has(a) ? args[args.indexOf(a) + 1] : '', port = after('--port'), wifi = after('--wifi');
const names = args.filter((a, i) => !a.startsWith('--') && !['--port', '--wifi'].includes(args[i - 1])), folder = process.env.BOARD_PROBES || join(here, 'probes'), probes = readdirSync(folder).filter(n => !names.length || names.includes(n)), out = join(cache, 'board');
const rules = JSON.parse(readFileSync(join(here, 'rules.json')));
const files = name => ({ 'sketch.ino': readFileSync(join(folder, name, `${name}.ino`), 'utf8'), 'probe.h': readFileSync(join(here, 'probe.h'), 'utf8') });
const circuit = { parts: [{ id: 'esp32', type: 'board', x: 0, y: 0 }], wires: [] }, answer = '123,abc and a line end\n', asks = '#send me', seconds = name => rules.seconds[name] || 40;
const save = (place, name, text) => { mkdirSync(join(out, place), { recursive: true }); writeFileSync(join(out, place, `${name}.txt`), text); };

async function simulate(name, real) {
  const place = real ? 'chip' : 'usual', s = new Session(`board-${place}-${name}`, `board-${place}-${name}`); s.real = real; s.setCircuit(name === 'serial' && !real ? { ...circuit, wires: [{ from: 'esp32.D18', to: 'esp32.D19' }] } : circuit);
  let text = '', sent = false, saving, heard = Date.now(); const hints = [];   // a sketch that says nothing for a long time does not go on any more
  s.on('event', e => { if (e.type === 'serial') { text += e.text ?? ''; heard = Date.now(); clearTimeout(saving); saving = setTimeout(() => save(place, name, text), 300); } if (e.type === 'hint') hints.push(e.text); });
  try {
    const r = await s.run(files(name), { start: false });
    if (!r.ok) { save(place, name, `!not built\n${r.errors.map(e => `${e.file}:${e.line} ${e.text}`).join('\n')}\n`); return console.log(`${place}  ${name}: not built: ${r.errors[0]?.text}`); }
    await s.start('power');
    for (const end = Date.now() + seconds(name) * 1000 * (real ? 4 : 1); Date.now() < end && Date.now() - heard < 14000 * (real ? 2 : 1) && !/^=end 1/m.test(text); await new Promise(r => setTimeout(r, 50))) if (!sent && text.includes(asks)) { sent = true; await new Promise(r => setTimeout(r, 300)); s.serialIn(answer); }
    clearTimeout(saving); save(place, name, text + hints.map(h => `!hint ${h}\n`).join(''));
    console.log(`${place}  ${name}: ${/^=end 1/m.test(text) ? 'ready' : 'DID NOT END'}`);
  } finally { s.close(); }
}
const run = (program, a) => new Promise(done => { let text = ''; const c = spawn(program, a); c.stdout.on('data', d => text += d.toString('latin1')); c.stderr.on('data', d => text += d); c.on('close', code => done({ code, text })); });
/**
 * The Wi-Fi of a person. The file goes into the compiler and nowhere else: what the board says is masked before it is saved, and afterwards all
 * folders with the program are removed. Only the board still has it, until something else is written there.
 */
function withWifi(s) {
  const text = readFileSync(wifi, 'utf8'), keys = [...text.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)].map(m => m[1]).filter(k => k.length > 2).sort((a, b) => b.length - a.length), prepare = s.prepare.bind(s);
  s.prepare = async () => { const dir = await prepare(); s.secrets = { ...s.secrets, text }; return dir; };
  return {
    mask: t => keys.reduce((t, k) => t.split(k).join('*****'), t).replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, '*.*.*.*').replace(/\b(?:[\da-f]{2}:){5}[\da-f]{2}\b/gi, '**:**'),
    clean() { const place = join(cache, 'real', s.project), note = join(place, '.last.json'), made = existsSync(note) && dirname(JSON.parse(readFileSync(note)).firmware || ''); for (const f of [s.dir, place, made]) if (f && f.length > 20) rmSync(f, { recursive: true, force: true }); }
  };
}
/** The same three files that the emulated chip gets. */
async function onBoard(name) {
  if (name === 'home' && !wifi) return console.log('board  home: left out. It joins a real network: add --wifi <file>');
  const s = new Session(`board-${wifi ? 'wifi' : 'chip'}-${name}`, `board-${wifi ? 'wifi' : 'chip'}-${name}`); s.real = true; s.setCircuit(circuit); const mine = wifi ? withWifi(s) : { mask: t => t, clean() {} };
  try {
    const r = await s.run(files(name), { start: false });
    if (!r.ok) return console.log(`board  ${name}: not built`);
    const tool = join(ide.folder, 'packages/esp32/tools/esptool_py'), esptool = join(tool, readdirSync(tool)[0], 'esptool'), b = s.binary;
    const boot = join(ide.folder, 'packages/esp32/hardware/esp32', await ide.version(), 'tools/partitions/boot_app0.bin');
    const w = await run(esptool, ['--chip', 'esp32', '--port', port, '--baud', '460800', 'write-flash', '-z', '--flash-mode', 'keep', '--flash-freq', 'keep', '--flash-size', 'keep', '0x1000', `${b}.bootloader.bin`, '0x8000', `${b}.partitions.bin`, '0xe000', boot, '0x10000', `${b}.bin`]);
    if (w.code) { console.log(`board  ${name}: upload failed\n${mine.mask(w.text.slice(-600))}`); return; }
    const t = await run('python3', [join(here, 'serial.py'), port, String(seconds(name)), '=end 1', '--send-after', asks, answer.replace('\n', '\\n')]);
    save('board', name, mine.mask(t.text)); console.log(`board  ${name}: ${t.code ? `DID NOT END (${t.code})` : 'ready'}`);
  } finally { s.close(); mine.clean(); }
}

const read = (place, name) => { const f = join(out, place, `${name}.txt`); if (!existsSync(f)) return null; const text = readFileSync(f, 'utf8').replaceAll('\r', ''), map = new Map(); for (const [, k, v] of text.matchAll(/^=(\S+) ?(.*)$/gm)) map.set(k, v.trim()); return { map, text }; };
/** Is it the same? A rule can allow a difference: { "near": 0.1 } one tenth, { "within": 5 } that many, { "show": true } only show it. */
function same(rule, a, b) {
  if (a === b) return true; if (b === undefined || a === undefined) return false;
  const x = parseFloat(a), y = parseFloat(b);
  if (rule?.near !== undefined && Math.abs(x - y) <= Math.abs(x) * rule.near + (rule.within || 0)) return true;
  return rule?.within !== undefined && Math.abs(x - y) <= rule.within;
}
function ruleOf(name, key, place) { for (const [sign, rule] of Object.entries(rules.rules)) { const [p, k] = sign.split(':'); if (new RegExp(`^(?:${p.replace(/^\*$/, '.*')})$`).test(name) && new RegExp(`^(?:${k})$`).test(key) && (!rule.only || rule.only === place)) return rule; } return null; }
function show() {
  let different = 0, equal = 0;
  for (const name of probes) {
    const board = read('board', name), others = ['chip', 'usual'].map(p => [p, read(p, name)]);
    const base = board || others[0][1]; if (!base) continue;
    console.log(`\n## ${name}${board ? '' : ' (no answers of a real board yet: compared with real hardware mode)'}`);
    for (const key of new Set([...base.map.keys(), ...others.flatMap(([, o]) => [...(o?.map.keys() || [])])])) {
      const cells = others.map(([p, o]) => { const rule = ruleOf(name, key, p), v = o?.map.get(key), a = base.map.get(key); return { p, v, state: !o ? 'none' : same(rule, a, v) ? 'same' : rule?.show ? 'shown' : 'different' }; });
      cells.forEach(c => { if (c.state === 'different') different++; else if (c.state === 'same') equal++; });
      if (cells.some(c => c.state === 'different' || has('--all'))) console.log(`${key.padEnd(26)} ${board ? 'board' : 'chip '}: ${String(base.map.get(key)).padEnd(30)} ${cells.map(c => `${c.p}: ${c.state === 'same' ? '=' : `${c.v}${c.state === 'shown' ? ' (known)' : ' <<<'}`}`.padEnd(34)).join(' ')}`);
    }
  }
  console.log(`\n${equal} the same, ${different} different.`);
}

if (has('--usual')) { const all = probes.filter(n => !rules.onlyBoard.includes(n)).values(); await Promise.all([1, 2, 3].map(async () => { for (const n of all) await simulate(n, false); })); }
// The emulated chip needs a processor core for itself. The probes that measure times run alone, after the others.
if (has('--chip')) { const alone = probes.filter(n => rules.alone.includes(n)), rest = probes.filter(n => !alone.includes(n)).values(); await Promise.all([1, 2, 3].map(async () => { for (const n of rest) await simulate(n, true); })); for (const n of alone) await simulate(n, true); }
if (has('--board')) { if (!port) throw new Error('Which port? Add --port <port>'); for (const n of probes) await onBoard(n); }
if (has('--show') || !args.some(a => ['--usual', '--chip', '--board'].includes(a))) show();
process.exit();
