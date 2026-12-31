// Real hardware mode without a chip: the installation, the files that the firmware needs, and what we read from it. The chip itself runs in
// "node test/run.mjs --real".
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs, { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { hostname, tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { boardOf } from '../parts/boards/index.mjs';
import { schemesOf } from '../parts/boards/schemes.mjs';
import { Card } from '../server/real/card.mjs';
import { CrashReader, places, reasonOf } from '../server/real/crash.mjs';
import { callers } from '../server/real/elf.mjs';
import { Disk } from '../server/real/fat.mjs';
import { FlashFiles, partitions } from '../server/real/flashfs.mjs';
import { inList, tooBig, withKeys } from '../server/real/firmware.mjs';
import { asTags } from '../server/real/functions.mjs';
import { alone, find, load, pick, roomy } from '../server/real/install.mjs';
import { saved } from '../server/real/nvs.mjs';
import { encrypt, Pairing } from '../server/real/pairing.mjs';
import { table } from '../server/real/parttable.mjs';
import { toDisk } from '../server/files.mjs';
import { writeZip } from '../server/zip.mjs';

const sum = data => createHash('sha256').update(data).digest('hex'), folder = mkdtempSync(join(tmpdir(), 'simulator-')), data = Buffer.alloc(300000, 'The real firmware. ');
let server, asked = [];
/** What the server does with a file: the name says it. */
const ways = {
  good: (req, res) => { const from = Number(/=(\d+)-/.exec(req.headers.range)?.[1] || 0); res.writeHead(from ? 206 : 200).end(data.subarray(from)); },
  /** Every answer stops after 100000 bytes, as with a bad connection. */
  breaks: (req, res) => { const from = Number(/=(\d+)-/.exec(req.headers.range)?.[1] || 0); res.writeHead(from ? 206 : 200, { 'content-length': data.length - from }); res.write(data.subarray(from, from + 100000), () => from + 100000 >= data.length ? res.end() : setTimeout(() => res.destroy(), 20)); },
  /** A server that cannot send the rest of a file, only all of it. */
  whole: (req, res) => res.end(data),
  wrong: (req, res) => res.end(Buffer.alloc(data.length, 'x')),
  big: (req, res) => res.end(Buffer.concat([data, data])),
  slow: (req, res) => { res.write(data.subarray(0, 1000)); }
};
before(async () => {
  server = createServer((req, res) => { const way = ways[req.url.slice(1)]; asked.push(`${req.url} ${req.headers.range || ''}`.trim()); if (way) way(req, res); else res.writeHead(404).end(); }).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
});
after(() => { server.closeAllConnections(); server.close(); rmSync(folder, { recursive: true, force: true }); });
const fileOf = (name, more) => ({ name, url: `http://127.0.0.1:${server.address().port}/${name}`, size: data.length, sha256: sum(data), ...more }), never = new AbortController().signal;

test('a download arrives, and is not loaded a second time', async () => {
  let got = 0;
  const path = await load(fileOf('good'), folder, { signal: never, got: n => { got = n; } });
  assert.deepEqual(readFileSync(path), data); assert.equal(got, data.length);
  asked = [];
  await load(fileOf('good'), folder, { signal: never });
  assert.deepEqual(asked, []);
});
test('after a break the download goes on where it stopped', async () => {
  asked = [];
  assert.deepEqual(readFileSync(await load(fileOf('breaks'), folder, { signal: never })), data);
  assert.equal(asked[0], '/breaks'); assert.match(asked[1], /^\/breaks bytes=[1-9]\d*-$/);
});
test('a server that only knows whole files', async () => {
  writeFileSync(join(folder, 'whole.part'), data.subarray(0, 5000));
  assert.deepEqual(readFileSync(await load(fileOf('whole'), folder, { signal: never })), data);
});
test('a file that is not the right one is deleted', async () => {
  for (const [name, text] of [['wrong', /not the one that its makers published/], ['big', /bigger than it should be/], ['lost', /does not have the file lost \(answer 404\)/]]) {
    await assert.rejects(load(fileOf(name), folder, { signal: never }), text);
    assert.equal(existsSync(join(folder, name)) || existsSync(join(folder, `${name}.part`)), false, name);
  }
});
test('Stop ends a download, and the first part stays', async () => {
  const stop = new AbortController();
  await assert.rejects(load(fileOf('slow'), folder, { signal: stop.signal, got: () => stop.abort() }));
  assert.equal(readFileSync(join(folder, 'slow.part')).length, 1000);
});
test('two simulators do not install at the same time', async () => {
  const path = join(folder, 'one.lock'), free = await alone(path), other = `${hostname()} ${process.ppid} 1`;   // the second one is a program that lives
  assert.ok(existsSync(path));
  await free();
  assert.ok(!existsSync(path));
  writeFileSync(path, other);
  await assert.rejects(alone(path), /Another simulator on this computer is loading these files already/);
  assert.equal(readFileSync(path, 'utf8'), other);
  utimesSync(path, new Date(0), new Date(0));   // it did not say anything for a long time
  await (await alone(path))();
  writeFileSync(path, `${hostname()} 999999999 1`);   // there is no such program
  await (await alone(path))();
  assert.ok(!existsSync(path));
});
test('Windows does not open files with very long paths', () => {
  assert.ok(roomy('C:\\Users\\Somebody\\Downloads\\tuts-esp32-simulator-main\\engine\\arduino', 'win32'));
  assert.ok(!roomy('C:\\Users\\Firstname Lastname\\Downloads\\tuts-esp32-simulator-main\\tuts-esp32-simulator-main\\engine\\arduino', 'win32'));
  assert.ok(roomy(`/${'long/'.repeat(100)}`, 'linux'));
});
test('one file out of an archive', () => {
  const head = (name, size, type = '0') => { const b = Buffer.alloc(512); b.write(name); b.write(size.toString(8).padStart(11, '0'), 124); b.write(type, 156); return b; }, full = b => Buffer.concat([b, Buffer.alloc((512 - b.length % 512) % 512)]);
  const inside = Buffer.from('the program'), tar = gzipSync(Buffer.concat([head('folder/', 0, '5'), head('folder/other', 700), full(Buffer.alloc(700, 'o')), head('folder/arduino-cli', inside.length), full(inside), Buffer.alloc(1024)]));
  assert.equal(String(pick('arduino-cli', 'a.tar.gz', tar)), 'the program'); assert.equal(pick('nothing', 'a.tar.gz', tar), undefined);
  assert.equal(String(pick('arduino-cli.exe', 'a.zip', writeZip({ 'LICENSE.txt': 'text', 'arduino-cli.exe': 'the program' }))), 'the program');
});
test('the list of downloads has everything for every computer', () => {
  const list = JSON.parse(readFileSync(new URL('../server/real/downloads.json', import.meta.url)));
  for (const piece of [list.chip, list['chip-3'], list['chip-4'], ...Object.values(list.chips), list.rom, list.cli, list.package, ...list.package.tools]) for (const system of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64', 'win32-x64']) {
    const f = piece.files[system] || piece.files.all;
    assert.match(f.url, /^https:\/\/github\.com\//); assert.match(f.sha256, /^[\da-f]{64}$/); assert.ok(f.size > 0 && f.url.endsWith(f.name), f.name);
  }
});
// The real arduino-cli and our installer, with tiny files from a server on this computer instead of the real ones. Every chip needs other parts,
// and arduino-cli does nothing by itself when the package is there already.
test('the parts for more chips come to a package that is there already', async t => {
  const { cli } = await find();
  if (!cli) return t.skip('there is no arduino-cli on this computer');
  const root = fileURLToPath(new URL('..', import.meta.url)), at = join(folder, 'installer'), engine = join(at, 'engine'), list = JSON.parse(readFileSync(join(root, 'server/real/downloads.json'))), files = new Map();
  for (const f of ['server', 'parts', 'package.json']) cpSync(join(root, f), join(at, f), { recursive: true });
  const small = (piece, data) => { for (const f of Object.values(piece.files)) { files.set(f.name, data); Object.assign(f, { size: data.length, sha256: sum(data) }); } };
  small(list.package, writeZip({ 'esp32/platform.txt': 'name=ESP32 Arduino\nversion=3.3.7\n', 'esp32/boards.txt': 'one.name=One\n' }));
  for (const p of list.package.tools) small(p, writeZip({ [`${p.name}/tool.txt`]: p.name }));
  for (const p of [list['chip-4'], ...Object.values(list.chips)]) small(p, gzipSync('a chip'));
  const roms = [list.rom.inside, ...Object.values(list.chips).map(c => c.rom)].sort();
  list.rom.files.all.name = 'roms.zip'; small(list.rom, writeZip(Object.fromEntries(roms.map(r => [r, 'a ROM']))));
  writeFileSync(join(at, 'server/real/downloads.json'), JSON.stringify(list));
  mkdirSync(engine);
  let loaded = [];
  for (const [name, data] of files) ways[`parts/${name}`] = (req, res) => { loaded.push(name); res.end(data); };
  const env = { ...process.env, SIMULATOR_ENGINE: engine, SIMULATOR_DOWNLOADS: `http://127.0.0.1:${server.address().port}/parts/`, ARDUINO_DIRECTORIES_DATA: join(at, 'no-ide'), ARDUINO_CLI: cli };
  const put = chip => new Promise((done, failed) => execFile(process.execPath, ['--input-type=module', '-e', `const { install, state } = await import(${JSON.stringify(pathToFileURL(join(at, 'server/real/install.mjs')).href)}); await install('${chip}'); console.log((await state('${chip}')).ready);`], { env }, (e, out) => e ? failed(e) : done(out.trim())));
  const tools = join(engine, 'arduino/packages/esp32/tools');
  assert.equal(await put('esp32c3'), 'true');
  assert.deepEqual(readdirSync(engine).filter(f => f.endsWith('.elf')).sort(), roms);   // from one download, and nothing for the chips that come with the simulator
  assert.deepEqual(readdirSync(tools).sort(), ['esp-rv32', 'esp32c3-libs', 'esptool_py', 'mklittlefs', 'mkspiffs']);
  loaded = [];
  assert.equal(await put('esp32'), 'true');
  assert.deepEqual(loaded.map(n => list.package.tools.find(p => Object.values(p.files).some(f => f.name === n))?.name || 'chip').sort(), ['chip', 'esp-x32', 'esp32-libs']);
  assert.equal(await put('esp32s3'), 'true');
  assert.deepEqual(readdirSync(tools).sort(), ['esp-rv32', 'esp-x32', 'esp32-libs', 'esp32c3-libs', 'esp32s3-libs', 'esptool_py', 'mklittlefs', 'mkspiffs']);
  assert.deepEqual(readdirSync(join(engine, 'arduino/packages/esp32/hardware')), ['esp32']);
  assert.deepEqual(readdirSync(engine).filter(f => f.endsWith('.wasm')).sort(), [`chip-${list['chip-4'].version}.wasm`, ...['esp32c3', 'esp32s3'].map(c => `chip-${list.chips[c].version}-${c}.wasm`)].sort());
});
// The checksums are those of the files that the program of Espressif makes from the same lines.
test('the partition table is the one that a real board gets', () => {
  const usual = '# Name, Type, SubType, Offset, Size, Flags\nnvs, data, nvs, 0x9000, 0x5000,\notadata, data, ota, 0xe000, 0x2000,\napp0, app, ota_0, 0x10000, 0x140000,\napp1, app, ota_1, 0x150000,0x140000,\nspiffs, data, spiffs, 0x290000,0x160000,\ncoredump, data, coredump,0x3F0000,0x10000,\n';
  assert.equal(sum(table(usual)), '148b959cbff1c38aa8e1d5c0ba9d612c54997b945e56a63f41223eef650653a1');
  assert.equal(sum(table('a,data,nvs,,16K,\nb,app,factory,,1M,encrypted\nc,0x40,0x01,,4096,readonly:encrypted\nd,data,,,0x1000\n')), '49d6d7bff5011d01564e56bb074065f9480c6d4b4f30db19d9504b2b7777a8d8');
  assert.throws(() => table('a,data,nvs,,16K,\nb,data,nvs,0x9000,16K,\n'), /Line 2 of the partition table: it starts inside of the area before it/);
  assert.throws(() => table('a,data,cheese,,16K,\n'), /the subtype "cheese" is not known/);
});
test('the firmware is told where every area of the flash memory is', () => {
  const areas = partitions(table('nvs,data,nvs,0x9000,0x5000,\napp0,app,ota_0,0x10000,0x140000,\nspiffs,data,spiffs,0x290000,0x160000,\n'));
  assert.deepEqual(areas.map(a => [a.name, a.offset, a.size]), [['nvs', 0x9000, 0x5000], ['app0', 0x10000, 0x140000], ['spiffs', 0x290000, 0x160000]]);
});

// The answers are those of the program ctags for the same text.
test('the functions of a sketch, as arduino-cli wants to know them', () => {
  const sketch = `# 1 "/a b/sketch.ino"
struct P { int a; void inside() { } };
void later(P &p, int b);
static int counted(const char *name, float f[3]) { return 1; }
unsigned long
  twoLines(int a,
           int b) { return 0; }
void __attribute__((section(".iram1.0"))) turned() { }
template <typename T> T bigger(T a, T b) { return a > b ? a : b; }
int withDefault(int a = 3) { return a; }
namespace n { int hidden() { return 1; } }
extern "C" { int cLike(int x) { return x; } }
void P2::method() { if (true) { } }
std::vector<int> list(std::map<int, String> &m) { return {}; }
int values[] = { 1, 2, 3 };
Button button(4, later);
# 1 "/a b/other.ino"
bool other(uint8_t *data /* a comment */, size_t n) { return "{"; } // end
const char *const text() { return ""; }
void lambda(std::function<void(int)> f) { f(1); }
`, tags = asTags(sketch);
  assert.deepEqual(tags.filter(t => t.includes('kind:function')).map(t => { const [name, file, , , line, args, type] = t.split('\t'); return [name, file.slice(5), line.slice(5), args.slice(10), type.slice(11)].join(' | '); }), [
    'counted | sketch.ino | 3 | (const char *name, float f[3]) | int', 'twoLines | sketch.ino | 5 | (int a, int b) | unsigned long', 'turned | sketch.ino | 7 | () | void',
    'bigger | sketch.ino | 8 | (T a, T b) | template T', 'withDefault | sketch.ino | 9 | (int a = 3) | int', 'cLike | sketch.ino | 11 | (int x) | int',
    'list | sketch.ino | 13 | (std::map<int, String> &m) | std::vector', 'other | other.ino | 1 | (uint8_t *data , size_t n) | bool', 'text | other.ino | 2 | () | const char*const',
    'lambda | other.ino | 3 | (std::function<void(int)> f) | void']);
  assert.equal(tags.find(t => t.startsWith('later')), 'later\t/a b/sketch.ino\t/^void later(P &p, int b);$/;"\tkind:prototype\tline:2\tsignature:(P &p, int b)\treturntype:void');
  assert.match(tags.find(t => t.startsWith('other')), /\/\^bool other\(uint8_t \*data \\\/\* a comment \*\\\/, size_t n\)/);
  assert.ok(tags.some(t => t.startsWith('values') && t.includes('kind:variable')) && tags.some(t => t.startsWith('button')));   // they can name a function before it is written
});

test('a crash in simple words', async () => {
  const said = [], reader = new CrashReader({ firmware: '/x', source: '/x', addr2line: '', hint: t => said.push(t) });
  for (const piece of ['Guru Meditation Err', "or: Core  1 panic'ed (IntegerDivideByZero). Exception was unhandled.\r\nCore  1 register dump:\r\n", 'Backtrace: 0x400d1234:0x3ffb1f00 0x400d5678:0x3ffb1f20\r\n\r\nRebooting...\r\n']) reader.read(piece);
  reader.read('\r\nassert failed: xQueueSemaphoreTake queue.c:1709 (( pxQueue ))\r\nRebooting...\r\n');
  await reader.last;
  assert.deepEqual(said, ['The sketch crashed. It divided by zero.', 'The sketch crashed. It used a queue or a semaphore that does not exist. Create it before the first use, and look if there was enough memory for it.']);
  // Over USB, the end of the text is lost when the chip starts again
  for (let i = 0; i < 2; i++) reader.read("Guru Meditation Error: Core  1 panic'ed (IntegerDivideByZero). Exception was unhandled.\n\nBacktrace: 0x42002056:0x3fcebd60\n\nELF file SHA256: f4d905654\n\nRebootiESP-ROM:esp32s3-20210327\nBuild:Mar 27 2021\nrst:0xc (RTC_SW_CPU_RST),boot:0xf (SPI_FAST_FLASH_BOOT)\n");
  reader.read("Guru Meditation Error: Core  1 panic'ed (IntegerDivideByZero).ESP-ROM:esp32s3-20210327\nBuild:Mar 27 2021\nrst:0xc (RTC_SW_CPU_RST),boot:0xf (SPI_FAST_FLASH_BOOT)\n");
  await reader.last;
  assert.deepEqual(said.slice(2), Array(3).fill('The sketch crashed. It divided by zero.'));
});
test('files in the flash: the texts of the system in simple words', () => {
  const folder = mkdtempSync(join(tmpdir(), 'simulator-news-')), say = (code, line) => { const said = []; mkdirSync(join(folder, 'sketch'), { recursive: true }); writeFileSync(join(folder, 'sketch', 'sketch.ino'), code); new CrashReader({ firmware: '/x', source: folder, addr2line: '', hint: t => said.push(t) }).read(`${line}\r\n`); return said.join(' '); };
  try {
    const empty = 'E (55) esp_littlefs: mount failed,  (-84)', nowhere = 'E (677) esp_littlefs: partition "spiffs" could not be found';
    assert.match(say('LittleFS.begin();', empty), /^LittleFS\.begin\(\) found no file system\. A new board needs LittleFS\.begin\(true\) once/); assert.equal(say('if (!LittleFS.begin( true ))', empty), '', 'the sketch formats it now');
    assert.match(say('LittleFS.begin(true);', 'E (55) SPIFFS: mount failed, -10025'), /^SPIFFS\.begin/);
    assert.match(say('LittleFS.begin(true);', nowhere), /^LittleFS needs a partition for it\. Click the board, open "Tools" and choose a Partition Scheme with SPIFFS\./); assert.match(say('', 'E (677) SPIFFS: spiffs partition could not be found'), /^SPIFFS needs a partition/);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
/** A firmware file with a few functions: [name, address, halfwords of code] */
function smallElf(name, functions) {
  const from = functions[0][1], last = functions.at(-1), code = Buffer.alloc(last[1] - from + last[2].length * 2), names = Buffer.from(`\0${functions.map(f => f[0]).join('\0')}\0`), list = Buffer.alloc(16 * (functions.length + 1));
  functions.forEach(([n, at, words], i) => { words.forEach((w, j) => code.writeUInt16LE(w, at - from + 2 * j)); const s = 16 * (i + 1); list.writeUInt32LE(names.indexOf(`\0${n}\0`) + 1, s); list.writeUInt32LE(at, s + 4); list.writeUInt32LE(2 * words.length, s + 8); list[s + 12] = 0x12; list.writeUInt16LE(1, s + 14); });
  const head = Buffer.alloc(84 + 3 * 40), table = 84, parts = [[1, code], [2, list], [3, names]];
  head.writeUInt32BE(0x7f454c46); head[4] = 1;
  for (const [at, v] of [[28, 52], [32, table]]) head.writeUInt32LE(v, at);
  for (const [at, v] of [[42, 32], [44, 1], [46, 40], [48, 3]]) head.writeUInt16LE(v, at);
  [1, head.length, from, from, code.length, code.length].forEach((v, i) => head.writeUInt32LE(v, 52 + 4 * i));
  let offset = head.length;
  parts.forEach(([type, data], i) => { const at = table + 40 * i; head.writeUInt32LE(type, at + 4); head.writeUInt32LE(offset, at + 16); head.writeUInt32LE(data.length, at + 20); head.writeUInt32LE(type === 2 ? 2 : 0, at + 24); offset += data.length; });
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, `${name}.elf`), Buffer.concat([head, ...parts.map(p => p[1])]));
  return join(folder, name);
}
test('a full stack of a task of the package is not a mistake in the sketch', () => {
  assert.match(reasonOf('Debug exception reason: Stack canary watchpoint triggered (ipc1) '), /^The small task "ipc1" of the ESP32 package .* not a mistake in your sketch/);
  assert.match(reasonOf('Debug exception reason: Stack canary watchpoint triggered (loopTask) '), /^The stack of loop\(\) is full/);
  assert.match(reasonOf('Debug exception reason: Stack canary watchpoint triggered (ipc1x) '), /^The stack of the task "ipc1x" is full/);
});

test('who called whom on a chip with a RISC-V core: from the first lines of each function', async () => {
  // addi sp,sp,-16 | sw ra,12(sp) | addi sp,sp,-560 | sw ra,556(sp) | addi sp,sp,16 | ret | something else
  const small = 0x1141, keep = 0xc606, big = [0x0113, 0xdd01], keepBig = [0x2623, 0x2211], back = 0x0141, ret = 0x8082, x = 0x0001;
  const firmware = smallElf('riscv', [
    ['leaf', 0x42000000, [x, x, x, ret]], ['middle', 0x42000010, [small, keep, x, x, back, ret, small, keep, x, x]], ['outer', 0x42000030, [...big, ...keepBig, x, x, x]], ['start', 0x42000040, [x, x]]
  ]), stack = new Map([[0x1000 + 12, 0x4200003c], [0x1010 + 556, 0x42000042]]), word = at => stack.get(at), list = async at => (await callers([`${firmware}.elf`], { sp: 0x1000, word, ...at })).map(a => a.toString(16));
  assert.deepEqual(await list({ pc: 0x42000004, ra: 0x42000018 }), ['42000004', '42000017', '4200003b', '42000041'], 'the first function keeps nothing on the stack: the register has the way back');
  assert.deepEqual(await list({ pc: 0x42000022, ra: 5 }), ['42000022', '4200003b', '42000041'], 'behind the end of another path of the same function');
  assert.deepEqual(await list({ pc: 0x42000010, ra: 0x42000038, sp: 0x1010 }), ['42000010', '42000037', '42000041'], 'at the first instruction');
  assert.deepEqual(await list({ pc: 0, ra: 0x42000018 }), ['0', '42000017', '4200003b', '42000041'], 'a function pointer that is empty');
  assert.deepEqual(await list({ pc: 0x42000018, ra: 5, word: () => undefined }), ['42000018'], 'the piece of the stack is too short');
  // snprintf() of the ESP32-C6 is in its ROM: the way back goes through both files.
  const rom = smallElf('rom', [['inside', 0x40000000, [small, keep, x, x]]]), deep = { pc: 0x40000006, ra: 0, sp: 0x1000, word: at => ({ 0x100c: 0x42000018, 0x101c: 0x4200003c })[at] };
  assert.deepEqual((await callers([`${firmware}.elf`, `${rom}.elf`], deep)).map(a => a.toString(16)), ['40000006', '42000017', '4200003b'], 'from the ROM into the firmware');
  assert.deepEqual((await callers([`${firmware}.elf`], deep)).map(a => a.toString(16)), ['40000006'], 'without the ROM file');

  const said = [], reader = new CrashReader({ firmware, source: '/x', addr2line: '', hint: t => said.push(t) });
  const crash = (first, more = '') => `Guru Meditation Error: Core  0 panic'ed (${first}). \r\n${more}\r\nCore  0 register dump:\r\nMEPC    : 0x42000004  RA      : 0x42000018  SP      : 0x00001000  GP      : 0x4080ca04  \r\n\r\nStack memory:\r\n00001000: 0x00000000 0x00000000 0x00000000 0x4200003c\r\n\r\n\r\nELF file SHA256: 123\r\n\r\nRebooting...\r\n`;
  for (const text of [crash('Store access fault'), crash('Stack protection fault', 'Detected in task "loopTask" at 0x42000020\r\n'), crash('Illegal instruction'), crash('Load address misaligned')]) reader.read(text);
  await reader.last;
  assert.deepEqual(said.map(t => t.replace('The sketch crashed. ', '').split('. ')[0]), ['It used memory that it does not own', 'The stack of loop() is full', 'It went to a place where no program is', 'It used memory that it does not own']);
  // Over USB the restart can cut the text. The emulator sends the stack, too, but only the one of this crash counts.
  const found = [];
  reader.trace = list => found.push(list);
  for (const at of [0x1000, 0x2000]) { reader.more = { at, words: Uint32Array.from({ length: 200 }, (_, i) => stack.get(at + 4 * i) ?? 0) }; reader.read(`${crash('Store access fault').split('  GP')[0]}  G\r\nrst:0xc (RTC_SW_CPU_RST),boot:0xf\r\n`); }
  await reader.last;
  assert.deepEqual(found, [['0x42000004', '0x42000017', '0x4200003b', '0x42000041'], ['0x42000004', '0x42000017']]);
});
test('the line of a crash, on every system', () => {
  assert.deepEqual(places('0x400d1234: useNothing() at /home/name/x/real/sketch/sketch.ino:7\n (inlined by) loop() at /home/name/x/real/sketch/tools.h:21\n0x400d5678: loopTask(void*) at /home/name/cores/esp32/main.cpp:74\n', '/home/name/x/real/sketch'),
    [{ name: 'useNothing()', file: 'sketch.ino', line: 7 }, { name: 'loop()', file: 'tools.h', line: 21 }]);
  assert.deepEqual(places('0x400d1234: loop() at C:\\Users\\a\\x\\real\\sketch/sketch.ino:7\r\n', 'C:\\Users\\a\\x\\real\\sketch'), [{ name: 'loop()', file: 'sketch.ino', line: 7 }]);
});

test('a value from the settings memory of the chip: the newest one counts', () => {
  const flash = new Uint8Array(4 << 20).fill(0xff), v = new DataView(flash.buffer), page = 0x9000;
  let n = 0;
  const entry = (group, type, count, key, put) => { const at = page + 64 + 32 * n; flash.fill(0, at, at + 32 * count); flash.set([group, type, count], at); flash.set(Buffer.from(key), at + 8); put(at + 24); for (let i = 0; i < count; i++, n++) flash[page + 32 + (n >> 2)] &= ~(1 << n % 4 * 2); };
  const text = (group, key, value) => entry(group, 0x42, 2, key, at => { v.setUint16(at, value.length, true); flash.set(Buffer.from(value), at + 8); });
  entry(0, 1, 1, 'other', at => { flash[at] = 1; }); entry(0, 1, 1, 'mine', at => { flash[at] = 2; });
  text(2, 'name', 'old'); text(1, 'name', 'of the other'); text(2, 'name', 'new one');
  flash[page + 32] &= ~0xf0;   // entries 2 and 3, the old value, are deleted
  assert.equal(String(saved(flash, 'mine', 'name')), 'new one'); assert.equal(saved(flash, 'mine', 'nothing'), null); assert.equal(saved(flash, 'nobody', 'name'), null);
});

// The two small programs of the ESP32 package, played by a few lines: the "flash memory" is only a list of files.
const player = `const fs = require('fs'), path = require('path'), a = process.argv.slice(2), at = f => a[a.indexOf(f) + 1], image = a.at(-1), size = +at('-s');
if (a[0] === '--version') process.exit();
const bad = path.join(__dirname, 'bad.txt'); if (fs.existsSync(bad) && fs.readFileSync(bad, 'utf8') === a[0]) process.exit(1);
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
if (a[0] === '-c') { const text = '        littlefs' + JSON.stringify(walk(a[1]).map(f => ['/' + path.relative(a[1], f).split(path.sep).join('/'), fs.readFileSync(f, 'utf8')])); if (text.length > size) { console.error('File system is full.'); process.exit(1); } fs.writeFileSync(image, Buffer.concat([Buffer.from(text), Buffer.alloc(size, 32)]).subarray(0, size)); process.exit(); }
if (a[0] === '-u' && !at('-u').includes('/')) process.exit(1);   // the real ones look for this folder in the present one, also on Windows
const all = fs.readFileSync(image, 'utf8').slice(16), broken = all.startsWith('broken'), files = JSON.parse(all.slice(broken ? 6 : 0));
if (broken) console.log('littlefs/lfs.c:1370:error: Corrupted dir pair at {0x0, 0x1}');
for (const [name, text] of files) if (a[0] === '-l') console.log(text.length + '\\t' + name + '\\tSun Dec 27 17:31:05 2026'); else { const to = path.join(at('-u'), name); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); }`;
/** A board with a small flash memory. sketch(change) is what the sketch does: it changes the list of its files. */
function flashBoard(name, windows = false) {
  let offset = 4096, size = 8192;
  const place = join(folder, name), firmware = join(place, 'sketch'), flash = join(place, 'flash.bin'), tool = join(place, 'tool.cjs'), hints = [], at = path => join(place, 'littlefs', ...path.split('/').map(toDisk));
  mkdirSync(place, { recursive: true });
  const scheme = (at, bytes) => { offset = at; size = bytes; const row = Buffer.alloc(32, 0xff); row.writeUInt16LE(0x50aa, 0); row[2] = 1; row[3] = 0x82; row.writeUInt32LE(offset, 4); row.writeUInt32LE(size, 8); row.fill(0, 12); row.write('spiffs', 12); writeFileSync(`${firmware}.partitions.bin`, row); };
  scheme(offset, size); writeFileSync(tool, player); writeFileSync(flash, Buffer.alloc(32768, 0xff));
  const files = () => new FlashFiles({ flash, firmware, place, use: { kind: 'littlefs', tool: [process.execPath, tool] }, hint: h => hints.push(h), windows });
  const memory = () => JSON.parse(readFileSync(flash).subarray(offset + 16, offset + size).toString()), write = bytes => { const all = readFileSync(flash); all.fill(32, offset, offset + size); bytes.copy(all, offset, 0, size); writeFileSync(flash, all); };
  return { hints, at, files, memory, scheme, place, bad: option => writeFileSync(join(place, 'bad.txt'), option), empty: () => write(Buffer.from('        littlefs[]')), damage: () => write(Buffer.from('        littlefsbroken[]')), put: (path, text) => { mkdirSync(join(at(path), '..'), { recursive: true }); writeFileSync(at(path), text); },
    /** The board starts. Returns true when the flash got the files of the folder. stop: somebody presses Stop before the flash has them. */
    async start({ stop = false } = {}) { const all = files(), images = await all.before(); for (const { offset: o, file, note } of stop ? [] : images) { assert.equal(o, offset); write(readFileSync(file)); writeFileSync(note.file, note.text); } this.now = all; return images.length > 0; },
    sketch(change) { const all = new Map(memory()); change(all); write(Buffer.from(`        littlefs${JSON.stringify([...all])}`)); } };
}
const text = path => existsSync(path) ? readFileSync(path, 'utf8') : null;
test('files in the flash memory: what the sketch writes and what a person changes', async () => {
  const b = flashBoard('files');
  assert.equal(await b.start(), false);   // a new board, and nothing in the folder: the sketch formats its memory
  b.put('config.txt', 'one'); b.put('web/index.html', '<h1>'); b.put('ü.txt', 'letters');
  assert.equal(await b.start(), true);
  assert.deepEqual(b.memory().map(([n]) => n).sort(), ['/config.txt', '/web/index.html', '/ü.txt'].sort());
  assert.equal(await b.start(), false, 'nothing is new');

  // While the board runs, the sketch writes, and somebody adds and deletes files in the page.
  b.sketch(m => { m.set('/log.csv', 'a'); m.set('/config.txt', 'two'); });
  b.put('new.txt', 'from the page'); rmSync(b.at('web/index.html'));
  await b.now.sync();
  assert.equal(readFileSync(b.at('log.csv'), 'utf8'), 'a'); assert.equal(readFileSync(b.at('config.txt'), 'utf8'), 'two');
  assert.equal(readFileSync(b.at('new.txt'), 'utf8'), 'from the page', 'a file from the page stays'); assert.ok(!existsSync(b.at('web/index.html')), 'and one that is deleted there stays deleted');
  b.sketch(m => m.delete('/log.csv'));
  await b.now.sync();
  assert.ok(!existsSync(b.at('log.csv')) && existsSync(b.at('new.txt')));

  assert.equal(await b.start(), true, 'at the next start the board gets both');
  assert.deepEqual(Object.fromEntries(b.memory()), { '/config.txt': 'two', '/new.txt': 'from the page', '/ü.txt': 'letters' });
  // Somebody pressed Stop before the folder had the last change.
  b.sketch(m => m.set('/config.txt', 'three')); b.put('new.txt', 'changed');
  assert.equal(await b.start(), true);
  assert.equal(readFileSync(b.at('config.txt'), 'utf8'), 'three'); assert.equal(new Map(b.memory()).get('/new.txt'), 'changed');
  assert.deepEqual(b.hints, []);
});
test('files in the flash memory: too many, and names that Windows does not know', async () => {
  const b = flashBoard('many');
  b.put('big.bin', 'x'.repeat(9000));
  assert.equal(await b.start(), false);
  assert.match(b.hints[0], /do not fit into the flash memory: it has 8 KB/); assert.ok(existsSync(b.at('big.bin')));
  const w = flashBoard('windows', true);
  w.put('a.txt', 'a'); w.put('12:30.txt', 'time');
  assert.equal(await w.start(), true);
  assert.deepEqual(w.memory().map(([n]) => n), ['/a.txt']); assert.match(w.hints[0], /does not get the file "\/12:30\.txt"/); assert.ok(existsSync(w.at('12:30.txt')), 'it stays in the folder');
  w.sketch(m => { m.set('/08:15.csv', 'data'); m.delete('/a.txt'); });
  await w.now.sync();
  assert.match(w.hints[1], /has a file with the name "\/08:15\.csv"/); assert.ok(existsSync(w.at('a.txt')));
  assert.equal(await w.start(), false, 'and its flash memory stays as it is');
  assert.ok(new Map(w.memory()).has('/08:15.csv'));
  w.sketch(m => { m.set('/0815.csv', m.get('/08:15.csv')); m.delete('/08:15.csv'); });   // many sketches write into a file for the moment, and rename it
  await w.now.sync();
  assert.equal(text(w.at('0815.csv')), 'data', 'the files come as soon as the name is gone'); assert.ok(!existsSync(w.at('a.txt'))); assert.ok(existsSync(w.at('12:30.txt')));
});
test('files in the flash memory: with another Partition Scheme nobody loses a file', async () => {
  const b = flashBoard('scheme');
  b.put('photo.txt', 'p'.repeat(3000)); await b.start(); b.sketch(m => m.set('/log.csv', 'week 1')); await b.now.sync();
  b.scheme(16384, 2048);   // now the files have another place, and there is not enough room for the photo
  assert.equal(await b.start(), false); assert.match(b.hints[0], /do not fit into the flash memory: it has 2 KB/);
  b.empty(); b.sketch(m => m.set('/log.csv', 'new log'));   // the sketch formats its memory
  await b.now.sync();
  for (let i = 0; i < 2; i++) { assert.equal(await b.start(), false); assert.equal(text(b.at('photo.txt')), 'p'.repeat(3000)); }
  b.scheme(4096, 8192);   // and back: there are old files at this place, but the folder is right
  b.put('new.txt', 'from the page'); rmSync(b.at('photo.txt'));
  assert.equal(await b.start(), true);
  assert.equal(new Map(b.memory()).get('/new.txt'), 'from the page'); assert.ok(!new Map(b.memory()).has('/photo.txt'));
});
test('files in the flash memory: Stop in the wrong moment, and the last words of a sketch', async () => {
  const b = flashBoard('stop');
  b.put('config.txt', 'one'); await b.start();
  b.put('config.txt', 'two'); b.put('new.txt', 'new'); await b.start({ stop: true });
  assert.equal(await b.start(), true, 'the flash still needs the files');
  assert.deepEqual(Object.fromEntries(b.memory()), { '/config.txt': 'two', '/new.txt': 'new' }); assert.equal(text(b.at('config.txt')), 'two');
  // The sketch writes in its last moment. After that, only the person changes the folder.
  b.sketch(m => m.set('/config.txt', 'from the sketch')); await b.files().after();
  assert.equal(text(b.at('config.txt')), 'from the sketch');
  b.put('config.txt', 'from the person'); assert.equal(await b.start(), true);
  assert.equal(text(b.at('config.txt')), 'from the person'); assert.equal(new Map(b.memory()).get('/config.txt'), 'from the person');
});
test('files in the flash memory: when something goes wrong, no file is lost', async () => {
  const b = flashBoard('wrong'), both = { '/config.txt': 'one', '/log.csv': 'data' };
  b.put('config.txt', 'one'); await b.start(); b.sketch(m => m.set('/log.csv', 'data'));
  for (const option of ['-l', '-u']) {   // the helper program fails one time, for example because a virus scanner stops it
    b.bad(option); await assert.rejects(b.start(), /mklittlefs .* gave no answer/); await b.files().sync().catch(() => {});
    assert.deepEqual(Object.fromEntries(b.memory()), both); assert.equal(text(b.at('config.txt')), 'one');
  }
  b.bad(''); await b.start(); assert.equal(text(b.at('log.csv')), 'data');
  b.put('new.txt', 'new'); b.bad('-c'); await assert.rejects(b.start(), /gave no answer/); assert.deepEqual(Object.fromEntries(b.memory()), both); b.bad('');
  // A file that nobody can read now is not a deleted file.
  const sick = b.files(), at = sick.at; sick.at = path => path === '/config.txt' ? b.place : at.call(sick, path);
  await assert.rejects(sick.before()); assert.deepEqual(Object.fromEntries(b.memory()), both);
  assert.equal(await b.start(), true); assert.deepEqual(Object.fromEntries(b.memory()), { ...both, '/new.txt': 'new' });
  // A sketch cut a name in the middle of a letter. The tools cannot give us this file, and so they also hide what comes after it.
  b.sketch(m => { m.set('/M\ufffd', 'x'); m.delete('/config.txt'); }); await b.now.sync();
  assert.match(b.hints.at(-1), /this computer cannot copy such a name/); assert.equal(text(b.at('config.txt')), 'one'); assert.equal(await b.start(), false);
  // The memory is damaged: the folder still has everything.
  b.damage(); assert.equal(await b.start(), true); assert.match(b.hints.at(-1), /could not read its files any more/);
  assert.deepEqual(Object.fromEntries(b.memory()), { ...both, '/new.txt': 'new' });
});

test('a memory card: a file that cannot be written now is written later', () => {
  const place = join(folder, 'busy'), other = join(folder, 'busy-new'), hints = [];
  mkdirSync(place); mkdirSync(other);
  for (const [n, text] of [['a.txt', 'old'], ['b.txt', 'old'], ['c.txt', 'old']]) writeFileSync(join(place, n), text);
  for (const [n, text] of [['a.txt', 'new'], ['b.txt', 'new']]) writeFileSync(join(other, n), text);
  const card = new Disk(place, 4, h => hints.push(h)), next = new Disk(other, 4);
  rmSync(join(place, 'a.txt')); mkdirSync(join(place, 'a.txt')); writeFileSync(join(place, 'a.txt', 'x'), 'x');   // so nobody can write a file with this name
  for (const n of card.blocks.keys()) card.write(n, next.read(n));
  for (const [n, block] of next.blocks) card.write(n, block);
  assert.equal(card.save(), false);
  assert.match(hints[0], /cannot write "\/a\.txt" of the memory card/); assert.equal(readFileSync(join(place, 'b.txt'), 'utf8'), 'new'); assert.ok(existsSync(join(place, 'c.txt')), 'nothing is deleted before everything else is safe');
  rmSync(join(place, 'a.txt'), { recursive: true });
  assert.equal(card.save(), true);
  assert.equal(readFileSync(join(place, 'a.txt'), 'utf8'), 'new'); assert.deepEqual(readdirSync(place).sort(), ['a.txt', 'b.txt']);
});
/** The memory card gets the state that it has when a sketch has made these files. */
function rewrite(card, files) {
  const other = mkdtempSync(join(folder, 'wanted-'));
  for (const [name, text] of Object.entries(files)) { mkdirSync(join(other, name, '..'), { recursive: true }); writeFileSync(join(other, name), text); }
  const wanted = new Disk(other, 4);
  for (const n of new Set([...card.blocks.keys(), ...wanted.blocks.keys()])) if (!card.read(n).equals(wanted.read(n))) card.write(n, wanted.read(n));
}
const list = (dir, path = '') => Object.fromEntries(readdirSync(join(dir, path), { withFileTypes: true }).flatMap(e => e.isDirectory() ? Object.entries(list(dir, `${path}${e.name}/`)) : [[`${path}${e.name}`, readFileSync(join(dir, path, e.name), 'utf8')]]));
test('a memory card that starts again, or that somebody takes out, keeps what is not in the folder yet', () => {
  const place = join(folder, 'again'), MS = 240000; mkdirSync(place); writeFileSync(join(place, 'log.csv'), 'line 1\n');
  const card = new Card(place, 4, () => {}); card.run(0, 0);
  rewrite(card.disk, { 'log.csv': 'line 1\nline 2\n' }); card.wrote = true;
  rmSync(join(place, 'log.csv')); mkdirSync(join(place, 'log.csv')); writeFileSync(join(place, 'log.csv', 'x'), 'x');   // so nobody can write this file
  let now = 1000 * MS; card.tick(now); card.tick(now += 20 * MS); for (let i = 0; i < 9; i++) card.run(0, 0);
  rmSync(join(place, 'log.csv'), { recursive: true });
  for (let i = 0; i < 30; i++) card.tick(now += 100 * MS);
  assert.deepEqual(list(place), { 'log.csv': 'line 1\nline 2\n' });
  writeFileSync(join(place, 'new.txt'), 'from the person'); card.run(0, 0);
  assert.ok(card.disk.known.has('/new.txt'), 'now everything is safe, and the card can be read again');
});
test('a memory card: files of the person stay, and an old log file only goes when the new one is there', () => {
  const place = join(folder, 'person'); mkdirSync(join(place, 'day1'), { recursive: true });
  for (const [name, text] of [['log.csv', 'this week'], ['log.old', 'last week'], ['day1/data.csv', '1,2']]) writeFileSync(join(place, name), text);
  const card = new Disk(place, 4);
  writeFileSync(join(place, 'day1', 'my notes.txt'), 'from the person');
  rmSync(join(place, 'log.old')); mkdirSync(join(place, 'log.old')); writeFileSync(join(place, 'log.old', 'x'), 'x');
  rewrite(card, { 'log.old': 'this week', 'day2/data.csv': '1,2' });   // the sketch gave log.csv the name log.old, and day1 the name day2
  assert.equal(card.save(), false); assert.equal(list(place)['log.csv'], 'this week', 'the only place with these lines');
  rmSync(join(place, 'log.old'), { recursive: true });
  assert.equal(card.save(), true);
  assert.deepEqual(list(place), { 'day1/my notes.txt': 'from the person', 'day2/data.csv': '1,2', 'log.old': 'this week' });
  rewrite(card, { 'log.old': 'this week', 'day2': 'now a file' }); assert.equal(card.save(), true); assert.equal(list(place).day2, 'now a file');
  rewrite(card, { 'LOG.OLD': 'this week', 'day2/x.txt': 'and a folder again' }); assert.equal(card.save(), true);
  assert.deepEqual(Object.values(list(place)).sort(), ['and a folder again', 'from the person', 'this week']);   // some computers see no difference between log.old and LOG.OLD
});
// Windows has no chmod, and what stops a program there depends on the terminal it was started from. So the error is played, and with chmod it is real, too.
for (const way of ['played', ...(process.platform === 'win32' || process.getuid() === 0 ? [] : ['real'])]) test(`a memory card: a file that this computer cannot read is never replaced (${way})`, () => {
  const place = join(folder, `closed-${way}`), hints = [], file = join(place, 'log.csv'), read = fs.readFileSync; mkdirSync(place); writeFileSync(file, 'a year of data');
  const close = shut => { if (way === 'real') return chmodSync(file, shut ? 0 : 0o644); fs.readFileSync = shut ? (path, ...how) => { if (path === file) throw Object.assign(new Error('another program uses it'), { code: 'EBUSY' }); return read(path, ...how); } : read; syncBuiltinESMExports(); };
  close(true);
  try {
    assert.throws(() => readFileSync(file));
    const card = new Disk(place, 4, h => hints.push(h));
    rewrite(card, { 'LOG.csv': 'first line' }); assert.equal(card.save(), true);
  } finally { close(false); }
  assert.deepEqual(list(place), { 'log.csv': 'a year of data', 'log.csv.card': 'first line' }); assert.match(hints[0], /cannot read "\/log\.csv"/); assert.match(hints[1], /is in "\/log\.csv\.card"/);
});
test('a memory card: a folder becomes a disk, and a disk becomes a folder', () => {
  const from = join(folder, 'card'), to = join(folder, 'copy'), big = Buffer.alloc(100001, 'numbers 12345 '), files = { 'LOG.TXT': 'short', 'a long name with ä and 学.csv': 'time,value\n', 'empty.txt': '', 'photos/2026/day one.bin': big }, place = (dir, name) => join(dir, ...name.split('/').map(toDisk));
  for (const [name, text] of Object.entries(files)) { mkdirSync(join(place(from, name), '..'), { recursive: true }); writeFileSync(place(from, name), text); }
  mkdirSync(to); writeFileSync(join(to, 'old.txt'), 'goes away');
  const card = new Disk(from, 4), copy = new Disk(to, 4);
  assert.ok([...card.blocks.keys()].every(n => n < card.size));
  for (const n of copy.blocks.keys()) copy.write(n, card.read(n));
  for (const [n, block] of card.blocks) copy.write(n, block);   // as if a sketch had written all of it
  copy.save();
  assert.deepEqual(readdirSync(to).sort(), readdirSync(from).sort());
  for (const [name, text] of Object.entries(files)) assert.deepEqual(readFileSync(place(to, name)), Buffer.from(text), name);
});

// The numbers are the examples of the Bluetooth Core Specification, volume 3 part H, 2.2.3 and 2.2.4. In the air the last byte comes first.
test('the phone pairs with a board as the specification says', () => {
  const air = hex => Buffer.from(hex, 'hex').reverse(), p = new Pairing({ peer: { type: 1, address: air('a1a2a3a4a5a6') }, bluetooth: { own: air('b1b2b3b4b5b6') } });
  p.request = air('07071000000101'); p.response = air('05000800000302');
  assert.deepEqual(p.proof(air('5783d52156ad6f0e6388274ec6702ee0')), air('1e1e3fef878988ead2a74dc5bef13b86'));
  assert.deepEqual(encrypt(Buffer.alloc(16), air('112233445566778899aabbccddeeff00')), air('9a1fe1f0e8b0f49b5b4216ae796da062'));
});

test('a sketch that is too big: the message says what to do', () => {
  const said = 'Sketch uses 1772511 bytes (135%) of program storage space. Maximum is 1310720 bytes.\nGlobal variables use 64216 bytes (19%) of dynamic memory, leaving 263464 bytes for local variables. Maximum is 327680 bytes.\n';
  assert.match(tooBig('', said), /it has 1\.69 MB, and there is room for 1\.25 MB\. .*choose "Huge APP/);
  assert.match(tooBig('', said.replace('1310720', '1700000'), Object.keys(schemesOf(boardOf())).at(-1)), /Use fewer libraries/);
  assert.equal(tooBig('', said.replace('1772511', '290000')), '');
  assert.match(tooBig("ld: region `dram0_0_seg' overflowed by 297616 bytes", ''), /variables .* need 297616 bytes more memory/);
  assert.match(tooBig("ld: region `iram0_0_seg' overflowed by 512 bytes", ''), /IRAM_ATTR/);
});

test('keys without an include line, as in Arduino Cloud', () => {
  const keys = '#define SECRET_SSID "a"\n', at = join(folder, 'written'), way = text => withKeys({ 'sketch.ino': text, 'arduino_secrets.h': keys }, at), main = JSON.stringify(join(at, 'sketch.ino'));
  const none = { 'sketch.ino': 'void setup() {}\n', 'arduino_secrets.h': keys }, there = { 'sketch.ino': '#include "arduino_secrets.h"\nchar s[] = SECRET_SSID;\n', 'arduino_secrets.h': keys };
  assert.equal(withKeys(none, at), none); assert.equal(withKeys(there, at), there);
  // The main file keeps its lines: arduino-cli counts them.
  for (const [text, first, rest] of [['// one\nchar s[] = SECRET_SSID;\n', '// one', '\nchar s[] = SECRET_SSID;\n'], ['/* one\n   two */\n\nchar s[] = SECRET_SSID;\n', '/* one\n   two */', '\n\n\nchar s[] = SECRET_SSID;\n'],
    ['#include <WiFi.h>  // "/*"\nchar s[] = SECRET_SSID;\n', '#include <WiFi.h>  // "/*"', '\nchar s[] = SECRET_SSID;\n'], ['#define A 1 \\\n  + 2\nchar s[] = SECRET_SSID;\n', '#define A 1 \\\n  + 2', '\n\nchar s[] = SECRET_SSID;\n']]) {
    const out = way(text);
    assert.equal(out['sketch.ino'], `#include "with_arduino_secrets.h"${rest}`);
    assert.equal(out['with_arduino_secrets.h'], `#include "arduino_secrets.h"\n#line 1 ${main}\n${first}\n`);
  }
  // What belongs together stays together: a block from #if to #endif, and a string of many lines.
  for (const block of ['#ifdef ESP32\n#include <WiFi.h>\n#else\n#if 1\n#include <ESP8266WiFi.h>\n#endif\n#endif', '#if defined(ESP32) // "\r\n  # include <WiFi.h>\r\n#endif\r', 'const char page[] = R"x(<b>\n#if /* " )"\n)x";', '/* never closed\n one\n two'])
    assert.equal(way(`${block}\nchar s[] = SECRET_SSID;\n`)['with_arduino_secrets.h'].split('\n').slice(2).join('\n'), block.startsWith('/*') ? `${block}\nchar s[] = SECRET_SSID;\n\n` : `${block}\n`);
  const cloud = withKeys({ 'sketch.ino': '#include "thingProperties.h"\n', 'thingProperties.h': 'const char S[] = SECRET_SSID;\n', 'arduino_secrets.h': keys }, at);
  assert.equal(cloud['sketch.ino'], '#include "thingProperties.h"\n'); assert.equal(cloud['thingProperties.h'], `#include "arduino_secrets.h"\n#line 1 ${JSON.stringify(join(at, 'thingProperties.h'))}\nconst char S[] = SECRET_SSID;\n`);
  assert.equal(cloud['arduino_secrets.h'], `${keys}\n#pragma once\n`);
});

test('a folder with a comma in its name stays one folder for arduino-cli', () => {
  assert.equal(inList('/home/name/libraries'), '/home/name/libraries'); assert.equal(inList('/home/name/A, B/libraries'), '"/home/name/A, B/libraries"');
});
