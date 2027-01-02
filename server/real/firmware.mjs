// Real hardware mode: the official package of the Arduino IDE for the board compiles the sketch to the same firmware that a real board gets.
// arduino-cli does that, the program that also works inside of the Arduino IDE. Where it is, and what else is needed: install.mjs.
import { createHash } from 'node:crypto';
import { constants, existsSync, readFileSync, statSync } from 'node:fs';
import { copyFile, mkdir, open, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardOf, builtAs, fqbnOf, notReal, onlyReal } from '../../parts/boards/index.mjs';
import { filesOf, schemesOf } from '../../parts/boards/schemes.mjs';
import { home, knownHeaders, libraryFolders, readErrors, root } from '../build.mjs';
import { careful, foreign } from '../explain-others.mjs';
import { explainAll, knownTroubles } from '../explain.mjs';
import { launch } from '../launch.mjs';
import { lock } from '../lock.mjs';
import { queue, stopped, teller } from '../queue.mjs';
import { names as bluetooth, PIN } from './bluetooth.mjs';
import { symbols } from './elf.mjs';
import { built, find, ide, installReal, settings } from './install.mjs';
import { WATCHED } from './pico/watched.mjs';
import { WATCHED as WATCHED_R4 } from './ra4m1/watched.mjs';
import { names } from './radio.mjs';

