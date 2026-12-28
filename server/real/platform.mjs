// Real hardware mode: the simulated board in the Arduino IDE, in its list of boards and in its list of ports. For that, the Arduino IDE needs a
// small board package, a folder with some text files and with the programs of server/ide. It has no compiler: the official ESP32 package of the
// Arduino IDE builds the sketch, as for a real board. The descriptions of the board and of the build come from that package, too, so they are
// made on this computer, and only after a click in the page. docs/UPLOAD.md explains it for the people who use it.
// How such a folder has to look: https://arduino.github.io/arduino-cli/latest/platform-specification/
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, dirname, join, sep } from 'node:path';
import { boardOf } from '../../parts/boards/index.mjs';
import { schemesOf } from '../../parts/boards/schemes.mjs';
import { arduinoFolder, root } from '../build.mjs';
import { ide } from './install.mjs';

const name = 'Tuts ESP32 Simulator', { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')), programs = ['discovery.mjs', 'monitor.mjs', 'upload.mjs', 'loader.mjs', 'line.mjs'];
/** The boards: our name, and the board in the official package that is the same one. */
const boards = { 'devkit-v1': { official: 'esp32doit-devkit-v1', name: 'ESP32 DevKit V1 (simulated)' } };

/** The folder where the Arduino IDE keeps the sketches. */
export function sketchbook() {
  if (process.env.ARDUINO_DIRECTORIES_USER) return process.env.ARDUINO_DIRECTORIES_USER;
  try { const chosen = arduinoFolder(readFileSync(join(homedir(), '.arduinoIDE', 'arduino-cli.yaml'), 'utf8')); if (chosen) return chosen; } catch { /* no Arduino IDE 2 */ }
  return join(homedir(), ...process.platform === 'linux' ? ['Arduino'] : ['Documents', 'Arduino']);
}
const vendor = () => join(sketchbook(), 'hardware', 'tuts-esp32-simulator'), place = () => join(vendor(), 'esp32'), ports = () => join(place(), 'ports');
/** For the page: nobody has to see the name of the home folder. */
const short = path => path.startsWith(homedir() + sep) ? `~${path.slice(homedir().length)}` : path;

/** The address of Node.js for the Arduino IDE. A package manager puts every version into another folder, and a link to the newest one into the list PATH. */
function node() {
  const real = path => { try { return realpathSync(path); } catch { return ''; } }, exe = process.platform === 'win32' ? 'node.exe' : 'node', mine = real(process.execPath);
  return (process.env.PATH || '').split(delimiter).filter(Boolean).map(p => join(p, exe)).find(p => real(p) === mine) || process.execPath;
}

/** boards.txt: the same settings as the board of the official package. It only has another upload, and the menu of the partition schemes, as in the page. */
export function boardList(official) {
  const all = official.split(/\r?\n/), out = [], menus = new Set(['PartitionScheme']);
  for (const [id, board] of Object.entries(boards)) {
    out.push(`${id}.name=${board.name}`, `${id}.upload_port.board=${id}`, `${id}.upload.tool.default=simulator`, `${id}.upload.tool.simulator=simulator`);
    for (const line of all) {
      if (!line.startsWith(`${board.official}.`)) continue;
      const text = line.slice(board.official.length + 1);
      if (/^(name=|upload\.tool|menu\.(UploadSpeed|EraseFlash|PartitionScheme)\.)/.test(text)) continue;
      const menu = /^menu\.(\w+)\./.exec(text)?.[1];
      if (menu) menus.add(menu);
      out.push(`${id}.${text.replace(/^(build\.(?:core|variant)|bootloader\.tool(?:\.default)?)=(?!.*:)/, '$1=esp32:')}`);   // these three are in the other package
    }
    for (const [label, [table, room]] of Object.entries(schemesOf(boardOf()))) { const m = `${id}.menu.PartitionScheme.${table}`; out.push(`${m}=${label}`, `${m}.build.partitions=${table}`, `${m}.upload.maximum_size=${room}`); }
  }
  return [...all.filter(l => menus.has(/^menu\.(\w+)=/.exec(l)?.[1])), ...out, ''].join('\n');
}
/** platform.txt: how to find the port, how to read it, and how to upload. The rest is in the other package, and some of its lines mean the folder of the package itself. */
export function platformRules(official, { folder, node, version, from }) {
  const program = file => `"${node}" "${join(folder, file)}"`;
  return [`# ${name} made this file from the ESP32 package ${from}. It makes it again when you switch on the port of the board.`, `name=${name}`, `version=${version}`,
    `pluggable_discovery.simulator.pattern=${program('discovery.mjs')}`, `pluggable_monitor.pattern.simulator=${program('monitor.mjs')}`,
    'tools.simulator.upload.protocol=simulator', 'tools.simulator.upload.params.verbose=', 'tools.simulator.upload.params.quiet=', `tools.simulator.upload.pattern=${program('upload.mjs')} "{upload.port.address}" "{build.path}" "{build.project_name}"`,
    ...official.split(/\r?\n/).filter(l => l.includes('{runtime.platform.path}') && !l.startsWith('#')).map(l => l.replaceAll('{runtime.platform.path}', '{build.core.platform.path}')), ''].join('\n');
}
const about = `This folder belongs to ${name}. With it, the Arduino IDE finds the simulated board.\nYou can delete it in the simulator, in the window "Port". You can also delete the folder "tuts-esp32-simulator" by hand.\n`;

/** Everything that belongs into the folder now: name of the file → text. */
async function wanted() {
  const from = await ide.version();
  if (!from) throw new Error('Your Arduino IDE does not have the ESP32 package. Install it there first: Tools > Board > Boards Manager, "esp32" by Espressif Systems, version 3 or newer.');
  const there = join(ide.folder, 'packages', 'esp32', 'hardware', 'esp32', from), read = f => readFile(join(there, f), 'utf8');
  const files = { 'boards.txt': boardList(await read('boards.txt')), 'platform.txt': platformRules(await read('platform.txt'), { folder: place(), node: node(), version, from }), 'README.txt': about };
  for (const f of programs) files[f] = await readFile(new URL(`../ide/${f}`, import.meta.url), 'utf8');
  return files;
}
/** Writes only what has changed. Returns true when there was something. */
async function write() {
  const files = await wanted();
  let news = false;
  await mkdir(place(), { recursive: true });
  for (const [f, text] of Object.entries(files)) if (await readFile(join(place(), f), 'utf8').catch(() => null) !== text) { await writeFile(join(place(), f), text); news = true; }
  return news;
}

const open = new Map();   // the open ports of this simulator: number → the note for the Arduino IDE
const isThere = () => existsSync(join(place(), 'platform.txt'));
const note = number => { try { mkdirSync(ports(), { recursive: true }); writeFileSync(join(ports(), `${number}.json`), `${JSON.stringify({ ...open.get(number), process: process.pid })}\n`); } catch { /* the page says it when somebody asks */ } };
const forget = number => { try { rmSync(join(ports(), `${number}.json`), { force: true }); } catch { /* the process number in it says that nobody is there */ } };
/** A port is open: { address, name, board }. The Arduino IDE only hears of it when the folder is there. */
export function tell(number, about) {
  open.set(number, about);
  if (!tell.once) { tell.once = true; process.on('exit', () => { for (const n of open.keys()) forget(n); }); }
  if (isThere()) note(number);
}
export function tellGone(number) { if (open.delete(number)) forget(number); }

/** For the page. trouble: why it does not work here. */
export async function state(trouble = '') { return { there: isThere(), folder: short(vendor()), trouble }; }
export async function add() {
  try { await write(); for (const n of open.keys()) note(n); return state(); } catch (e) { return state(e.code ? `The simulator cannot write into the folder ${short(vendor())}: ${e.code}.` : e.message); }
}
/** Somebody has the folder already, and the simulator or the ESP32 package is a new version now. */
export async function refresh() { if (isThere()) await write().catch(() => {}); }
export async function remove() {
  try { await rm(vendor(), { recursive: true, force: true, maxRetries: 4 }); await rmdir(dirname(vendor())).catch(() => {}); return state(); }   // the folder "hardware" stays when other packages are in it
  catch (e) { return state(`The simulator cannot delete the folder ${short(vendor())}: ${e.code || e.message}. Close the Arduino IDE, and try it again.`); }
}
