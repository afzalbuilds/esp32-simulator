// Compiles a sketch for this computer. Object files are kept in .cache, so only the first build is slow.
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { availableParallelism, homedir } from 'node:os';
import { basename, delimiter, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toCpp } from './sketch.mjs';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cache = join(root, '.cache'), runtime = join(root, 'runtime');
const windows = process.platform === 'win32';
/** The compiler gets all its paths with "/". Windows accepts that, and "\\" has a second meaning in the answers. */
const slash = path => windows ? path.replaceAll('\\', '/') : path;

/** Finds the C++ compiler. On Windows also right after the installation, when an open terminal does not know it yet. */
export const compiler = (() => {
  const folders = [''];
  if (windows) for (const base of [process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Microsoft/WinGet/Packages'), process.env.ProgramFiles && join(process.env.ProgramFiles, 'WinGet/Packages')])
    if (base && existsSync(base)) for (const p of readdirSync(base).filter(n => /LLVM-MinGW|WinLibs/i.test(n))) for (const d of readdirSync(join(base, p))) folders.push(join(base, p, d, 'bin'));
  for (const folder of folders) {
    const cxx = process.env.CXX || join(folder, 'c++');
    try {
      const version = String(execFileSync(cxx, ['--version'], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }));
      return { cxx, cc: process.env.CC || join(folder, windows ? 'gcc' : 'cc'), version, clang: /clang/i.test(version) };
    } catch { /* not here */ }
  }
  return null;
})();
const defines = ['-DARDUINO=10819', '-DESP32', '-DARDUINO_ARCH_ESP32', '-DARDUINO_ESP32_DEV', '-DARDUINO_BOARD="ESP32_DEV"', '-DESP_ARDUINO_VERSION_MAJOR=3', '-DESP32_SIMULATOR',
  ...(windows ? ['-D_POSIX_THREAD_SAFE_FUNCTIONS=200112L', '-D_USE_MATH_DEFINES'] : [])];   // localtime_r() and M_PI
// Which library has which header, for a helpful message when it is missing.
const knownHeaders = { 'DHT.h': 'DHT sensor library', 'Adafruit_Sensor.h': 'Adafruit Unified Sensor', 'ArduinoIoTCloud.h': 'ArduinoIoTCloud', 'Arduino_ConnectionHandler.h': 'Arduino_ConnectionHandler',
  'ArduinoMqttClient.h': 'ArduinoMqttClient', 'PubSubClient.h': 'PubSubClient', 'Arduino_DebugUtils.h': 'Arduino_DebugUtils', 'ArduinoHttpClient.h': 'ArduinoHttpClient', 'URLParser.h': 'ArduinoHttpClient',
  ...Object.fromEntries(['Arduino_TinyCBOR.h', 'Arduino_CBOR.h', 'Arduino_SHA256.h', 'Arduino_TimedAttempt.h', 'Arduino_Lzss.h', 'Arduino_CRC32.h'].map(h => [h, 'Arduino_CloudUtils'])) };
const isSource = f => /\.(cpp|cc|cxx|c)$/.test(f);
const hash = (...parts) => createHash('sha1').update(parts.join('\0')).digest('hex').slice(0, 20);

const run = (file, args, options = {}) => new Promise(done => execFile(file, args, { maxBuffer: 32 << 20, timeout: 300000, windowsHide: true, env: { ...process.env, LC_ALL: 'C' }, ...options },
  (error, stdout, stderr) => done({ ok: !error, code: error?.code, stdout: stdout.replaceAll('\r', ''), stderr: String(stderr || error?.message || '').replaceAll('\r', '') })));
let free = Math.max(1, availableParallelism() - 1);
const queue = [];
async function limited(job) {
  if (free <= 0) await new Promise(r => queue.push(r)); else free--;
  try { return await job(); } finally { const next = queue.shift(); if (next) next(); else free++; }
}

// Two sketches can need the same file of a library at the same time. Then it is compiled once, and the other one waits for it.
const compiling = new Map();
async function compile(object, tool, args) {
  const file = compiler.clang ? object : `${object}.${process.pid}`;   // GCC writes into the file itself, and another program could read it too early
  const r = await run(tool, [...args, '-o', slash(file)]);
  // The warnings are kept too, so that a second start of the same sketch shows them again.
  if (r.ok && r.stderr.trim()) await writeFile(`${object}.txt`, r.stderr);
  if (r.ok && file !== object) await rename(file, object);
  return r;
}

async function walk(dir, deep = true) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (e.name.startsWith('.')) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (deep) out.push(...await walk(p)); } else out.push(p);
  }
  return out;
}