const keepsText = '_ZL13flushTXBufferPKhj';   // the official package keeps a text for the USB port, because it cannot send it now
const wanted = [...names, ...bluetooth, PIN, keepsText, 'lfs_mount', 'SPIFFS_mount'];   // functions of the firmware where the chip tells us something
const ino = 'sketch.ino';   // the usual name of the main file, and the one of every finished firmware
/** The main file: Arduino puts the other .ino files behind it. Its name says which one it is, or it is the one with setup(). */
const mainOf = files => { const all = Object.keys(files).filter(f => f.endsWith('.ino')); return all.includes(ino) ? ino : all.find(f => /\bvoid\s+setup\s*\(/.test(files[f])) || all[0]; };
const readAnswer = text => { try { return JSON.parse(text); } catch { return {}; } };
const quoted = path => `"${path}"`, exe = process.platform === 'win32' ? '.exe' : '';
// Three small changes. The table of the flash memory comes from our own program, which needs no Python and makes the same file.
// There is no "merged" file: it is a copy of the others, 4 MB big, and nobody needs it here. And the compiler warns of the same mistakes as in the usual way.
const warnings_ = 'compiler.warning_flags.default=-Wall -Wno-unused -Wno-format -Wno-sign-compare -Wno-deprecated-declarations';
const changes = [`tools.gen_esp32part.cmd=${quoted(process.execPath)} ${quoted(fileURLToPath(new URL('./parttable.mjs', import.meta.url)))}`, 'recipe.hooks.objcopy.postobjcopy.3.pattern=', warnings_];
// The other families. ends: the files of a firmware. The chip reads the first one, and .uf2 is for a real board. wanted: variables and functions that tell the emulated chip something, see avr.mjs, pico/watched.mjs and ra4m1/watched.mjs.
const avr = { ends: ['.hex', '.elf'], wanted: ['twi_masterBufferLength', '__brkval', '__bss_end'] }, isAvr = board => board.chip.arch === 'avr';
const rp2 = { ends: ['.bin', '.elf', '.uf2'], wanted: Object.keys(WATCHED) }, isPico = board => board.chip.arch === 'rp2';
const ra4m1 = { ends: ['.bin', '.elf'], wanted: Object.keys(WATCHED_R4) }, isR4 = board => board.chip.arch === 'ra4m1';
/** The board with the choices of the menus that a sketch needs: how much room its files have, and FreeRTOS. */
const picoFor = (board, table, code) => ({ ...board, options: [board.options, `flash=${table}`, /^[ \t]*#[ \t]*include[ \t]*[<"](FreeRTOS|task|queue|semphr)\.h[>"]/m.test(code) && 'os=freertos'].filter(Boolean).join(',') });
/** How the flash memory is shared: what the menu says, or its first line. */
const schemeFor = (board, scheme) => { const all = schemesOf(board); return (Object.hasOwn(all, scheme || '') ? all[scheme] : Object.values(all)[0]) || []; };
/** The name of the board for arduino-cli, with the choices of its menus. */
const nameFor = (board, scheme, files) => fqbnOf(isPico(board) ? picoFor(board, schemeFor(board, scheme)[0], Object.values(files).join('\n')) : board);

/** What the emulated chip needs to know about a finished program: everything of the job that comes from its .elf file. */
const familyOf = board => isAvr(board) ? avr : isPico(board) ? rp2 : isR4(board) ? ra4m1 : null;
const aboutProgram = (board, tools, symbols, addr2line, source) => isAvr(board) ? { source, symbols: Object.fromEntries(Object.entries(symbols).map(([n, p]) => [n, p.at])) }
  : { chip: tools.chip, ...(isPico(board) ? { rom: tools.rom, kind: board.chipId, megabytes: board.flash, wireless: !!board.wireless } : { kind: board.arduino }), source, addr2line, symbols };
/** The compiler has a program that finds the line of a crash. For a sketch that somebody else has built, we look for it in the packages on this computer. */
async function lineFinder(board, tools) {
  const [owner, tool] = isPico(board) ? ['rp2040', 'pqt-gcc'] : ['arduino', 'arm-none-eabi-gcc'], place = join(tools.data || ide.folder, 'packages', owner, 'tools', tool);
  return (await readdir(place).catch(() => [])).map(v => join(place, v, 'bin', `arm-none-eabi-addr2line${exe}`)).find(existsSync) || '';
}
/** The job for a program that came through the port of a board with a chip of another family. binary: the start of the names of its files. */
export async function jobFor(board, binary) {
  const tools = await find(board.chipId), places = await symbols(`${binary}.elf`, familyOf(board).wanted);
  return { ...aboutProgram(board, tools, places, isAvr(board) ? '' : await lineFinder(board, tools), dirname(binary)), firmware: binary, model: board.name, cable: false };
}

/**
 * As in Arduino Cloud: a sketch can use the names SECRET_... without an include line for them. In the usual way the compiler gets this wish.
 * arduino-cli would give it to all libraries, too, so here the line goes into the files that need it. arduino-cli counts the lines of the
 * main file, and no line may be added there: its first line moves into a small file, behind the include line.
 * written: a folder with these files as they were before. In its messages, the compiler shows the lines from there, and arduino-cli reads
 * the names of missing libraries in these messages.
 */
export function withKeys(files, written, main = mainOf(files)) {
  const keys = 'arduino_secrets.h', first = 'with_arduino_secrets.h', needs = /\bSECRET_\w/, all = Object.entries(files).filter(([f]) => f !== keys);
  if (!files[keys] || !needs.test(all.map(([, text]) => text).join('\n')) || all.some(([, text]) => /^[ \t]*#[ \t]*include[ \t]*["<]arduino_secrets\.h/m.test(text))) return files;
  const out = { ...files, [keys]: `${files[keys]}\n#pragma once\n` }, top = f => `#include "${keys}"\n#line 1 "${join(written, f).replace(/[\\"]/g, '\\$&')}"\n`;
  for (const [f, text] of all) if (/\.(?:h|hh|hpp|c|cc|cpp)$/i.test(f) && needs.test(text)) out[f] = top(f) + text;
  if (!all.some(([f, text]) => f.endsWith('.ino') && needs.test(text))) return out;
  const lines = files[main].split('\n'), n = belongs(files[main]);
  out[first] = `${top(main)}${lines.slice(0, n).join('\n')}\n`;
  out[main] = [`#include "${first}"`, ...lines.slice(1, n).map(() => ''), ...lines.slice(n)].join('\n');
  return out;
}

/** How many lines at the start belong together: a long comment, a long string, everything from #if to #endif, and a line that goes on after a "\". */
function belongs(text) {
  let deep = 0;
  for (const m of text.matchAll(/\\\r?\n|\/\/(?:\\\r?\n|[^\n])*|\/\*(?:[^]*?\*\/|[^]*)|R"([^\s()\\]*)\((?:[^]*?\)\1"|[^]*)|"(?:\\[^]|[^"\\\n])*"|'(?:\\[^]|[^'\\\n])*'|^[ \t]*#[ \t]*(if|endif)|\n/gm)) {
    if (m[2]) deep += m[2] === 'if' ? 1 : -1;
    else if (m[0] === '\n' && deep < 1) return text.slice(0, m.index).split('\n').length;
  }
  return text.split('\n').length;
}

/** arduino-cli cuts a list of folders at the commas, except between quotes. */
export const inList = path => /[,"]/.test(path) ? `"${path.replaceAll('"', '""')}"` : path;
/** The libraries of the simulator come first, then those of the Arduino IDE, as in the present way. */
function libraries() {
  const all = libraryFolders(), ours = all.filter(f => [home, root].includes(dirname(f)) || (process.env.ARDUINO_LIBRARIES || '').includes(f)), ide = all.find(f => !ours.includes(f));
  return { args: ours.flatMap(f => ['--libraries', inList(f)]), env: ide ? { ARDUINO_DIRECTORIES_USER: dirname(ide) } : {} };
}

// arduino-cli asks a helper for the functions of the sketch. In an Arduino folder of our own that is functions.mjs. The Arduino IDE has ctags for it.
const helper = `tools.ctags.pattern=${quoted(process.execPath)} ${quoted(fileURLToPath(new URL('./functions.mjs', import.meta.url)))} "{source_file}"`;
/** Too big for the board: what the linker and arduino-cli say about it, in words for beginners. */
export function tooBig(text, said, scheme, board = boardOf()) {
  if (isAvr(board)) return tooBigForAvr(text, said, board);
  if (isPico(board)) return tooBigForPico(text, said, scheme, board);
  if (isR4(board)) return tooBigForR4(text, said, board);
  const mb = n => `${(n / 1048576).toFixed(2)} MB`, [, used, most] = /uses (\d+) bytes .*?program storage.*? (\d+) bytes/.exec(said) || [], [, area, more] = /region `?(iram|dram)\w+' overflowed by (\d+) bytes/.exec(text) || [];
  if (area === 'dram') return `The variables of the sketch need ${more} bytes more memory than the ${board.chip.name} has for them. Make big arrays smaller, or get their memory while the sketch runs: with new or malloc().`;
  if (area) return `The functions with IRAM_ATTR need ${more} bytes more than the ${board.chip.name} has for them. Use IRAM_ATTR only for short functions.`;
  if (!used || +used <= +most) return '';
  const [huge, [, , flash]] = Object.entries(schemesOf(board)).at(-1), choose = scheme === huge ? 'Use fewer libraries.' : `Click the ESP32 board in the circuit, open "Tools", and choose "${huge}" as Partition Scheme. For a real board, the Arduino IDE has the same menu under Tools${board === boardOf() ? ', with the board "ESP32 Dev Module"' : ''}.${flash ? ` There, choose ${flash}MB as Flash Size first.` : ''}`;
  return `The sketch is too big for its place in the flash memory: it has ${mb(used)}, and there is room for ${mb(most)}. ${choose}`;
}

export function tooBigForPico(text, said, scheme, { chip, name }) {
  const all = `${text}\n${said}`; if (/env: .?python3.?: No such file/.test(all)) return `The package for the ${name} needs the program python3, and this computer does not have it. Install it, for example with: sudo apt install python3`;
  const [, used, room] = /uses (\d+) bytes .*?program storage.*?Maximum is (\d+) bytes/.exec(all) || [], [, area, more] = /region `?(FLASH|RAM)'? overflowed by (\d+) bytes/.exec(all) || [], kb = n => `${Math.ceil(n / 1024)} KB`;
  const back = /cannot move location counter backwards \(from ([\da-f]+) to ([\da-f]+)\)/.exec(all), over = area === 'RAM' ? more : back && parseInt(back[1], 16) - parseInt(back[2], 16);   // what the linker says about too many variables
  if (over) return `The variables of the sketch need ${kb(over)} more memory than the ${chip.name} has for them. Make big arrays smaller, or get their memory while the sketch runs: with new or malloc().`;
  if (area || +used > +room) return `The sketch is too big for the ${name}: ${area ? `it needs ${kb(more)} more` : `it has ${kb(used)}, and there is room for ${kb(room)}`}. ${scheme && !/no FS/.test(scheme) ? 'Click the board in the circuit, open "Tools", and choose a Flash Size with less room for files (FS).' : 'Use fewer or smaller libraries.'}`;
  return '';
}
export function tooBigForR4(text, said, { chip, name }) {
  const all = `${text}\n${said}`, [, used, room] = /uses (\d+) bytes .*?program storage.*?Maximum is (\d+) bytes/.exec(all) || [], [, area, more] = /region `?(FLASH|RAM)'? overflowed by (\d+) bytes/.exec(all) || [], kb = n => `${Math.ceil(n / 1024)} KB`;
  if (area === 'RAM') return `The variables of the sketch need ${kb(more)} more memory than the ${chip.name} has for them. It has 32 KB, and the libraries need some of it. Make big arrays smaller.`;
  if (area || +used > +room) return `The sketch is too big for the ${name}: ${area ? `it needs ${kb(more)} more` : `it has ${kb(used)}, and there is room for ${kb(room)}`}. Use fewer or smaller libraries, or a board with more memory, for example an ESP32.`;
  return noRosetta(text);
}
export function tooBigForAvr(text, said, { chip, name }) {
  const all = `${text}\n${said}`, [, program, room] = /uses (\d+) bytes .*?program storage.*?Maximum is (\d+) bytes/.exec(all) || [], [, variables, ram] = /Global variables use (\d+) bytes .*?Maximum is (\d+) bytes/.exec(all) || [];
  if (+variables > +ram) return `The variables of the sketch need ${variables} bytes, and the ${name} has only ${ram} bytes of memory for them. Make big arrays smaller, use byte in place of int for small numbers, and write texts as F("text"): then they stay in the flash memory.`;
  if (+program > +room) return `The sketch is too big for the ${name}: it has ${program} bytes, and there is room for ${room} bytes. Use fewer or smaller libraries, or a board with more memory, for example an ESP32.`;
  if (/section `?\.(?:bss|data|noinit)'? is not within region|region `data' overflowed/.test(text)) return `The variables of the sketch are much too big for the ${chip.name}. It has only 2048 bytes of memory for them. Make big arrays smaller.`;
  if (/region `text' overflowed|section `?\.text'? will not fit|relocation truncated to fit/.test(text)) return `The sketch is much too big for the ${name}: its chip has 32 KB of flash memory. Use fewer or smaller libraries, or a board with more memory, for example an ESP32.`;
  return noRosetta(text);
}
const noRosetta = text => /bad CPU type|not supported on this Mac/i.test(text) ? 'The compiler for this board is a program for Intel processors, and this Mac cannot run it yet. It needs Rosetta, a free part of macOS. Open the program Terminal and write: softwareupdate --install-rosetta' : '';

// A newer version of the simulator can build in another way, or look for other functions. Then the old firmware is not right any more.
const program = Promise.all(['firmware.mjs', 'functions.mjs', 'parttable.mjs', 'elf.mjs', 'pico/watched.mjs', 'ra4m1/watched.mjs', 'radio.mjs', 'bluetooth.mjs', '../sketch.mjs', '../build.mjs'].map(f => readFile(new URL(f, import.meta.url), 'utf8')));
/** Everything that goes into a firmware, as a short text. The same text as last time means: the same firmware, and the compiler has nothing to do. */
async function stateOf(used, ...all) {
  const ages = async dir => Promise.all((await readdir(dir, { recursive: true, withFileTypes: true })).filter(e => e.isFile()).map(async e => `${e.name} ${(await stat(join(e.parentPath, e.name))).mtimeMs}`));
  return createHash('sha1').update(JSON.stringify([await program, all, await Promise.all(libraryFolders().map(f => readdir(f).catch(() => []))), await Promise.all(used.map(ages))])).digest('hex');
}
/** The files that the chip needs. Every board has its own copy, because another window can build the same project again. */
const bring = async (from, to, ends) => { await mkdir(dirname(to), { recursive: true }); await Promise.all(ends.map(end => copyFile(from + end, to + end, constants.COPYFILE_FICLONE))); };

/** Deletes everything in a folder, only not these names. */
const keep = async (folder, names) => { for (const f of await readdir(folder)) if (!names.includes(f)) await rm(join(folder, f), { recursive: true }); };
/** Puts these files into a folder, and nothing else. A file that is the same as before keeps its age. */
async function fill(folder, files) {
  await mkdir(folder, { recursive: true });
  await keep(folder, Object.keys(files));
  for (const [f, text] of Object.entries(files)) if (await readFile(join(folder, f), 'utf8').catch(() => null) !== text) await writeFile(join(folder, f), text);
}

let noCtags = false;      // the ctags of the Arduino IDE cannot run on this computer
/**
 * The first build for a board also compiles its core, which all sketches for this board share. The others wait for it, also those of another simulator program with the same folder. Without that,
 * ten of them compile ten cores at once. mark: a small file beside the core. It says which one is good, with size and time: this one was made to its end, or a sketch was finished with it.
 * arduino-cli can also write a new one in its place, for example after the package was installed again. That one is not known then.
 * ready: the same for a newer arduino-cli that has another place for its cores. Then only this program knows it.
 */
const mark = '.good', ready = new Set();
/** The folder of arduino-cli for the core of a board. platform: the folder of the package. arduino-cli makes the name from both, and it takes only the number when the name is long. */
export function coreOf(fqbn, platform) { const md5 = text => createHash('md5').update(text).digest('hex'), name = `${fqbn.replace(/[:=]/g, '_')}_${md5(platform)}`; return join(built, 'cores', name.length > 100 ? md5(name) : name); }
const signOf = dir => { try { const { size, mtimeMs } = statSync(join(dir, 'core.a')); return `${size} ${mtimeMs}`; } catch { return ''; } };
const hasCore = dir => { try { return readFileSync(join(dir, mark), 'utf8') === signOf(dir); } catch { return ready.has(dir); } };
const keepCore = async dir => { const sign = signOf(dir); if (sign) await writeFile(join(dir, mark), sign).catch(() => {}); else ready.add(dir); };

/** Which library has this header. These boards also have libraries that the ESP32 does not know. */
const libraryWith = header => ({ 'TimerOne.h': 'TimerOne', 'LowPower.h': 'Low-Power' })[header] || knownHeaders[header];
/** "DHT.h: No such file or directory" in words, and with what the page needs for its button "Install". */
const noLibrary = e => {
  const header = /^(?:fatal error: )?([\w./-]+): No such file or directory$/.exec(e.text)?.[1], name = header && libraryWith(header);
  return !header ? e : name ? { ...e, text: `The library "${name}" is missing. Install it in the tab "Libraries", or in the Arduino IDE.`, library: name }
    : { ...e, text: `"${header}" was not found. Look for its library in the tab "Libraries", or install it in the Arduino IDE.`, header };
};
/**
 * The same question and the same answer as build() in build.mjs, also for "report" and "signal". "binary" is the start of the file names of the firmware. All windows with the same project share
 * the folder "place", so only the first one waits for the libraries. limit: so many milliseconds the compiler may need.
 */
export async function buildFirmware(files, dir, report = () => {}, { scheme, model, numbering, usb, place, limit = 30 * 60000, signal }) {
  const board = builtAs(boardOf({ props: { model, numbering, usb } }), usb, Object.values(files).join('\n')), began = Date.now();
  if (notReal(board)) return { ok: false, seconds: 0, warnings: [], libraries: [], errors: [{ file: '', line: 0, text: `${notReal(board)} Use the usual way for this board, without "Real hardware".` }] };
  const waits = teller(why => report(undefined, '', why)), turn = queue.join({ signal, waits: on => waits(on ? 'build' : '') }), cancelled = () => ({ ok: false, cancelled: true, seconds: (Date.now() - began) / 1000, errors: [], warnings: [], libraries: [] });
  try {
    for (;;) {
      // After "Stop" and "Start" the first build may still be there for a moment, and another window or another program can build the same project. Two of them in one folder would disturb each other.
      const project = await lock(join(place, '.lock'), { signal, waits }); waits('');
      const work = { turn, waits, broken: project.broken, lost: project.lost, signal: signal ? AbortSignal.any([signal, project.lost]) : project.lost };
      try { return await make(files, join(dir, 'real', ino), report, scheme, place, board, limit, work); }
      // This computer slept, and the program of another one took a lock. Then everything starts again.
      catch (e) { if (!e.stopped || signal?.aborted) throw e; } finally { work.places?.done(); await work.core?.free(); await project.free(); }
    }
  } catch (e) { if (!e.stopped) throw e; return cancelled(); } finally { waits(''); }
}
/** A file that a compiler wrote to its end. Its beginning says where its last part is, and that comes last. */
async function complete(file) {
  const f = await open(file).catch(() => null); if (!f) return true;
  try {
    const head = Buffer.alloc(64), { bytesRead } = await f.read(head, 0, 64, 0), { size } = await f.stat();
    if (bytesRead < 52 || head.toString('latin1', 0, 4) !== '\x7fELF') return false;
    const wide = head[4] === 2, at = wide ? Number(head.readBigUInt64LE(40)) : head.readUInt32LE(32), each = head.readUInt16LE(wide ? 58 : 46), n = head.readUInt16LE(wide ? 60 : 48);
    return at > 0 && at + each * n <= size;
  } finally { await f.close(); }
}
/**
 * After a build that did not come to its end: arduino-cli packs the files of the core one by one. When it stops in the middle, it takes the half packed core for a good one
 * the next time, and gives it to all sketches for this board. Then none of them compiles. So what it packed goes away. What it compiled stays, or a slow computer would never get to the end.
 */
async function tidy(source) {
  const real = async f => normalize(await realpath(f).catch(() => f)).toLowerCase(), mine = await real(source), all = join(built, 'sketches');
  for (const d of await readdir(all).catch(() => [])) {
    const { sketchLocation } = readAnswer(await readFile(join(all, d, 'build.options.json'), 'utf8').catch(() => ''));
    if (!sketchLocation || await real(sketchLocation) !== mine) continue;
    for (const f of await readdir(join(all, d), { recursive: true })) if (f.endsWith('.a') || f.endsWith('.o') && !await complete(join(all, d, f))) await rm(join(all, d, f), { force: true });
  }
}
async function make(files, binary, report, scheme, place, board, limit, work) {
  const { turn, waits, broken, signal } = work;
  const began = Date.now(), done = r => ({ seconds: (Date.now() - began) / 1000, errors: [], warnings: [], libraries: [], ...r }), tools = await find(board.chipId), wrong = (text, file = '') => done({ ok: false, errors: [{ file, line: 0, text }] });
  if (tools.need.length) return wrong(onlyReal(board) ? `The ${board.name} needs programs that are not complete on this computer. Press Start in the page: then it says what is missing. Or use this command: ${installReal(board)}` : 'Real hardware mode is not complete on this computer. Switch it off and on again: then the page says what is missing.');
  const main = mainOf(files), given = Object.entries(files);
  if (!main) return wrong('The project has no .ino file.');
  for (const [f] of given) if (!/^[\w-][\w.-]*$/.test(f)) return wrong('A file name can only have letters, numbers, dot, - and _.', f);
  // arduino-cli wants a folder with the name of the main file. The other two names begin with a dot, so no sketch can have them.
  const folder = main.slice(0, -4), source = join(place, folder), written = join(place, '.written'), note = join(place, '.last.json');
  files = withKeys(files, written, main);
  await fill(source, files);
  await keep(place, [folder, '.written', '.last.json', ...(await readdir(place)).filter(f => f.startsWith('.lock.'))]);
  await fill(written, Object.fromEntries(given.filter(([f, text]) => files[f] !== text && f !== 'arduino_secrets.h')));
  // There is no "--build-path" here: arduino-cli only shares the compiled core between sketches in folders of its own. Every sketch folder has one.
  const small = isAvr(board), pico = isPico(board), family = familyOf(board), ends = family ? family.ends : ['.bin', '.bootloader.bin', '.partitions.bin', '.elf'], schemes = schemesOf(board), [table, room, flash] = schemeFor(board, scheme), own = libraries(), fqbn = nameFor(board, scheme, files), wishes = family ? [warnings_] : [...changes, `build.partitions=${table}`, `upload.maximum_size=${room}`, ...(flash ? [`build.flash_size=${flash}MB`] : [])];
  // Nothing changed since the last time? Then the old answer is still right.
  const before = readAnswer(await readFile(note, 'utf8').catch(() => '')), state = used => stateOf(used, files, tools, own, wishes, fqbn).catch(() => ''), good = answer => done({ ...answer, binary, job: { ...answer.job, firmware: binary, model: board.name, cable: !!board.chip.otg && (/USBMode=default/.test(board.options) || /^\s*#\s*include\s*[<"]USB\w*\.h[>"]/m.test(Object.values(files).join('\n'))) } });
  if (before.state && before.state === await state(before.used) && await bring(before.firmware, binary, ends).then(() => true, () => false)) return { ...good(before.answer), same: true };
  // The core of the board. Who waited for it can take the one that the other build has made.
  const shared = coreOf(fqbn, tools.platform);
  let core = null, doubt = false;   // doubt: a core that nobody called good, for example from an older simulator. It can be a half one, and then no sketch for this board came to its end any more
  if (!hasCore(shared)) { core = work.core = await lock(join(built, 'locks', basename(shared)), { signal, waits }); waits(''); if (hasCore(shared)) { await core.free(); core = null; } else if (core.broken) await rm(shared, { recursive: true, force: true }); else doubt = existsSync(join(shared, 'core.a')); }
  const noted = busy => writeFile(note, JSON.stringify({ ...before, state: '', busy })), stops = core ? AbortSignal.any([signal, core.lost]) : signal;
  const build = async () => {
    const { stdout, stderr, ...end } = await launch(tools.cli, ['compile', '--jobs', String(work.places.places), '--fqbn', fqbn, '--warnings', 'default', '--json', ...[...wishes, ...(tools.data || noCtags ? [helper] : [])].flatMap(c => ['--build-property', c]), ...own.args, source],
      { guard: true, signal: stops, timeout: limit, env: { ...process.env, ...settings(tools.data), ...own.env, ARDUINO_LOCALE: 'en' } });
    // It did not come to its end. What is half goes away at once: another sketch for this board could take it. But not when another program works there now.
    if ((end.stopped || end.late) && !work.lost.aborted) { await tidy(source); if (core && !core.lost.aborted) await rm(shared, { recursive: true, force: true }); await noted(); }
    if (end.stopped) throw stopped();
    return { ...end, said: readAnswer(stdout), text: stderr };
  };
  work.places = small ? await turn.take(false, 4) : await turn.take(!!core);   // an ATmega has a small core and small libraries: it does not wait for many places, and it does not take them from others
  report('Compiling the real firmware');
  if (before.busy || broken) await tidy(source);
  await noted(true);   // from here on, the old firmware is not complete any more
  let r = await build();
  if (!r.ok && !tools.data && !noCtags && /[\\/]ctags(?:\.exe)?\b.*:/.test(r.text + (r.said.error || ''))) { noCtags = true; r = await build(); }
  // The program could not be put together with this core. That can be a mistake in the sketch, too. A new core says which of both it is, and it costs its time only once.
  if (!r.ok && !r.late && doubt && /undefined reference|ld returned|core\.a/.test(r.text + (r.said.compiler_err || ''))) { await rm(shared, { recursive: true, force: true }); await tidy(source); doubt = false; r = await build(); }
  if (core && !doubt && !r.late && existsSync(join(shared, 'core.a'))) await keepCore(shared);
  const textOf = () => r.said.compiler_err || r.text.replace(/^.*discovery builtin:.*\n?/gm, '');
  /** The compiled files of the sketch, with their age. */
  const objects = async (folder = join(r.said.builder_result.build_path, 'sketch')) => Object.fromEntries(await Promise.all((await readdir(folder)).filter(f => f.endsWith('.o')).map(async f => [f, (await stat(join(folder, f))).mtimeMs])));
  let text = textOf();
  // arduino-cli only shows the warnings of the files that it compiles now. It also takes files that it compiled before a mistake in another file, or
  // before somebody emptied our folder. Nobody has kept the warnings of those, so it has to compile them again.
  const lost = r.ok ? Object.entries(await objects()).filter(([f, time]) => time < began && time !== before.times?.[f]) : [];
  if (lost.length) {
    await Promise.all(lost.map(([f]) => rm(join(r.said.builder_result.build_path, 'sketch', f))));
    r = await build(); text += textOf();
  }
  if (Object.keys(r.said).length) await noted();   // it always answers at its end, also when the sketch has mistakes
  if (r.late) return wrong(`The compiler needed more than ${Math.round(limit / 60000)} minutes, so it was stopped. Press Start again: it goes on where it was. It is faster when you close other programs.`);
  const said = new Set(), once = m => { const all = JSON.stringify(m); return !said.has(all) && !!said.add(all); };   // it compiles the .ino files every time
  const all = readErrors(text, main).filter(once), isMine = m => m.file in files;
  const used = r.said.builder_result?.used_libraries || [], names_ = used.map(l => [l.name, l.version].filter(Boolean).join(' ')), troubles = [...knownTroubles(used, files, board), ...(board.chip.core ? careful(files, board, Object.values(schemes).length ? filesOf(board, scheme).bytes : 0) : [])], strange = !r.ok && board.chip.core ? foreign(files, board) : [], warnings = all.filter(m => m.kind === 'warning' && isMine(m));
  if (strange.length) return done({ ok: false, libraries: names_, errors: strange });
  const absent = [...text.matchAll(/fatal error: ([\w./-]+): No such file/g)].map(m => m[1]);
  if (!r.ok) return done({ ok: false, libraries: names_, warnings, missingLibraries: board.chip.core ? absent.map(h => libraryWith(h) || h) : absent,
    errors: all.some(m => m.kind === 'error') ? (board.chip.core ? list => list.map(noLibrary) : list => list)(explainAll(all.filter(m => m.kind === 'error'), files, board, troubles)) : troubles.some(t => t.refuses) ? troubles.filter(t => t.refuses) : [{ file: '', line: 0, text: tooBig(text, r.said.compiler_out || '', scheme, board) || text.trim().split('\n').slice(-3).join(' ').slice(0, 600) }] });
  const made = r.said.builder_result.build_path, firmware = join(made, main), about = new Map((r.said.builder_result?.build_properties || []).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])), places = await symbols(`${firmware}.elf`, family ? family.wanted : wanted);
  const addr2line = `${about.get('compiler.path') || ''}${about.get('compiler.prefix') || about.get('build.crossprefix') || ''}addr2line${exe}`;
  const kind = 'lfs_mount' in places ? 'littlefs' : 'SPIFFS_mount' in places ? 'spiffs' : '', tool = join(about.get(`runtime.tools.mk${kind}.path`) || '', `mk${kind}${exe}`);
  const sizes = Object.fromEntries((r.said.builder_result.executable_sections_size || []).map(s => [s.name, [s.size, s.max_size]]));
  // The warnings of the files that did not change are still true.
  const times = await objects(), again = Object.keys(times).filter(f => times[f] !== before.times?.[f]);
  const object = file => `${file.endsWith('.ino') ? `${main}.cpp` : file}.o`, old = (before.answer?.warnings || []).filter(w => w.file).filter(w => object(w.file) in times ? !again.includes(object(w.file)) : !again.length);
  if (small && sizes.data && sizes.data[0] > 0.8 * sizes.data[1]) troubles.push({ file: '', line: 0, text: `The variables of the sketch need ${sizes.data[0]} of the ${sizes.data[1]} bytes of memory. The rest is for the functions while they run, and that can be too little. Then a sketch does strange things or starts again. Write texts as F("text"), and make arrays smaller.` });
  if (core) await keepCore(shared);
  const answer = { ok: true, libraries: names_, warnings: [...troubles, ...warnings, ...old], sizes, job: family ? aboutProgram(board, tools, places, existsSync(addr2line) ? addr2line : '', place) : { chip: tools.chip, rom: tools.rom, source: place, addr2line: existsSync(addr2line) ? addr2line : '', symbols: Object.fromEntries(Object.entries(places).map(([n, p]) => [n, p.at])), keepsText: places[keepsText]?.at || 0,
    bluetooth: places[bluetooth[0]] ? bluetooth.filter(n => places[n]).map(n => `${n} ${places[n].at.toString(16)} ${places[n].size.toString(16)}`).join('\n') : '', use: kind ? { kind, tool } : null } }, folders = used.map(l => l.install_dir);
  await bring(firmware, binary, ends);
  await writeFile(note, JSON.stringify({ state: await state(folders), used: folders, firmware, times, answer }));
  return good(answer);
}
