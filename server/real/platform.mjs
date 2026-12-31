// Real hardware mode: the simulated board in the Arduino IDE, in its list of boards and in its list of ports. For that, the Arduino IDE needs a
// small board package, a folder with some text files and with the programs of server/ide. It has no compiler: the official package for the
// board builds the sketch, as for a real board. The descriptions of the board and of the build come from that package, too, so they are made
// on this computer, and only after a click in the page. docs/UPLOAD.md explains it for the people who use it.
// How such a folder has to look: https://arduino.github.io/arduino-cli/latest/platform-specification/
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, join, sep } from 'node:path';
import { boardOf, boards as all, noPort, portName, usual } from '../../parts/boards/index.mjs';
import { schemesOf } from '../../parts/boards/schemes.mjs';
import { arduinoFolder, root } from '../build.mjs';
import { ide } from './install.mjs';

const name = 'Tuts Simulator', { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')), programs = ['discovery.mjs', 'monitor.mjs', 'upload.mjs', 'loader.mjs', 'program.mjs', 'line.mjs'];
/** The board package has one folder for every official package. The name of the folder is the one of the kind of chip: libraries say with it for which boards they are.
 *  owner: who makes the official package. title, get: for a person who does not have it. */
const families = {
  esp32: { owner: 'esp32', title: 'ESP32 package', get: '"esp32" by Espressif Systems, version 3 or newer.' },
  avr: { owner: 'arduino', title: 'package for the Uno R3 and the Nano', get: '"Arduino AVR Boards" by Arduino, version 1.8.' },
  rp2040: { owner: 'rp2040', title: 'package for the Raspberry Pi Pico boards', get: '"Raspberry Pi Pico/RP2040/RP2350" by Earle F. Philhower, III, version 6. Its address for File > Preferences > Additional boards manager URLs is https://github.com/earlephilhower/arduino-pico/releases/download/global/package_rp2040_index.json' },
  renesas_uno: { owner: 'arduino', title: 'package for the Uno R4 and the Nano R4', get: '"Arduino UNO R4 Boards" by Arduino, version 1.6 or newer.' }
};
const familyOf = board => board.chip.core?.split(':')[1] || 'esp32';
/** The boards with a port: our name → { family, official: the board in the official package that is the same one, name, board }. */
const list = new Map([...all.values()].filter(b => !noPort(b)).map(b => [portName(b), { family: familyOf(b), official: b.name === usual ? 'esp32doit-devkit-v1' : b.arduino, name: `${b.name} (simulated)`, board: b }]));

/** The folder where the Arduino IDE keeps the sketches. */
export function sketchbook() {
  if (process.env.ARDUINO_DIRECTORIES_USER) return process.env.ARDUINO_DIRECTORIES_USER;
  try { const chosen = arduinoFolder(readFileSync(join(homedir(), '.arduinoIDE', 'arduino-cli.yaml'), 'utf8')); if (chosen) return chosen; } catch { /* no Arduino IDE 2 */ }
  return join(homedir(), ...process.platform === 'linux' ? ['Arduino'] : ['Documents', 'Arduino']);
}
const vendor = () => join(sketchbook(), 'hardware', 'tuts-esp32-simulator'), place = family => join(vendor(), family), ports = family => join(place(family), 'ports');
/** For the page: nobody has to see the name of the home folder. */
const short = path => path.startsWith(homedir() + sep) ? `~${path.slice(homedir().length)}` : path;

/** The address of Node.js for the Arduino IDE. A package manager puts every version into another folder, and a link to the newest one into the list PATH. */
function node() {
  const real = path => { try { return realpathSync(path); } catch { return ''; } }, exe = process.platform === 'win32' ? 'node.exe' : 'node', mine = real(process.execPath);
  return (process.env.PATH || '').split(delimiter).filter(Boolean).map(p => join(p, exe)).find(p => real(p) === mine) || process.execPath;
}

/**
 * boards.txt: the same settings as the boards of the official package. They only have another upload, and an ESP32 has the menu of the partition schemes as in the page.
 * What says how a real board looks on USB goes away: the Arduino IDE would take a real board for ours. Menus for the upload and for the kind of chip go
 * away, too, and their first choice stays: it can have other settings, for example how much memory there is.
 */
export function boardList(official, family = 'esp32') {
  const lines = official.split(/\r?\n/), out = [], menus = new Set(family === 'esp32' ? ['PartitionScheme'] : []), { owner } = families[family], fixed = family === 'esp32' ? [] : ['uploadmethod', 'cpu'];
  const not = family === 'esp32' ? /^(name=|upload\.tool|menu\.(UploadSpeed|EraseFlash|PartitionScheme)\.)/ : /^(name=|vid\.|pid\.|upload_port\.|bootloader\.|debug\.|upload\.(?!maximum_)|serial\.)/;
  for (const [id, board] of [...list].filter(([, b]) => b.family === family)) {
    const first = {};
    out.push(`${id}.name=${board.name}`, `${id}.upload_port.simulated=${id}`, `${id}.upload.tool.default=simulator`, `${id}.upload.tool.simulator=simulator`, `${id}.build.simulator=${id}`);
    for (const line of lines) {
      if (!line.startsWith(`${board.official}.`)) continue;
      let text = line.slice(board.official.length + 1);
      const [, menu, choice, rest] = /^menu\.(\w+)\.([^.=]+)[.=](.*)/.exec(text) || [];
      if (fixed.includes(menu)) { first[menu] ??= choice; if (first[menu] !== choice || !text.startsWith(`menu.${menu}.${choice}.`)) continue; text = rest; }
      if (not.test(text)) continue;
      if (menu && !fixed.includes(menu)) menus.add(menu);
      out.push(`${id}.${text.replace(/^(build\.(?:core|variant)|bootloader\.tool(?:\.default)?)=(?!.*:)/, `$1=${owner}:`)}`);   // these are in the other package
    }
    if (family === 'esp32') for (const [label, [table, room]] of Object.entries(schemesOf(boardOf()))) { const m = `${id}.menu.PartitionScheme.${table}`; out.push(`${m}=${label}`, `${m}.build.partitions=${table}`, `${m}.upload.maximum_size=${room}`); }
  }
  return [...lines.filter(l => menus.has(/^menu\.(\w+)=/.exec(l)?.[1])), ...out, ''].join('\n');
}
/** platform.txt: how to find the port, how to read it, and how to upload. The rest is in the other package, and some of its lines mean the folder of the package itself. */
export function platformRules(official, { folder, node, version, from, title = 'ESP32 package' }) {
  const program = file => `"${node}" "${join(folder, file)}"`;
  return [`# ${name} made this file from the ${title} ${from}. It makes it again when you switch on the port of the board.`, `name=${name}`, `version=${version}`,
    `pluggable_discovery.simulator.pattern=${program('discovery.mjs')}`, `pluggable_monitor.pattern.simulator=${program('monitor.mjs')}`,
    'tools.simulator.upload.protocol=simulator', 'tools.simulator.upload.params.verbose=', 'tools.simulator.upload.params.quiet=', `tools.simulator.upload.pattern=${program('upload.mjs')} "{upload.port.address}" "{build.path}" "{build.project_name}" "{build.simulator}"`,
    ...official.split(/\r?\n/).filter(l => l.includes('{runtime.platform.path}') && !/^(#|(pluggable_)?discovery\.|debug\.|tools\.(uf2conv|avrdude))/.test(l)).map(l => l.replaceAll('{runtime.platform.path}', '{build.core.platform.path}')), ''].join('\n');
}
const about = `This folder belongs to ${name}. With it, the Arduino IDE finds the simulated board.\nYou can delete it in the simulator, in the window "Port". You can also delete the folder "tuts-esp32-simulator" by hand.\n`;

/** Everything that belongs into the folder of a family now: name of the file → text. */
async function wanted(family) {
  const { owner, title, get } = families[family], [chip] = [...list.values()].filter(b => b.family === family).map(b => b.board.chipId), from = await ide.version(chip);
  if (!from) throw new Error(`Your Arduino IDE does not have the ${title}. Install it there first: Tools > Board > Boards Manager, ${get}`);
  const there = join(ide.folder, 'packages', owner, 'hardware', family, from), read = f => readFile(join(there, f), 'utf8');
  const files = { 'boards.txt': boardList(await read('boards.txt'), family), 'platform.txt': platformRules(await read('platform.txt'), { folder: place(family), node: node(), version, from, title }), 'README.txt': about };
  for (const f of programs) files[f] = await readFile(new URL(`../ide/${f}`, import.meta.url), 'utf8');
  return files;
}
/** Writes only what has changed. */
async function write(family) {
  const files = await wanted(family);
  await mkdir(place(family), { recursive: true });
  for (const [f, text] of Object.entries(files)) if (await readFile(join(place(family), f), 'utf8').catch(() => null) !== text) await writeFile(join(place(family), f), text);
}

const open = new Map();   // the open ports of this simulator: number → the note for the Arduino IDE
const isThere = family => existsSync(join(place(family), 'platform.txt')), kindOf = number => list.get(open.get(number)?.board)?.family || 'esp32';
const note = number => { const at = ports(kindOf(number)); try { mkdirSync(at, { recursive: true }); writeFileSync(join(at, `${number}.json`), `${JSON.stringify({ ...open.get(number), process: process.pid })}\n`); } catch { /* the page says it when somebody asks */ } };
const forget = number => { for (const family of Object.keys(families)) try { rmSync(join(ports(family), `${number}.json`), { force: true }); } catch { /* the process number in it says that nobody is there */ } };
/** A port is open: { address, name, board }. The Arduino IDE only hears of it when the folder is there. */
export function tell(number, about) {
  if (open.has(number) && open.get(number).board !== about.board) forget(number);
  open.set(number, about);
  if (!tell.once) { tell.once = true; process.on('exit', () => { for (const n of open.keys()) forget(n); }); }
  if (isThere(kindOf(number))) note(number);
}
export function tellGone(number) { if (open.delete(number)) forget(number); }

/** For the page: is the package for this board there? name: what the Arduino IDE calls it. trouble: why it does not work here. */
export async function state(board = boardOf(), trouble = '') { return { there: isThere(familyOf(board)), name: list.get(portName(board))?.name || '', folder: short(vendor()), trouble }; }
/** The folders for all official packages that the Arduino IDE has, so that it has to start again only once. */
export async function add(board = boardOf()) {
  const mine = familyOf(board); let trouble = '';
  for (const family of Object.keys(families)) try { await write(family); } catch (e) { if (family === mine) trouble = e.code ? `The simulator cannot write into the folder ${short(vendor())}: ${e.code}.` : e.message; }
  for (const n of open.keys()) if (isThere(kindOf(n))) note(n);
  return state(board, trouble);
}
/** Somebody has the folder already, and the simulator or an official package is a new version now. */
export async function refresh() { for (const family of Object.keys(families)) if (isThere(family)) await write(family).catch(() => {}); }
export async function remove(board = boardOf()) {
  try { await rm(vendor(), { recursive: true, force: true, maxRetries: 4 }); await rmdir(dirname(vendor())).catch(() => {}); return state(board); }   // the folder "hardware" stays when other packages are in it
  catch (e) { return state(board, `The simulator cannot delete the folder ${short(vendor())}: ${e.code || e.message}. Close the Arduino IDE, and try it again.`); }
}
