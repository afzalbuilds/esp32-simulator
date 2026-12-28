// The examples with nothing connected to the board: what does a real ESP32 say, and what does the emulated chip say?
//   node test/board/examples.mjs --chip                     run them in real hardware mode
//   node test/board/examples.mjs --board --port <port>      run the same firmware on the board. This replaces the program that is on it!
//   node test/board/examples.mjs --show                     compare the texts
// Names of examples as further words: only these. The keys are never the ones of the user, so no sketch reaches a network. The one for the Arduino Cloud is left out.
// Something may be connected to pin 5 of the board. So the sketches use pin 26 in its place, and a sketch goes onto the board only
// when it left pin 5 alone in real hardware mode.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cache, root } from '../../server/build.mjs';
import { ide } from '../../server/real/install.mjs';
import { Session } from '../../server/session.mjs';

const here = fileURLToPath(new URL('.', import.meta.url)), args = process.argv.slice(2), has = a => args.includes(a), portAt = args.indexOf('--port'), port = portAt < 0 ? '' : args[portAt + 1];
const names = args.filter((a, i) => !a.startsWith('--') && (portAt < 0 || i !== portAt + 1)), folder = join(root, 'examples'), out = join(cache, 'board'), seconds = 8;
const all = readdirSync(folder).filter(n => existsSync(join(folder, n, 'sketch.ino')) && n !== '14-arduino-cloud' && (!names.length || names.some(x => n.startsWith(x)))).sort();
const circuit = { parts: [{ id: 'esp32', type: 'board', x: 0, y: 0 }], wires: [] };
const save = (place, name, text) => { mkdirSync(join(out, place), { recursive: true }); writeFileSync(join(out, place, `${name}.txt`), text); };
const free = text => text.replace(/\b([A-Z_]+ = )5([;,])/g, '$126$2').replace(/(lcd\(19, 18, |tft\(|reader\(|SD\.begin\(|\{19, 18, |\{4, )5\b/g, '$126');
const files = name => Object.fromEntries(readdirSync(join(folder, name)).filter(f => /\.(ino|h|cpp|c)$/.test(f)).map(f => [f, free(readFileSync(join(folder, name, f), 'utf8'))]));
const session = name => { const s = new Session(`examples-${name}`, `examples-${name}`); s.real = true; s.placeholders = true; s.setCircuit(circuit); return s; };
const run = (program, a) => new Promise(done => { let text = ''; const c = spawn(program, a); c.stdout.on('data', d => text += d.toString('latin1')); c.stderr.on('data', d => text += d); c.on('close', code => done({ code, text })); });

async function onChip(name) {
  const s = session(name), hear = s.fromSketch.bind(s); let text = '', five = false;
  s.fromSketch = line => { const [kind, pin, value] = line.split(' '); if (pin === '5' && (kind === 'M' ? +value & 2 : 'WwPFV'.includes(kind))) five = true; return hear(line); };
  s.on('event', e => { if (e.type === 'serial') text += e.text ?? ''; });
  try {
    const r = await s.run(files(name), { start: false });
    if (!r.ok) return console.log(`chip   ${name}: not built: ${r.errors[0]?.text}`);
    text = ''; await s.start('power'); await new Promise(r => setTimeout(r, (seconds + 2) * 1000));
    save('chip', `example-${name}`, text + (five ? '\n#uses pin 5\n' : '')); console.log(`chip   ${name}: ${text.length} letters${five ? ', USES PIN 5' : ''}`);
  } finally { s.close(); }
}
async function onBoard(name) {
  const before = join(out, 'chip', `example-${name}.txt`);
  if (!existsSync(before) || readFileSync(before, 'utf8').includes('#uses pin 5')) return console.log(`board  ${name}: left out${existsSync(before) ? ', it uses pin 5' : ', run it with --chip first'}`);
  const s = session(name);
  try {
    const r = await s.run(files(name), { start: false });
    if (!r.ok) return console.log(`board  ${name}: not built`);
    const tool = join(ide.folder, 'packages/esp32/tools/esptool_py'), esptool = join(tool, readdirSync(tool)[0], 'esptool'), b = s.binary, boot = join(ide.folder, 'packages/esp32/hardware/esp32', await ide.version(), 'tools/partitions/boot_app0.bin');
    const w = await run(esptool, ['--chip', 'esp32', '--port', port, '--baud', '460800', 'write-flash', '-z', '--flash-mode', 'keep', '--flash-freq', 'keep', '--flash-size', 'keep', '0x1000', `${b}.bootloader.bin`, '0x8000', `${b}.partitions.bin`, '0xe000', boot, '0x10000', `${b}.bin`]);
    if (w.code) return console.log(`board  ${name}: upload failed\n${w.text.slice(-400)}`);
    const t = await run('python3', [join(here, 'serial.py'), port, String(seconds)]);
    save('board', `example-${name}`, t.text); console.log(`board  ${name}: ${t.text.length} letters`);
  } finally { s.close(); }
}
/** The port of a real board first repeats some old bytes, and they can hide its first lines. So the text begins where the start program is loaded. */
const begin = text => text.slice(Math.max(0, text.indexOf('mode:DIO')));
/** Lines without their numbers: the values and the times are different every time. */
const plain = text => [...new Set(begin(text).replaceAll('\r', '').split('\n').filter(l => !/^(---|#times|#uses)/.test(l)).map(l => l.replace(/-?\d+(\.\d+)?/g, '0').trim()).filter(Boolean))];
function show() {
  let same = 0, other = 0;
  for (const name of all) {
    const [a, b] = ['board', 'chip'].map(p => join(out, p, `example-${name}.txt`)).map(f => existsSync(f) ? plain(readFileSync(f, 'utf8')) : null);
    if (!a || !b) continue;
    const onlyA = a.filter(l => !b.includes(l)), onlyB = b.filter(l => !a.includes(l));
    if (!onlyA.length && !onlyB.length) { same++; continue; }
    other++; console.log(`\n## ${name}\n${[...onlyA.slice(0, 8).map(l => `  board: ${l.slice(0, 150)}`), ...onlyB.slice(0, 8).map(l => `  chip:  ${l.slice(0, 150)}`)].join('\n')}`);
  }
  console.log(`\n${same} say the same, ${other} do not.`);
}
if (has('--chip')) { const rest = all.values(); await Promise.all([1, 2, 3, 4].map(async () => { for (const n of rest) await onChip(n); })); }
if (has('--board')) for (const n of all) await onBoard(n);
if (has('--show')) show();
process.exit();
