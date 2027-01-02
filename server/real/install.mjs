// What real hardware mode needs, where it is, and how to get it. Nothing is downloaded by itself: only with a click on the page, or with
// "node simulator.mjs --install real". Every file comes from the place of its makers and is compared with its checksum, see downloads.json.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { createReadStream, existsSync, readFileSync } from 'node:fs';
import { chmod, lstat, mkdir, open, readdir, readFile, rename, rm, stat, statfs, symlink, unlink, utimes, writeFile } from 'node:fs/promises';
import { homedir, hostname } from 'node:os';
import { basename, delimiter, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { chips } from '../../parts/boards/chips.mjs';
import { boardOf, boards, notReal } from '../../parts/boards/index.mjs';
import { cache, home } from '../build.mjs';
import { readZip, writeZip } from '../zip.mjs';

const list = JSON.parse(readFileSync(new URL('./downloads.json', import.meta.url))), windows = process.platform === 'win32', exe = windows ? '.exe' : '', emulator = list['chip-4'];   // chip-1 cannot wait for an upload, see port.mjs. chip-3 was compared with a real board, see test/board. chip-4 is the same, and names all pins of an SPI bus
export const engine = process.env.SIMULATOR_ENGINE || join(home, 'engine');   // the downloads. The folder can be moved to a newer copy of the simulator
/** The usual place of this system for files that a program can make again. */
const caches = join({ darwin: join(homedir(), 'Library', 'Caches'), win32: process.env.LOCALAPPDATA }[process.platform] || join(homedir(), '.cache'), 'tuts-esp32-simulator');
/** Windows allows 259 characters for a path, and the compiler opens files that are 168 characters below its Arduino folder. */
export const roomy = (folder, platform = process.platform) => platform !== 'win32' || folder.length <= 90;
/** A small Arduino folder of its own, so that nothing changes in the one of the Arduino IDE. */
const own = roomy(join(engine, 'arduino')) ? join(engine, 'arduino') : join(caches, 'engine'), ownCli = join(engine, `arduino-cli${exe}`);
/** The Arduino folder of a package. apart: it has one of its own, because its owner has another package here too, and a new package replaces everything of its owner. */
const ownOf = pack => own + (pack.apart || '');
const packageOf = (data, pack) => join(data, 'packages', pack.owner);
/** Where arduino-cli builds. The ESP32 package hands this path to bash without quotes, so brackets or "&" in it would stop every build.
 *  And below it are long names. Then it is the usual place for such files. */
export const built = join(/^[\w .:/\\~-]+$/.test(cache) && roomy(cache) ? cache : caches, 'arduino');
// The name of this computer in our list, and in the lists of Arduino.
const system = { 'win32-arm64': 'win32-x64' }[`${process.platform}-${process.arch}`] || `${process.platform}-${process.arch}`;
const host = { 'darwin-arm64': 'arm64-apple-darwin', 'darwin-x64': 'x86_64-apple-darwin', 'linux-arm64': 'aarch64-linux-gnu', 'linux-x64': 'x86_64-pc-linux-gnu', 'win32-x64': 'x86_64-mingw32' }[system];
const file = piece => piece.files[system] || piece.files.all;

// ---------- the packages ----------
/** The packages of the Arduino IDE. owner and arch: their names there. apart: see ownOf(). right: the versions that the simulator can use. builtIn: the emulated chip is a part of the simulator, with this text for the page. */
const packs = {
  esp32: { ...list.package, title: 'ESP32 package', owner: 'esp32', arch: 'esp32', right: /^3\.\d+\.\d+$/, from: 'github.com/espressif, with two small tools from github.com/earlephilhower and github.com/igrr', license: 'LGPL-2.1, tools GPL', maintainer: 'Espressif Systems', site: 'https://github.com/espressif/arduino-esp32' },   // version 2 has other functions inside, so only 3 counts
  avr: { ...list.avr, title: 'Arduino AVR package', owner: 'arduino', arch: 'avr', right: /^1\.8\.\d+$/, from: 'downloads.arduino.cc', license: 'LGPL-2.1, compiler GPL-3.0', maintainer: 'Arduino', site: 'https://www.arduino.cc/', builtIn: { what: 'avr8js by Uri Shaked, a part of this simulator.', from: 'github.com/wokwi/avr8js', license: 'MIT' } },
  rp2040: { ...list.rp2040, title: 'Raspberry Pi Pico package', owner: 'rp2040', arch: 'rp2040', right: /^6\.\d+\.\d+$/, from: 'github.com/earlephilhower', license: 'LGPL-2.1, compiler GPL-3.0, Python PSF-2.0', what: 'The package arduino-pico by Earle F. Philhower for the Arduino IDE, with the compiler.', maintainer: 'Earle F. Philhower, III', site: 'https://github.com/earlephilhower/arduino-pico', builtIn: { what: 'rp2350js by Uri Shaked and c1570, a part of this simulator.', from: 'github.com/c1570/rp2350js', license: 'MIT' } },
  renesas_uno: { ...list.renesas_uno, title: 'Arduino UNO R4 package', owner: 'arduino', arch: 'renesas_uno', apart: '-r4', right: /^1\.(?:[6-9]|\d\d)\.\d+$/, from: 'downloads.arduino.cc', license: 'LGPL-2.1 and MIT, compiler GPL-3.0', maintainer: 'Arduino', site: 'https://www.arduino.cc/', builtIn: { what: 'A program that works like the chip, a part of this simulator.', from: 'github.com/afzalbuilds', license: 'MIT' } }
};
const packOf = id => packs[chips[id].core?.split(':')[1]] || packs.esp32;

// ---------- the chips ----------
/** What belongs to a chip: the emulated one and its ROM. The first one is older than the others, so its files have shorter names. */
const first = 'esp32', ofChip = id => id === first ? { ...emulator, rom: list.rom.inside } : list.chips[id];
const inside = { rp2040: ['pico/chip-pico.wasm', ''], rp2350: ['pico/chip-pico.wasm', 'pico/rom-rp2350.bin'], ra4m1: ['ra4m1/chip-ra4m1.wasm', ''] }, there = (id, n) => inside[id]?.[n] ? fileURLToPath(new URL(`./${inside[id][n]}`, import.meta.url)) : '';   // these chips are files in this repository. The one of the Uno R3 is a part of our code
const program = id => packOf(id).builtIn ? there(id, 0) : join(engine, `chip-${ofChip(id).version}${id === first ? '' : `-${id}`}.wasm`), rom = id => packOf(id).builtIn ? there(id, 1) : join(engine, ofChip(id).rom);
export const known = [first, ...Object.keys(list.chips), ...Object.keys(chips).filter(id => packOf(id).builtIn)];
/** The tools in the package that this chip needs. The ESP32 package has two compilers, and libraries for every chip. */
const toolsOf = id => packOf(id).tools.filter(t => !t.chips || t.chips.includes(id));

// ---------- what is there ----------
const ideFolder = process.env.ARDUINO_DIRECTORIES_DATA || { darwin: join(homedir(), 'Library', 'Arduino15'), win32: join(process.env.LOCALAPPDATA || homedir(), 'Arduino15') }[process.platform] || join(homedir(), '.arduino15');
const inIde = 'resources/app/lib/backend/resources/arduino-cli', places = () => process.env.ARDUINO_CLI ? [process.env.ARDUINO_CLI] : [...{
  darwin: ['/Applications', join(homedir(), 'Applications')].map(a => join(a, 'Arduino IDE.app/Contents/Resources', inIde.slice(10))),
  win32: [process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Programs'), process.env.ProgramFiles].filter(Boolean).map(a => join(a, 'Arduino IDE', `${inIde}.exe`))
}[process.platform] || [], ...(process.env.PATH || '').split(delimiter).filter(Boolean).map(p => join(p, `arduino-cli${exe}`)), '/opt/homebrew/bin/arduino-cli', '/usr/local/bin/arduino-cli'];
const run = (program, args, options) => new Promise(done => execFile(program, args, { maxBuffer: 32 << 20, windowsHide: true, ...options }, (error, stdout, stderr) => done({ ok: !error, stdout, text: stderr || error?.message || '' })));

const asked = new Map();
/** The version of an arduino-cli. Those before 1.0 answer in another way, so they do not count. */
const versionOf = cli => { if (!asked.has(cli)) asked.set(cli, run(cli, ['version', '--json'], { timeout: 20000, env: { ...process.env, ARDUINO_DIRECTORIES_DATA: built } }).then(r => { try { return /^[1-9]\d*\.\d+\.\d+/.exec(JSON.parse(r.stdout).VersionString)?.[0] || ''; } catch { return ''; } })); return asked.get(cli); };
async function cliOfIde() { for (const path of new Set(places())) if (existsSync(path) && await versionOf(path)) return path; return ''; }
const numbers = v => v.split('.').map(Number), older = (a, b) => { const x = numbers(a), y = numbers(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
/** The version of a package in an Arduino folder. */
async function packageIn(data, pack = packs.esp32) {
  const place = join(packageOf(data, pack), 'hardware', pack.arch), all = await readdir(place).catch(() => []);
  return all.filter(v => pack.right.test(v) && existsSync(join(place, v, 'platform.txt'))).sort(older).pop() || '';
}
/** The Arduino folder of the Arduino IDE, and the version of the package for a chip in it, or ''. */
export const ide = { folder: ideFolder, version: id => packageIn(ideFolder, packOf(id || first)) };

/** The parts of the package that an own Arduino folder does not have yet, for this chip. The Arduino IDE always loads the parts for all chips. */
async function missing(id) {
  const pack = packOf(id);
  const data = ownOf(pack);
  if (await packageIn(data, pack) !== pack.version) return [pack, ...toolsOf(id)];
  if ((await lstat(packageOf(data, pack)).catch(() => null))?.isSymbolicLink()) return [];
  return toolsOf(id).filter(t => !existsSync(join(packageOf(data, pack), 'tools', t.name, t.version)));
}

let noLink = false;   // this computer does not allow a link between folders
/** For a chip: { cli, data, version, platform, chip, rom, need }. data: the Arduino folder, '' means the one of the Arduino IDE. platform: the folder of the package. need: what is missing, as names of steps.
 *  The step "link" loads nothing: the own folder gets a link to the package of the Arduino IDE. */
export async function find(id = first) {
  const pack = packOf(id), [mine, ide, theirs] = await Promise.all([packageIn(ownOf(pack), pack), packageIn(ideFolder, pack), cliOfIde()]), cli = existsSync(ownCli) && ownCli, need = [];
  if (!pack.builtIn && !existsSync(program(id))) need.push('chip');
  if (!pack.builtIn && !existsSync(rom(id))) need.push('rom');
  if (!cli && !theirs) need.push('cli');
  const direct = !mine && ide && theirs;   // the usual case: everything of the Arduino IDE is there
  if (!direct && !mine) need.push(ide && !noLink ? 'link' : 'package');
  else if (!direct && (await missing(id)).length) need.push('package');   // it was loaded for another chip
  return { cli: direct ? theirs : cli || theirs, data: direct ? '' : ownOf(pack), version: mine || ide, platform: join(packageOf(direct ? ideFolder : ownOf(pack), pack), 'hardware', pack.arch, mine || ide), chip: program(id), rom: rom(id), need };
}
/** The settings of arduino-cli. With an own folder it uses only that one. It asks nothing from the internet, also not for updates. */
export const settings = data => ({ ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false', ARDUINO_BUILD_CACHE_PATH: built,
  ...(data ? { ARDUINO_DIRECTORIES_DATA: data, ARDUINO_DIRECTORIES_DOWNLOADS: join(data, 'staging'), ARDUINO_DIRECTORIES_USER: join(data, 'user') } : {}) });

// ---------- the list for the page ----------
const about = {
  chip: { name: id => `Emulated ${chips[id].name}`, what: 'A program that works like the chip.', from: 'github.com/afzalbuilds', license: 'MIT', files: id => [ofChip(id)] },
  rom: { name: id => `ROM of the ${chips[id].name}`, what: 'The program that is built into every chip.', from: 'github.com/espressif', license: 'Apache-2.0', files: () => [list.rom] },
  cli: { name: () => `arduino-cli ${list.cli.version}`, what: 'It makes the firmware. The Arduino IDE has it inside.', from: 'github.com/arduino', license: 'GPL-3.0', files: () => [list.cli] },
  package: { name: id => `${packOf(id).title} ${packOf(id).version}`, what: 'The official package for the Arduino IDE, with the compiler.', files: missing }
};
const bytes = async (step, id) => (await about[step]?.files(id) || []).reduce((sum, p) => sum + file(p).size, 0), sum = numbers => numbers.reduce((a, b) => a + b, 0);
/** What the package needs on the disk, next to the downloaded files. */
const unpacked = async (need, id) => need.includes('package') ? sum((await missing(id)).map(p => file(p).unpacked ?? p.unpacked)) : 0;
let running = null, trouble = '', failed = first;   // failed: for which chip it was. A trouble with the ESP32 package says nothing about the one for AVR chips
const troubleOf = chip => packOf(failed) === packOf(chip) ? trouble : '';
/** Says "news" when something changed, for all open windows. */
export const installer = new EventEmitter().setMaxListeners(0);
/** What the page shows for a board with this chip. */
export async function state(chip = first) {
  let have = await find(chip);
  if (have.need.join() === 'link' && !running && !troubleOf(chip)) { await install(chip).catch(() => {}); have = await find(chip); }
  const pack = packOf(chip), need = have.need, sizes = Object.fromEntries(await Promise.all(['package', 'cli', 'rom', 'chip'].map(async s => [s, need.includes(s) ? await bytes(s, chip) : 0]))), size = sum(Object.values(sizes)), more = need.includes('package') && have.version, kept = { cli: have.cli && have.cli !== ownCli, package: have.version && !have.data };
  const names = { ...(have.cli ? { cli: `arduino-cli ${await versionOf(have.cli)}` } : {}), ...(have.version ? { package: `${pack.title} ${have.version}${more ? `, parts for the ${chips[chip].name}` : ''}` } : {}) };
  return { chip, ready: !need.length, system: !!host, version: have.version, tested: pack.version, size, disk: size + await unpacked(need, chip), short: own.startsWith(engine) ? '' : own, work: running && { text: running.text, share: running.share }, trouble: troubleOf(chip),
    pieces: (pack.builtIn ? ['package', 'cli', 'chip'] : ['package', 'cli', 'rom', 'chip']).map(id => ({ id, name: names[id] || about[id].name(chip), what: id === 'package' && pack.what || about[id].what, from: about[id].from || pack.from, license: about[id].license || pack.license, ...(id === 'chip' ? pack.builtIn : {}), size: sizes[id], have: need.includes(id) || (id === 'package' && need.includes('link') && !have.version) ? '' : kept[id] ? 'ide' : 'here' })) };
}

// ---------- downloads ----------
const size = n => n < 1e8 ? `${(n / 1e6).toFixed(1)} MB` : n < 1e9 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e9).toFixed(1)} GB`, final = text => Object.assign(new Error(text), { final: true });
/** For tests, and for a school that has the files on a server of its own: SIMULATOR_DOWNLOADS=http://address/folder/ */
const address = f => process.env.SIMULATOR_DOWNLOADS ? new URL(encodeURIComponent(f.name), process.env.SIMULATOR_DOWNLOADS).href : f.url;
const length = path => stat(path).then(s => s.size, () => 0);
export async function checksum(path) { const sum = createHash('sha256'); try { for await (const d of createReadStream(path)) sum.update(d); } catch { return ''; } return sum.digest('hex'); }

/** Loads the rest of a file, from the byte "from" on. */
async function more(f, part, from, { signal, got }) {
  const silence = new AbortController(), timer = setTimeout(() => silence.abort(), 60000), where = new URL(address(f)).host;
  try {
    const answer = await fetch(address(f), { headers: from ? { range: `bytes=${from}-` } : {}, signal: AbortSignal.any([signal, silence.signal]) });
    if (answer.status === 416) return rm(part, { force: true });
    if (answer.status >= 400 && answer.status < 500 && answer.status !== 429 && answer.status !== 408) throw final(`${where} does not have the file ${f.name} (answer ${answer.status}). Is there a newer version of this simulator?`);
    if (!answer.ok) return;
    let at = answer.status === 206 ? from : 0;
    const out = await open(part, at ? 'a' : 'w');
    try {
      for await (const piece of answer.body) {
        timer.refresh();
        if ((at += piece.length) > f.size) break;
        await out.write(piece); got(at);
      }
    } finally { await out.close(); }
    if (at > f.size) { await rm(part, { force: true }); throw final(`The file ${f.name} is bigger than it should be. It was deleted.`); }
  } finally { clearTimeout(timer); }
}
/** Loads one file into a folder. After a break it goes on where it stopped, also when that was yesterday. */
export async function load(f, folder, { signal, got = () => {} }) {
  const target = join(folder, f.name), part = `${target}.part`;
  await mkdir(folder, { recursive: true });
  if (await checksum(target) === f.sha256) { got(f.size); return target; }
  for (let silent = 0; ;) {
    const before = await length(part);
    if (before < f.size) try { await more(f, part, before, { signal, got }); } catch (e) { signal.throwIfAborted(); if (e.final || e.code === 'ENOSPC') throw e; }
    const now = await length(part);
    if (now >= f.size) {
      if (await checksum(part) !== f.sha256) { await rm(part, { force: true }); throw final(`The file ${f.name} is not the one that its makers published. It was deleted.`); }
      await rename(part, target); got(f.size);
      return target;
    }
    silent = now > before ? 0 : silent + 1;
    if (silent > 3) throw final(`${new URL(address(f)).host} does not answer. Is this computer online? The part that is loaded already stays, so the next try goes on from there.`);
    await sleep(500 * 2 ** silent, null, { signal });
  }
}
/** One file out of a .tar.gz or a .zip file. */
export function pick(archive, name, packed) {
  if (name.endsWith('.zip')) return readZip(packed).find(f => basename(f.name) === archive)?.data();
  const tar = gunzipSync(packed, { maxOutputLength: 1 << 30 }), text = (at, n) => tar.toString('latin1', at, at + n).split('\0')[0];
  for (let at = 0; at + 512 <= tar.length;) {
    const long = parseInt(text(at + 124, 12), 8) || 0;
    if ('0' === (text(at + 156, 1) || '0') && basename(text(at, 100)) === archive) return tar.subarray(at + 512, at + 512 + long);
    at += 512 + Math.ceil(long / 512) * 512;
  }
}
/** First under another name. So nobody finds half of a file. */
async function put(path, data, program) { if (!data) throw final(`${basename(path)} is not in the download.`); await mkdir(dirname(path), { recursive: true }); await writeFile(`${path}.new`, data); if (program) await chmod(`${path}.new`, 0o755); await rename(`${path}.new`, path); }

// ---------- a package for the Arduino IDE ----------
/** arduino-cli installs a tool only together with a platform that is not there yet. When a chip comes later, this is an empty one with the name "parts".
 *  It is written here, not downloaded, and deleted again after the installation. */
const parts = { name: 'parts.zip', data: writeZip({ 'parts/platform.txt': `name=Parts for more chips\nversion=${list.package.version}\n`, 'parts/boards.txt': '# This platform has no boards.\n' }) }, partsAt = () => join(packageOf(own, packs.esp32), 'hardware', 'parts');
/** The lists of an Arduino folder, with only the parts for this computer, for this chip and for those that are there already. The complete package has all chips, and is much bigger. */
async function lists(id) {
  const pack = packOf(id), data = ownOf(pack), tools = pack.tools.filter(t => toolsOf(id).includes(t) || existsSync(join(packageOf(data, pack), 'tools', t.name, t.version))), toolsDependencies = tools.map(t => ({ packager: pack.owner, name: t.name, version: t.version }));
  const platform = (architecture, f) => ({ name: architecture, architecture, version: pack.version, category: pack.owner, ...entry(f), boards: [{ name: 'All boards' }], toolsDependencies });
  const entry = f => ({ url: f.url, archiveFileName: f.name, checksum: `SHA-256:${f.sha256}`, size: String(f.size) }), tool = t => ({ name: t.name, version: t.version, systems: [{ host, ...entry(file(t)) }] });
  const write = (name, list) => put(join(data, name), JSON.stringify(list, null, 1));
  await write('library_index.json', { libraries: [] });
  await write('package_index.json', { packages: [{ name: 'builtin', maintainer: 'Arduino', websiteURL: 'https://www.arduino.cc/', email: '', platforms: [], tools: [] }] });   // the helpers of arduino-cli: we use none, see functions.mjs
  await write(`package_${pack.arch}_index.json`, { packages: [{ name: pack.owner, maintainer: pack.maintainer, websiteURL: pack.site, email: '',
    platforms: [platform(pack.arch, file(pack)), ...(pack.builtIn ? [] : [platform('parts', { url: 'http://localhost/parts.zip', name: parts.name, size: parts.data.length, sha256: createHash('sha256').update(parts.data).digest('hex') })])],
    tools: tools.map(tool) }] });
  await mkdir(join(data, 'user'), { recursive: true });
}
/** Deletes a package of our own. A link to the folder of the Arduino IDE is only a link: what is behind it stays. */
async function remove(path) { const there = await lstat(path).catch(() => null); if (there?.isSymbolicLink()) await unlink(path); else await rm(path, { recursive: true, force: true }); }
/** Lets the own folder use the package of the Arduino IDE, for a computer where only its arduino-cli cannot be reached, like the AppImage for Linux. */
async function link(pack) { const to = packageOf(ownOf(pack), pack); await mkdir(dirname(to), { recursive: true }); await remove(to); await symlink(packageOf(ideFolder, pack), to, 'junction'); }
async function arduino(data, cli, args, signal) {
  const r = await run(cli, [...args, '--no-color'], { env: { ...process.env, ...settings(data) }, timeout: 1800000, signal });
  signal.throwIfAborted();
  if (!r.ok) throw final(`arduino-cli could not install the package: ${r.text.trim().split('\n').slice(-2).join(' ').slice(0, 400)}`);
}

// ---------- one at a time ----------
const lock = join(engine, 'installing.lock'), lives = id => { try { process.kill(id, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** Two simulators on one computer can have the same folder for the downloads, and would destroy the files of each other. Returns a function that lets the next one in. */
export async function alone(path = lock) {
  const mine = `${hostname()} ${process.pid} ${Date.now()}`, told = () => readFile(path, 'utf8').catch(() => '');
  for (let turn = 0; await told() !== mine; turn++) {
    const [where, id] = (await told()).split(' '), about = await stat(path).catch(() => null);
    // The other one says every 20 seconds that it is still there. A container cannot look into another one, so there only the time counts.
    const over = !about || Date.now() - about.mtimeMs > 90000 || (where === hostname() && (+id === process.pid || !lives(+id)));
    if (!over || turn > 5) throw final('Another simulator on this computer is loading these files already. Wait until it is ready, or stop it there.');
    if (about) await rm(path, { force: true });
    await writeFile(path, mine, { flag: 'wx' }).catch(e => { if (e.code !== 'EEXIST') throw e; });
    await sleep(100);   // when two came at the same time, only the last one stays in the file
  }
  const timer = setInterval(() => utimes(path, new Date(), new Date()).catch(() => {}), 20000);
  return () => { clearInterval(timer); return rm(path, { force: true }).catch(() => {}); };
}

// ---------- everything together ----------
async function work(job) {
  await mkdir(engine, { recursive: true });
  const free = await alone();
  try { await complete(job); } finally { await rm(join(ownOf(packOf(job.id)), 'tmp'), { recursive: true, force: true }).catch(() => {}); await free(); }   // "tmp": what arduino-cli unpacked before somebody stopped it
}
async function complete(job) {
  const { signal } = job.stop, { id } = job, pack = packOf(id), data = ownOf(pack), { need } = await find(id), steps = need.filter(s => s !== 'link'), all = sum(await Promise.all(need.map(s => bytes(s, id)))), down = join(engine, 'downloads');
  if (!host) throw final('There are no ready programs for this kind of computer. Real hardware mode works on Windows, Linux and macOS, with an Intel, AMD or ARM64 processor.');
  const room = all * 1.05 + await unpacked(need, id), disk = await statfs(engine).catch(() => null), free = disk ? disk.bavail * disk.bsize : Infinity;
  if (free < room) throw final(`This needs ${size(room)} on the disk, and only ${size(free)} are free.`);
  let before = 0;
  const get = async (piece, name, folder = down) => {
    const f = file(piece), path = await load(f, folder, { signal, got: n => say(job, `${name}: ${size(n)} of ${size(f.size)}`, (before + n) / all) });
    before += f.size;
    return path;
  };
  for (const step of steps) {
    const name = about[step].name(id);
    if (step === 'chip') { await put(program(id), gunzipSync(await readFile(await get(ofChip(id), name)))); const kind = f => f.replace(/\d+/, ''); for (const old of await readdir(engine)) if (/^chip-\d+(-\w+)?\.wasm$/.test(old) && kind(old) === kind(basename(program(id))) && old !== basename(program(id))) await rm(join(engine, old)); }
    if (step === 'rom') { const f = await get(list.rom, name), packed = await readFile(f); for (const chip of known) if (!packOf(chip).builtIn) await put(rom(chip), pick(basename(rom(chip)), f, packed)); }   // the file has the ROM of every ESP32. The simulator has those of the other chips itself
    if (step === 'cli') { const f = await get(list.cli, name); await put(ownCli, pick(`arduino-cli${exe}`, f, await readFile(f)), true); asked.delete(ownCli); }
    if (step === 'package') {
      const staging = join(data, 'staging', 'packages'), pieces = await missing(id), new_ = pack.builtIn || pieces.includes(pack);   // these packages have all of their tools for every board, so they always come as a whole
      for (const p of pieces) await get(p, name, staging);
      say(job, `${name}: unpacking. This needs one or two minutes.`, 1);
      if (new_) await remove(packageOf(data, pack));   // half of a package, or a link to the one of the Arduino IDE
      else { await rm(partsAt(), { recursive: true, force: true }); await put(join(staging, parts.name), parts.data); }
      await lists(id);
      await arduino(data, (await find(id)).cli, ['core', 'install', `${pack.owner}:${new_ ? pack.arch : 'parts'}@${pack.version}`, '--additional-urls', pathToFileURL(join(data, `package_${pack.arch}_index.json`)).href.replaceAll(',', '%2C')], signal);   // arduino-cli cuts this list at the commas
      await rm(partsAt(), { recursive: true, force: true });
      if ((await missing(id)).length) throw final(`The ${pack.title} is not complete after the installation.`);
    }
  }
  if ((await find(id)).need.includes('link')) try { await lists(id); await link(pack); } catch {
    noLink = true;
    throw final(`This computer does not allow a link to the ${pack.title} of the Arduino IDE. So the simulator needs a copy of its own.`);
  }
  await rm(down, { recursive: true, force: true }); await rm(join(data, 'staging'), { recursive: true, force: true });
  const left = (await find(id)).need;
  if (left.length) throw final(`Something is still missing: ${left.map(s => about[s]?.name(id) || 'the link to the Arduino IDE').join(', ')}.`);
}
function say(job, text, share) { job.text = text; job.share = Math.min(1, share); if (Date.now() - (job.told || 0) > 200 || share >= 1) { job.told = Date.now(); installer.emit('news', job.id); } }
/** Gets everything that is missing for a chip. When it runs already, a second call only waits for the same end. */
export function install(id = first) {
  if (running) return running.done;
  const job = running = { id, text: 'Starting', share: 0, stop: new AbortController() };
  trouble = ''; failed = id;
  job.done = work(job).catch(e => { if (!job.stop.signal.aborted) throw Error(trouble = e.final ? e.message : e.code === 'ENOSPC' ? 'The disk is full.' : `The installation stopped: ${e.message}`); }).finally(() => { running = null; installer.emit('news', id); });
  installer.emit('news', id);
  return job.done;
}
export function stop() { running?.stop.abort(); }
/** The command that gets everything for these boards. */
export const installReal = (...list) => `node simulator.mjs --install real${list.every(b => b === boardOf()) ? '' : list.map(b => ` "${b.name}"`).join('')}`;
/** The same with text in a terminal, for "node simulator.mjs --install real". names: other boards than the usual one. */
export async function inTerminal(names = []) {
  const wrong = names.find(n => !boards.has(n)), all = names.length ? names.map(n => boards.get(n)) : [boardOf()];
  if (wrong) { console.error(`There is no board "${wrong}". The boards are: ${[...boards.keys()].join(', ')}.`); return false; }
  for (const b of all) if (notReal(b)) { console.error(notReal(b)); return false; }
  for (const id of new Set(all.map(b => b.chipId))) if (!await one(id)) return false;
  return true;
}
async function one(id) {
  const now = await state(id), line = p => `  ${(p.have ? p.have === 'ide' ? 'in the IDE' : 'is there' : size(p.size)).padEnd(11)} ${p.name.padEnd(22)} ${p.have ? '' : `${p.from}, ${p.license}`}`.trimEnd();
  console.log(`${packOf(id).builtIn ? 'A board with' : 'Real hardware mode for'} the ${chips[id].name} needs:\n${now.pieces.map(line).join('\n')}`);
  if (now.ready) { console.log('Everything is there.'); return true; }
  console.log(`\nThe download has ${size(now.size)} and needs ${size(now.disk)} on the disk. Ctrl+C stops it. The next try goes on from there.`);
  const nice = process.stdout.isTTY;
  let last = '';
  installer.on('news', () => {
    if (!running) return;
    const text = `${String(Math.round(running.share * 100)).padStart(3)} %  ${running.text}`, step = nice ? text : text.replace(/[\d.]+ [KMG]B of .*/, '').replace(/^( *\d*)\d %/, '$10 %');   // in a file only every tenth line
    if (step !== last) { last = step; process.stdout.write(nice ? `\r${text.padEnd(70)}` : `${text}\n`); }
  });
  try { await install(id); console.log(`${nice ? '\n' : ''}Ready. Start the simulator${packOf(id).builtIn ? '.' : ' and switch "Real hardware" on.'}`); return true; } catch (e) { console.error(`${nice ? '\n' : ''}${e.message}`); return false; }
}