/** The Arduino IDE writes down where its folder is. On Windows it is often inside of OneDrive, or has a translated name. */
export function arduinoFolder(settings) { return /^directories:[^\S\n]*\n(?:[ \t]+.*\n)*?[ \t]+user:[ \t]*(.+)$/m.exec(settings.replaceAll('\r', ''))?.[1].trim().replace(/^(["'])(.*)\1$/, '$2') || ''; }
/** Folders that hold Arduino libraries. The first match wins. */
export function libraryFolders() {
  let ide = '';
  try { ide = arduinoFolder(readFileSync(join(homedir(), '.arduinoIDE', 'arduino-cli.yaml'), 'utf8')); } catch { /* no Arduino IDE 2 */ }
  return [...new Set([join(root, 'libraries'), ...(process.env.ARDUINO_LIBRARIES || '').split(delimiter), ide && join(ide, 'libraries'), join(homedir(), 'Documents/Arduino/libraries'),
    process.env.OneDrive && join(process.env.OneDrive, 'Documents/Arduino/libraries'), join(homedir(), 'Arduino/libraries')])].filter(f => f && existsSync(f));
}
async function libraries() {
  const list = [], names = new Set();
  for (const folder of libraryFolders()) for (const e of await readdir(folder, { withFileTypes: true })) {
    if (e.name.startsWith('.') || !(e.isDirectory() || e.isSymbolicLink())) continue;
    const dir = join(folder, e.name), info = await readFile(join(dir, 'library.properties'), 'utf8').catch(() => '');
    const name = /^name=(.*)$/m.exec(info)?.[1].trim() || e.name;
    if (names.has(name)) continue;
    names.add(name);
    const src = existsSync(join(dir, 'src')) ? join(dir, 'src') : dir, flat = src === dir;
    const headers = (await readdir(src).catch(() => [])).filter(f => /\.(h|hpp)$/.test(f));
    list.push({ name, dir, src, flat, headers, version: /^version=(.*)$/m.exec(info)?.[1].trim() || '' });
  }
  return list;
}
const sources = async lib => lib.flat ? [...(await walk(lib.src, false)), ...(await walk(join(lib.src, 'utility')))].filter(isSource) : (await walk(lib.src)).filter(isSource);
function findLibrary(all, header) {
  const plain = s => s.toLowerCase().replace(/[^a-z0-9]/g, ''), want = plain(basename(header, extname(header)));
  const hits = all.filter(l => l.headers.includes(header));
  return hits.find(l => plain(l.name) === want) || hits.sort((a, b) => a.name.length - b.name.length)[0];
}

// { r, g, b } with int variables for a list of small numbers: a warning on the real board, but an error in Clang.
const flags = file => extname(file) === '.c' ? ['-std=gnu11'] : ['-std=gnu++17', ...(compiler.clang ? ['-Wno-error=c++11-narrowing'] : []), '-include', slash(join(runtime, 'include', 'board_strings.h'))];
const program = file => extname(file) === '.c' ? compiler.cc : compiler.cxx;
/** Reads the list that the compiler makes for "make". Headers that it did not find are in it without a folder. */
export const missingHeaders = text => text.replace(/\\\n/g, ' ').replace(/^[^:]*:/, '').split(/(?<!\\)\s+/).map(h => h.replaceAll('\\ ', ' ')).filter(h => h && !isAbsolute(h) && !/^[A-Za-z]:\//.test(h));
/** Asks the compiler which headers a file really needs. Headers behind #if for other boards are not in the answer. It must be -M, because with -MM the GCC of Linux leaves out a missing <Header.h>. */
async function headersOf(file, includes) {
  const r = await limited(() => run(program(file), [...flags(file), ...defines, ...includes, '-w', '-M', '-MG', slash(file)]));
  return { missing: missingHeaders(r.stdout).filter(h => !existsSync(h)) };
}

/** files: { name: text }. Returns { ok, binary, errors, libraries, seconds }. */
export async function build(files, dir, report = () => {}) {
  const began = Date.now(), done = r => ({ seconds: (Date.now() - began) / 1000, errors: [], libraries: [], ...r });
  await mkdir(join(dir, 'src'), { recursive: true });
  await mkdir(join(cache, 'obj'), { recursive: true });
  for (const name of Object.keys(files)) if (!/^[\w.-]+$/.test(name) || name.startsWith('.')) return done({ ok: false, errors: [{ file: name, line: 0, text: 'A file name can only have letters, numbers, dot, - and _.' }] });
  const inos = Object.keys(files).filter(f => f.endsWith('.ino'));
  if (!inos.length) return done({ ok: false, errors: [{ file: '', line: 0, text: 'The project has no .ino file.' }] });
  const mine = [];
  for (const [name, text] of Object.entries(files)) {
    const target = join(dir, 'src', name.endsWith('.ino') ? `${name}.cpp` : name), body = name.endsWith('.ino') ? toCpp(name, text) : text;
    if (await readFile(target, 'utf8').catch(() => null) !== body) await writeFile(target, body);
    if (isSource(target)) mine.push(target);
  }

  // As in Arduino Cloud: a sketch can use the names SECRET_... without an include line for them.
  const secrets = 'arduino_secrets.h', texts = Object.entries(files).filter(([name]) => name !== secrets).map(([, text]) => text).join('\n');
  const keys = files[secrets] && /\bSECRET_\w/.test(texts) && !/^[ \t]*#[ \t]*include[ \t]*["<]arduino_secrets\.h/m.test(texts) ? ['-include', slash(join(dir, 'src', secrets))] : [];

  report('Looking for libraries');
  const all = await libraries(), used = [], base = [`-I${slash(join(runtime, 'include'))}`, `-I${slash(join(dir, 'src'))}`];
  const folders = () => used.flatMap(l => [l.src, ...(l.flat && existsSync(join(l.src, 'utility')) ? [join(l.src, 'utility')] : [])]).map(slash);
  const includes = () => [...base, ...folders().map(d => `-I${d}`)];
  // For the sketch, the libraries count as part of the system. Then the compiler only warns about the student's own lines.
  const quiet = () => [...base, ...folders().flatMap(d => ['-isystem', d])];
  let check = [...mine], unknown = new Map();
  for (let round = 0; round < 20 && check.length; round++) {
    const missing = new Map();
    await Promise.all(check.map(async f => { for (const h of (await headersOf(f, includes())).missing) if (!missing.has(h)) missing.set(h, f); }));
    let added = false;
    unknown = new Map();
    for (const [h, from] of missing) {
      if (used.some(l => l.headers.includes(h))) { added = true; continue; }
      const lib = findLibrary(all, h);
      if (lib) { used.push(lib); added = true; } else unknown.set(h, from);
    }
    if (!added) break;
    check = [...mine, ...(await Promise.all(used.map(sources))).flat()];
  }
  if (unknown.size) {
    const names = [...new Set([...unknown.keys()].map(h => knownHeaders[h]).filter(Boolean))], other = [...unknown].filter(([h]) => !knownHeaders[h] && !(names.length && h.includes('/')));
    return done({ ok: false, missingLibraries: names, libraries: used.map(l => l.name), errors: [
      ...names.map(n => ({ file: '', line: 0, text: `The library "${n}" is missing. Install it in the Arduino IDE (Library Manager), or copy it into the folder "libraries".` })),
      ...other.map(([h, from]) => ({ file: basename(from).replace(/\.ino\.cpp$/, '.ino'), line: 0, text: `"${h}" was not found. ${/^(Wire|SPI|SD|FS|BLE|WebServer|ESPmDNS|HTTPClient|ESP32Servo|driver|LittleFS|SPIFFS|esp_)/.test(h) ? 'The simulator does not support it yet. See docs/LIMITS.md.' : 'Install its library in the Arduino IDE, or copy it into the folder "libraries".'}` }))] });
  }

  const libSources = (await Promise.all(used.map(sources))).flat(), runtimeSources = (await walk(join(runtime, 'src'))).filter(isSource);
  const headerStamp = hash(...(await Promise.all((await walk(runtime)).map(async f => `${f}${(await stat(f)).mtimeMs}`))), ...used.map(l => l.dir + l.version), compiler.version);
  const jobs = [...runtimeSources, ...libSources, ...mine].map(async file => {
    const own = mine.includes(file), s = own ? hash('with warnings', ...Object.entries(files).flat()) : (await stat(file)).mtimeMs;
    const object = join(cache, 'obj', `${basename(file)}-${hash(file, s, headerStamp, used.map(l => l.src).join())}.o`);
    if (!existsSync(object)) {
      if (!compiling.has(object)) compiling.set(object, limited(() => compile(object, program(file), [...flags(file), ...defines, ...(own ? [...quiet(), ...keys] : includes()), '-O1', '-pthread', '-ffunction-sections', '-fdata-sections',
        ...(own ? ['-Wall', '-Wno-unused', '-Wno-format', '-Wno-sign-compare', '-Wno-deprecated-declarations', compiler.clang ? '-fno-caret-diagnostics' : '-fno-diagnostics-show-caret'] : ['-w', ...(extname(file) !== '.c' ? compiler.clang ? [] : ['-fpermissive'] : compiler.clang ? ['-Wno-incompatible-function-pointer-types'] : [])]), '-c', slash(file)])).finally(() => compiling.delete(object)));
      const r = await compiling.get(object);
      report(null, basename(file));
      return { file, object, ok: r.ok, text: r.stderr };
    }
    return { file, object, ok: true, text: own ? await readFile(`${object}.txt`, 'utf8').catch(() => '') : '' };
  });
  report('Compiling');
  const results = await Promise.all(jobs), messages = results.flatMap(r => readErrors(r.text, r.file));
  const errors = messages.filter(m => m.kind === 'error'), warnings = messages.filter(m => m.kind === 'warning');
  if (results.some(r => !r.ok)) return done({ ok: false, errors: errors.length ? errors : [{ file: '', line: 0, text: results.find(r => !r.ok).text.slice(0, 600) }], warnings, libraries: used.map(l => `${l.name} ${l.version}`) });

  report('Linking');
  const binary = join(dir, windows ? 'sketch.exe' : 'sketch');
  const link = () => run(compiler.cxx, ['-pthread', ...results.map(r => slash(r.object)), '-o', slash(binary), process.platform === 'darwin' ? '-Wl,-dead_strip' : '-Wl,--gc-sections', ...(windows ? ['-static', '-lws2_32'] : [])]);
  let linked = await link();
  // A virus scanner can hold the old program for a moment.
  for (let i = 0; windows && !linked.ok && i < 5 && /denied|in use|cannot open output/i.test(linked.stderr); i++) { await new Promise(r => setTimeout(r, 300)); linked = await link(); }
  if (!linked.ok) {
    const lost = undefinedNames(linked.stderr);
    return done({ ok: false, warnings, libraries: used.map(l => `${l.name} ${l.version}`), errors: lost.length ? [...new Set(lost)].slice(0, 5).map(f => ({ file: '', line: 0,
      text: /\b(setup|loop)\(\)/.test(f) ? `The function ${f} is missing in the sketch.` : `${f} is used, but nobody wrote it. If it is an ESP32 function, the simulator does not support it yet.` })) : [{ file: '', line: 0, text: linked.stderr.slice(0, 600) }] });
  }
  return done({ ok: true, binary, warnings, libraries: used.map(l => `${l.name} ${l.version}`) });
}

/** What the linkers of macOS, Linux and Windows say about a function that nobody wrote. */
export const undefinedNames = text => [...text.matchAll(/"([^"\n]+)", referenced from|undefined reference to [`']([^'\n]+)'|undefined symbol: ([^\n]+)/g)].map(m => (m[1] || m[2] || m[3]).trim());
export function readErrors(text, file) {
  const out = [];
  for (const m of text.matchAll(/^(.*?):(\d+)(?::(\d+))?: (?:fatal )?(error|warning): (.*)$/gm)) out.push({ file: basename(m[1]), line: +m[2], kind: m[4], text: m[5].replace(/ \[-W[^\]]*\]$/, ''), from: basename(file) });
  return out;
}
