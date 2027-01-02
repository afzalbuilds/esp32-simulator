// Compiles a sketch for this computer. Object files are kept in .cache, so only the first build is slow.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardOf } from '../parts/boards/index.mjs';
import { definesOf, macrosOf, tableOf } from './boards.mjs';
import { explainAll, explainHeader, knownTroubles } from './explain.mjs';
import { launch } from './launch.mjs';
import { lock } from './lock.mjs';
import { queue, stopped, teller } from './queue.mjs';
import { toCpp } from './sketch.mjs';

export const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
/** Everything that belongs to the user: projects, keys, libraries, and what is built. In a container that is a folder of its own. */
export const home = resolve(process.env.SIMULATOR_DATA || root);
const runtime = join(root, 'runtime');
/** What the compiler made. It may be deleted at any time. In a container it is not in the folder of the user. */
export const cache = process.env.SIMULATOR_CACHE || join(home, '.cache');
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
const defines = ['-funsigned-char', '-DARDUINO=10607',   // both as on the board: a plain char has no minus there
  '-DESP32', '-DARDUINO_ARCH_ESP32', '-DESP_ARDUINO_VERSION_MAJOR=3', '-DESP32_SIMULATOR',
  ...(windows ? ['-D_POSIX_THREAD_SAFE_FUNCTIONS=200112L', '-D_USE_MATH_DEFINES'] : [])];   // localtime_r() and M_PI
// The runtime is the same for all boards, see runtime/src/board.h. It gets no pin names, so that nobody uses the pins of one board in it. Only SD.h needs one.
const forRuntime = ['-DARDUINO_ESP32_DEV', '-DARDUINO_BOARD="ESP32_DEV"', '-DSIM_PIN_NAMES=SS=0', '-DSIM_CORE'];
/** For people who have none. */
export const noCompiler = `The C++ compiler is missing. Install it with:\n\n  ${{ darwin: 'xcode-select --install', win32: 'winget install -e --id MartinStorsjo.LLVM-MinGW.UCRT' }[process.platform] || 'sudo apt install g++'}\n\nThen close this terminal, open a new one, and start the simulator again.`;
// Which library has which header, for a helpful message when it is missing.
export const knownHeaders = Object.fromEntries(Object.entries({
  'DHT sensor library': 'DHT', 'Adafruit Unified Sensor': 'Adafruit_Sensor', ArduinoIoTCloud: 'ArduinoIoTCloud', Arduino_ConnectionHandler: 'Arduino_ConnectionHandler', ArduinoMqttClient: 'ArduinoMqttClient', PubSubClient: 'PubSubClient',
  Arduino_DebugUtils: 'Arduino_DebugUtils', ArduinoHttpClient: 'ArduinoHttpClient URLParser', Arduino_CloudUtils: 'Arduino_TinyCBOR Arduino_CBOR Arduino_SHA256 Arduino_TimedAttempt Arduino_Lzss Arduino_CRC32',
  'Adafruit SSD1306': 'Adafruit_SSD1306', 'Adafruit SH110X': 'Adafruit_SH110X', 'Adafruit GFX Library': 'Adafruit_GFX', 'Adafruit BusIO': 'Adafruit_I2CDevice Adafruit_SPIDevice', 'Adafruit ILI9341': 'Adafruit_ILI9341', 'Adafruit ST7735 and ST7789 Library': 'Adafruit_ST7735 Adafruit_ST7789 Adafruit_ST77xx',
  'Adafruit NeoPixel': 'Adafruit_NeoPixel', 'Adafruit BME280 Library': 'Adafruit_BME280', 'Adafruit BMP280 Library': 'Adafruit_BMP280', 'Adafruit BMP085 Library': 'Adafruit_BMP085', 'Adafruit BME680 Library': 'Adafruit_BME680', 'Adafruit AHTX0': 'Adafruit_AHTX0', 'Adafruit SHT31 Library': 'Adafruit_SHT31', 'Adafruit INA219': 'Adafruit_INA219', 'Adafruit APDS9960 Library': 'Adafruit_APDS9960', 'SparkFun MAX3010x Pulse and Proximity Sensor Library': 'MAX30105 heartRate spo2_algorithm', Adafruit_VL53L0X: 'Adafruit_VL53L0X', 'MAX6675 library': 'max6675', XPT2046_Touchscreen: 'XPT2046_Touchscreen', 'Adafruit MPU6050': 'Adafruit_MPU6050', 'LiquidCrystal I2C': 'LiquidCrystal_I2C', LiquidCrystal_PCF8574: 'LiquidCrystal_PCF8574', LiquidCrystal: 'LiquidCrystal', U8g2: 'U8g2lib U8x8lib',
  ESP32Servo: 'ESP32Servo', Servo: 'Servo', Stepper: 'Stepper', AccelStepper: 'AccelStepper', Keypad: 'Keypad', OneWire: 'OneWire', DallasTemperature: 'DallasTemperature', RTClib: 'RTClib', MFRC522: 'MFRC522', LoRa: 'LoRa', 'HX711 Arduino Library': 'HX711', ModbusMaster: 'ModbusMaster', TM1637: 'TM1637Display', MD_MAX72XX: 'MD_MAX72xx', MD_Parola: 'MD_Parola',
  LedControl: 'LedControl', BH1750: 'BH1750', TinyGPSPlus: 'TinyGPSPlus TinyGPS++', IRremote: 'IRremote IRremote.hpp', ArduinoJson: 'ArduinoJson', Arduino_JSON: 'Arduino_JSON', WiFiManager: 'WiFiManager', FastLED: 'FastLED', 'ESP Async WebServer': 'ESPAsyncWebServer', 'Async TCP': 'AsyncTCP', Bounce2: 'Bounce2', NTPClient: 'NTPClient', MQTT: 'MQTT', WebSockets: 'WebSocketsClient WebSocketsServer',
  TFT_eSPI: 'TFT_eSPI', 'ESP8266 and ESP32 OLED driver for SSD1306 displays': 'SSD1306Wire SH1106Wire', MPU6050: 'MPU6050 I2Cdev', MPU6050_light: 'MPU6050_light', NewPing: 'NewPing', 'DHT sensor library for ESPx': 'DHTesp', 'Adafruit ADS1X15': 'Adafruit_ADS1X15',
  'Adafruit PWM Servo Driver Library': 'Adafruit_PWMServoDriver', DFRobotDFPlayerMini: 'DFRobotDFPlayerMini', IRremoteESP8266: 'IRremoteESP8266 IRrecv IRsend IRutils', ESP32Encoder: 'ESP32Encoder', RotaryEncoder: 'RotaryEncoder', 'Ai Esp32 Rotary Encoder': 'AiEsp32RotaryEncoder',
  OneButton: 'OneButton', ezButton: 'ezButton', TaskScheduler: 'TaskScheduler', Time: 'TimeLib', Blynk: 'BlynkSimpleEsp32', ThingSpeak: 'ThingSpeak', UniversalTelegramBot: 'UniversalTelegramBot', FirebaseClient: 'FirebaseClient', ArduinoWebsockets: 'ArduinoWebsockets'
}).flatMap(([name, headers]) => headers.split(' ').map(h => [h.endsWith('.hpp') ? h : `${h}.h`, name])));
/** Headers of the ESP32 that are not in this simulator. */
const notYet = /^(esp_|driver\/|hal\/|soc\/|rom\/|lwip\/|mbedtls\/|freertos\/|BLEHID|BLEBeacon|BLEEddystone|USB|ETH|PPP|SD_MMC|Matter|Zigbee|OpenThread|ESP32_NOW|WiFiProv|SimpleBLE|NetBIOS|ESP_SR)/;
const isSource = f => /\.(cpp|cc|cxx|c)$/.test(f);
const hash = (...parts) => createHash('sha1').update(parts.join('\0')).digest('hex').slice(0, 20);
/** In place of something that nobody knows. It is never the same, so the compiler has to work. */
const never = () => `? ${Math.random()}`;
// A newer version of the simulator can build in another way, or say other things. Then an older program is not right any more.
const ourselves = Promise.all(['build.mjs', 'boards.mjs', 'explain.mjs', 'sketch.mjs', '../parts/boards/index.mjs'].map(f => readFile(new URL(f, import.meta.url), 'utf8')));
/** Folders and settings that the compiler also takes from outside. */
const outside = () => ['CPATH', 'C_INCLUDE_PATH', 'CPLUS_INCLUDE_PATH', 'LIBRARY_PATH', 'SDKROOT', 'MACOSX_DEPLOYMENT_TARGET'].map(name => process.env[name]);

/** How often the compiler was started, and what for. The tests look at it. */
export const starts = { headers: 0, compile: 0, link: 0 };
/** Starts the compiler in the next free place of the queue, see queue.mjs. work: { turn, signal } of this build. Nobody wants the build any more? Then it throws stopped(). */
async function run(work, file, args) {
  const r = await work.turn.run(() => { starts[args.includes('-M') ? 'headers' : args.includes('-c') ? 'compile' : 'link']++; return launch(file, args, { timeout: 300000, signal: work.signal, env: { ...process.env, LC_ALL: 'C' } }); }, work.signal);
  if (r.stopped) throw stopped();
  if (r.late) r.stderr += '\nThe compiler needed more than 5 minutes for this file, so it was stopped. It is faster when you close other programs.';
  return { ...r, stdout: r.stdout.replaceAll('\r', ''), stderr: r.stderr.replaceAll('\r', '') };
}

/** The content of a file as a number. The time of a file would not be enough: a container and a new copy from git have other times. A file that is only some seconds old is read every time: on some disks, two changes can have the same time. */
const stamps = new Map();
async function stamp(file) {
  const { mtimeMs, size } = await stat(file), known = stamps.get(file);
  if (known?.mtimeMs === mtimeMs && known.size === size) return known.value;
  const value = createHash('sha1').update(await readFile(file)).digest('hex');
  if (Date.now() - mtimeMs > 3000) stamps.set(file, { mtimeMs, size, value });
  return value;
}

/** For developers: "npm test -- --memory" and "--threads". The program then looks for its own mistakes, see CONTRIBUTING.md. */
const selfCheck = library => ({ memory: [library ? '-fsanitize=address' : '-fsanitize=address,undefined'], threads: ['-fsanitize=thread'] }[process.env.SIMULATOR_CHECK] || []).flatMap(f => [f, '-g', '-fno-omit-frame-pointer']);
/** Like Promise.all(), but when one fails, the others come to their end, too. So after a Stop, no compiler of this build works any more. */
const every = async list => { try { return await Promise.all(list); } catch (e) { await Promise.allSettled(list); throw e; } };
// Two sketches can need the same file of a library at the same time. Then it is compiled once, and the other one waits for it. It ends only when none of them wants it any more.
const compiling = new Map();
function compileOnce(object, signal, start) {
  let c = compiling.get(object);
  if (!c) {
    const end = new AbortController(), leave = () => { if (compiling.get(object) === c) compiling.delete(object); };
    c = { wanted: 0, end: () => { leave(); end.abort(); } };
    c.done = start(end.signal).finally(leave); c.done.catch(() => {});
    compiling.set(object, c);
  }
  c.wanted++;
  return new Promise((done, no) => {
    const give = () => { if (--c.wanted) return no(stopped()); c.end(); c.done.catch(() => {}).then(() => no(stopped())); };   // the last one waits until the compiler is gone
    if (signal?.aborted) return give();
    signal?.addEventListener('abort', give, { once: true });
    c.done.then(done, no).finally(() => signal?.removeEventListener('abort', give));
  });
}
async function compile(work, object, tool, args, unchanged) {
  const file = `${object}.${randomUUID().slice(0, 8)}.part`;   // it gets its name when it is complete. Another build, or another program, could take a half one for a good one
  const r = await run(work, tool, [...args, '-o', slash(file)]).catch(async e => { await rm(file, { force: true }).catch(() => {}); throw e; });
  // Somebody changed a library while the compiler read it. Then the file must not keep this name: it belongs to the older text.
  if (r.ok && !await unchanged()) { const newer = object.replace(/\.o$/, '-newer.o'); await rename(file, newer); return { ...r, object: newer }; }
  // The warnings are kept too, so that a second start of the same sketch shows them again.
  if (r.ok && r.stderr.trim()) await writeFile(`${object}.txt`, r.stderr);
  if (r.ok) await rename(file, object); else await rm(file, { force: true }).catch(() => {});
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
  return [...new Set([join(home, 'libraries'), join(root, 'libraries'), ...(process.env.ARDUINO_LIBRARIES || '').split(delimiter), ide && join(ide, 'libraries'), join(homedir(), 'Documents/Arduino/libraries'),
    process.env.OneDrive && join(process.env.OneDrive, 'Documents/Arduino/libraries'), join(homedir(), 'Arduino/libraries')])].filter(f => f && existsSync(f));
}
export async function allLibraries() {
  const list = [], names = new Set();
  for (const folder of libraryFolders()) for (const e of await readdir(folder, { withFileTypes: true })) {
    if (e.name.startsWith('.') || !(e.isDirectory() || e.isSymbolicLink())) continue;
    const dir = join(folder, e.name), info = await readFile(join(dir, 'library.properties'), 'utf8').catch(() => '');
    const name = /^name=(.*)$/m.exec(info)?.[1].trim() || e.name;
    if (names.has(name)) continue;
    names.add(name);
    const src = existsSync(join(dir, 'src')) ? join(dir, 'src') : dir, flat = src === dir;
    const headers = (await readdir(src).catch(() => [])).filter(f => /\.(h|hpp)$/.test(f));
    const line = key => new RegExp(`^${key}=(.*)$`, 'm').exec(info)?.[1].trim() || '';
    list.push({ name, dir, src, flat, headers, version: line('version'), about: line('sentence') });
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
// Pointers have 32 bits on the board, so many people write (int)parameter in their tasks. Here pointers have 64 bits, and the compilers call that a
// mistake. Clang accepts it with the first of these flags, and nothing else of that flag. GCC becomes less strict about more things: see readErrors().
const pointers = compiler?.clang ? ['-fms-extensions', '-Werror=microsoft', '-Wno-pointer-to-int-cast', '-Wno-void-pointer-to-int-cast'] : ['-fpermissive'];
// Mistakes that stop a real board must also stop the sketch here: a call or an access through a pointer to nothing, which a compiler otherwise
// leaves out, and a division by zero, which an ARM computer answers with 0.
const careful = ['-fno-delete-null-pointer-checks', ...(process.arch === 'arm64' ? ['-fsanitize=integer-divide-by-zero', compiler?.clang ? '-fsanitize-trap=integer-divide-by-zero' : '-fsanitize-undefined-trap-on-error'] : [])];
const flags = file => extname(file) === '.c' ? ['-std=gnu11'] : ['-std=gnu++17', ...(compiler.clang ? ['-Wc++11-narrowing', '-Wno-error=c++11-narrowing'] : []), ...pointers, '-include', slash(join(runtime, 'include', 'board_strings.h'))];
const program = file => extname(file) === '.c' ? compiler.cc : compiler.cxx;
/** Reads the list that the compiler makes for "make". */
const listOf = text => text.replace(/\\\n/g, ' ').replace(/^[^:]*:/, '').split(/(?<!\\)\s+/).map(h => h.replace(/\\([ #:])/g, '$1').replaceAll('$$', '$')).filter(Boolean);
/** Headers that the compiler did not find are in this list without a folder. */
export const missingHeaders = text => listOf(text).filter(h => !isAbsolute(h) && !/^[A-Za-z]:\//.test(h));
/**
 * Asks the compiler which headers a file really needs. Headers behind #if for other boards are not in the answer. It must be -M, because with -MM the GCC of Linux leaves out a missing <Header.h>.
 * reads: all files that it read for this, without those of the runtime. A file of the sketch has only its name, because every window has its own copy. near: says which other ones count.
 * When the compiler did not come to its end, there is a "?" in the list: nobody knows the rest.
 */
async function headersOf(work, file, more, sketch, near) {
  const r = await run(work, program(file), [...flags(file), ...more, '-w', '-M', '-MG', slash(file)]), own = h => slash(dirname(h)) === slash(sketch), found = listOf(r.stdout).map(slash).filter(h => isAbsolute(h) && !h.startsWith(slash(join(runtime, '/'))));
  return { missing: missingHeaders(r.stdout), reads: [...found.filter(h => own(h) || near(h)).map(h => own(h) ? basename(h) : h), ...(r.ok ? [] : ['?'])] };
}
/**
 * What the compiler said about the files of libraries, so that it is not asked again at every start. name: for these flags, this board and these libraries.
 * An answer counts only as long as every file that the compiler read for it is the same. Returns { file: { missing, reads } } as a Map, see headersOf().
 */
async function oldAnswers(name, stampOf) {
  for (const place of [cache, join(root, '.cache')]) try {   // the container brings the usual ones
    const { files, answers } = JSON.parse(await readFile(join(place, 'headers', name), 'utf8')), same = await Promise.all(files.map(async ([f, stamp]) => await stampOf(f) === stamp)), now = new Date();
    await utimes(join(place, 'headers', name), now, now).catch(() => {});   // somebody still needs it, see tidy() in http.mjs
    return new Map(answers.filter(([, , reads]) => reads.every(i => same[i])).map(([f, missing, reads]) => [f, { missing, reads: reads.map(i => files[i][0]) }]));
  } catch { /* nobody asked before */ }
  return new Map();
}
async function keepAnswers(name, answers, stampOf) {
  const files = [...new Set([...answers.values()].flatMap(a => a.reads))], number = new Map(files.map((f, i) => [f, i])), target = join(cache, 'headers', name), part = `${target}.${process.pid}.${Math.random().toString(36).slice(2)}`;
  const text = JSON.stringify({ files: await Promise.all(files.map(async f => [f, await stampOf(f)])), answers: [...answers].map(([f, a]) => [f, a.missing, a.reads.map(r => number.get(r))]) });
  // Another window can read it at this moment, and Windows does not replace such a file. Then the compiler is asked once more.
  try { await mkdir(dirname(target), { recursive: true }); await writeFile(part, text); await rename(part, target); } catch { await rm(part, { force: true }).catch(() => {}); }
}
/**
 * Which headers are missing, and the first file that wants each of them. ask(file) gives the list of one file. The answers come in by chance, but they
 * are read in the order of the files: the libraries get their order from this, and with another order all their files would be compiled again.
 */
export async function missingIn(files, ask) {
  const lists = await every(files.map(ask)), missing = new Map();
  lists.forEach((list, i) => { for (const h of list) if (!missing.has(h)) missing.set(h, files[i]); });
  return missing;
}

/**
 * files: { name: text }. options: the settings of the board, for example { model: "XIAO ESP32C3" }, see parts/board.mjs. Returns { ok, binary, errors, warnings, libraries, seconds }.
 * same: nothing is different from the last time, so the program is ready, and the compiler was not needed.
 * report(step, file, waits): what it does now. waits: it stands still, because another "build" or another "program" has to finish first. With '' it goes on.
 * options.signal: nobody wants the program any more, for example after Stop. Then the compilers end at once, and the answer is { ok: false, cancelled: true }. Everything that was finished stays.
 */
export async function build(files, dir, report = () => {}, { signal, ...options } = {}) {
  const began = Date.now(), waits = teller(why => report(undefined, '', why)), turn = queue.join({ signal, waits: on => waits(on ? 'build' : '') });
  let mine;
  try {
    // After "Stop" and "Start" the first build may still be there for a moment. Two of them in one folder would disturb each other, and the program could be the one of the older sketch.
    mine = await lock(join(dir, '.lock'), { signal, waits }); waits('');
    return await make(files, dir, report, options, { turn, signal });
  } catch (e) { if (!e.stopped) throw e; return { ok: false, cancelled: true, errors: [], libraries: [], seconds: (Date.now() - began) / 1000 }; } finally { waits(''); await mine?.free(); }
}
async function make(files, dir, report, options, work) {
  const began = Date.now(), done = r => ({ seconds: (Date.now() - began) / 1000, errors: [], libraries: [], ...r });
  const board = boardOf({ props: options }), table = tableOf(board, options.scheme), tableFile = join(cache, 'boards', `board-${hash(table)}.cpp`), macros = macrosOf(), macrosFile = join(cache, 'boards', `numbers-${hash(macros)}.h`), words = definesOf(board, slash(macrosFile));
  for (const folder of [join(dir, 'src'), join(cache, 'obj'), join(cache, 'boards')]) await mkdir(folder, { recursive: true });
  if (!existsSync(tableFile)) await writeFile(tableFile, table);
  if (board.numbers && !existsSync(macrosFile)) await writeFile(macrosFile, macros);
  for (const name of Object.keys(files)) if (!/^[\w.-]+$/.test(name) || name.startsWith('.')) return done({ ok: false, errors: [{ file: name, line: 0, text: 'A file name can only have letters, numbers, dot, - and _.' }] });
  const inos = Object.keys(files).filter(f => f.endsWith('.ino'));
  if (!inos.length) return done({ ok: false, errors: [{ file: '', line: 0, text: 'The project has no .ino file.' }] });
  const mine = [], sketch = join(dir, 'src'), nameOf = name => name.endsWith('.ino') ? `${name}.cpp` : name, names = Object.keys(files).map(nameOf);
  for (const f of await readdir(sketch)) if (!names.includes(f)) await rm(join(sketch, f), { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });   // the project had this file before
  for (const [name, text] of Object.entries(files)) {
    const target = join(sketch, nameOf(name)), body = name.endsWith('.ino') ? toCpp(name, text) : text;
    if (await readFile(target, 'utf8').catch(() => null) !== body) await writeFile(target, body);
    if (isSource(target)) mine.push(target);
  }

  // As in Arduino Cloud: a sketch can use the names SECRET_... without an include line for them.
  const secrets = 'arduino_secrets.h', texts = Object.entries(files).filter(([name]) => name !== secrets).map(([, text]) => text).join('\n');
  const keys = files[secrets] && /\bSECRET_\w/.test(texts) && !/^[ \t]*#[ \t]*include[ \t]*["<]arduino_secrets\.h/m.test(texts) ? ['-include', slash(join(dir, 'src', secrets))] : [];

  report('Looking for libraries');
  // Every file as it is now, before the compiler reads it. So a change that comes while it works is seen at the next start.
  const at = f => isAbsolute(f) ? f : join(sketch, f), fresh = f => stamp(at(f)).catch(never), seen = new Map(), stampOf = f => { if (!seen.has(f)) seen.set(f, fresh(f)); return seen.get(f); };
  const stampsOf = async list => Promise.all(list.map(async f => `${f} ${await stampOf(f)}`)), unchanged = async list => (await Promise.all(list.map(async f => await fresh(f) === await stampOf(f)))).every(Boolean);
  // The names of all files in these libraries: a new one can take the place of another one, and some libraries only look if a file is there.
  const inside = new Map(), namesIn = async folders => Promise.all(folders.map(f => { if (!inside.has(f)) inside.set(f, walk(f).then(list => list.sort().join('\n'))); return inside.get(f); }));
  // All files of the runtime are still the same. Many compilers end at nearly the same time, and one look is enough for all that wait for it: on some computers, looking at 244 files takes longer than one thinks.
  let looking, later; const sameRuntime = () => later ||= Promise.resolve(looking).then(() => { later = null; return looking = unchanged(runtimeFiles); });
  const runtimeFiles = (await walk(runtime)).sort(), headerStamp = hash(...await stampsOf(runtimeFiles), compiler.version, ...outside(), ...pointers, ...careful, ...selfCheck());
  const all = await allLibraries(), binary = join(dir, windows ? 'sketch.exe' : 'sketch'), note = join(dir, '.last.json'), ageOf = async f => { const { mtimeMs, size } = await stat(f); return `${mtimeMs} ${size}`; };
  /** Everything that goes into the program, as a short text. folders: of the used libraries. read: the files that the compiler read, from the sketch, the libraries and the system. Another library could be chosen now, so the list of all of them belongs to it. */
  const stateOf = async ({ folders, read }) => hash(JSON.stringify([await ourselves, files, table, words, headerStamp, compiler.cxx, compiler.cc, process.env.SIMULATOR_CHECK, all, folders, await namesIn(folders), await stampsOf(read)]));
  // Nothing changed since the last time, and the program is still there? Then the old answer is right.
  const before = await readFile(note, 'utf8').then(JSON.parse).catch(() => null);
  if (before && before.program === await ageOf(binary).catch(never) && before.state === await stateOf(before).catch(never)) {
    const now = new Date();
    await utimes(dir, now, now).catch(() => {});   // a folder that nobody used for some days is deleted, see tidy() in http.mjs
    return done({ ok: true, binary, ...before.answer, same: true });
  }
  const used = [], places = libraryFolders().map(f => slash(join(f, '/'))), base = [`-I${slash(join(runtime, 'include'))}`, `-I${slash(join(dir, 'src'))}`];
  const folders = () => used.flatMap(l => [l.src, ...(l.flat && existsSync(join(l.src, 'utility')) ? [join(l.src, 'utility')] : [])]).map(slash);
  const includes = () => [...base, ...folders().map(d => `-I${d}`)];
  // For the sketch, the libraries count as part of the system. Then the compiler only warns about the student's own lines.
  const quiet = () => [...base, ...folders().flatMap(d => ['-isystem', d])];
  // Some libraries need a few lines first, see runtime/compat. SIM_LIBRARY_... tells these lines that the file belongs to the library itself.
  const plainName = l => l.name.replace(/\W/g, '_'), libraryOf = new Map(), marks = file => libraryOf.has(file) ? [`-DSIM_LIBRARY_${plainName(libraryOf.get(file))}`] : [];
  const compat = file => [...defines, ...words, ...marks(file), ...used.map(l => join(runtime, 'compat', `${plainName(l)}.h`)).filter(existsSync).flatMap(f => ['-include', slash(f)])];
  let check = [...mine], unknown = new Map(), question = '';
  // What the compiler read for each file. TFT_eSPI, for example, reads a file of the sketch with its settings. For a library, the headers of the system do not count: they belong to the version of the compiler. A sketch can also have a header from any other folder.
  const reads = new Map();
  const libraryStamp = async () => hash(...used.map(l => `${l.name} ${l.dir} ${l.version}`), ...await namesIn(used.map(l => l.src)));
  for (let round = 0; round < 20 && check.length; round++) {
    // The names of the files of the sketch belong to the question: a library can look if one of them is there.
    question = `${hash(...await ourselves, compiler.cxx, compiler.cc, headerStamp, await libraryStamp(), ...words, ...[...names].sort())}.json`;
    const old = check.length > mine.length ? await oldAnswers(question, stampOf) : new Map(), asked = Date.now(), news = new Map();
    const missing = await missingIn(check, async f => {
      const own = mine.includes(f), answer = old.get(f) || await headersOf(work, f, [...includes(), ...compat(f)], sketch, h => own || places.some(p => h.startsWith(p)));
      if (!own && !old.has(f)) news.set(f, answer);
      reads.set(f, answer.reads);
      return answer.missing.filter(h => !existsSync(h));
    });
    if (news.size) {
      // When a file changed a moment ago, maybe after the compiler read it, the answer is not for the next time.
      const late = new Set(await Promise.all([...new Set([...news.values()].flatMap(a => a.reads))].map(f => stat(at(f)).then(s => s.mtimeMs < asked ? '' : f, () => f))));
      for (const [f, a] of news) if (!a.reads.some(r => late.has(r))) old.set(f, a);
      await keepAnswers(question, old, stampOf);
    }
    let added = false;
    unknown = new Map();
    for (const [h, from] of missing) {
      if (used.some(l => l.headers.includes(h))) { added = true; continue; }
      const lib = findLibrary(all, h);
      if (lib) { used.push(lib); added = true; } else unknown.set(h, from);
    }
    if (!added) break;
    check = [...mine];
    for (const l of used) for (const f of await sources(l)) { libraryOf.set(f, l); check.push(f); }
  }
  if (unknown.size) {
    await rm(join(cache, 'headers', question), { force: true }).catch(() => {});   // somebody can install the header for the whole computer, so the next start asks again
    const nameOf = h => explainHeader(h, board) ? undefined : knownHeaders[h], names = [...new Set([...unknown.keys()].map(nameOf).filter(Boolean))], other = [...unknown].filter(([h]) => !nameOf(h) && !(names.length && h.includes('/')));
    return done({ ok: false, missingLibraries: names, libraries: used.map(l => l.name), errors: [
      ...names.map(n => ({ file: '', line: 0, text: `The library "${n}" is missing. Install it in the tab "Libraries", or in the Arduino IDE.`, library: n })),
      ...other.map(([h, from]) => ({ file: basename(from).replace(/\.ino\.cpp$/, '.ino'), line: 0, text: `"${h}" was not found. ${explainHeader(h, board) ? explainHeader(h, board) : notYet.test(h) ? 'The simulator does not support it yet. See docs/LIMITS.md.' : 'Look for its library in the tab "Libraries", or install it in the Arduino IDE.'}`, ...(notYet.test(h) || explainHeader(h, board) ? {} : { header: h }) }))] });
  }

  const libSources = [...libraryOf.keys()], runtimeSources = (await walk(join(runtime, 'src'))).filter(isSource), usedStamp = await libraryStamp();
  const jobs = [...runtimeSources, tableFile, ...libSources, ...mine].map(async file => {
    // The runtime knows nothing about libraries and boards. So it is compiled once, and not again for every other set of libraries.
    const own = mine.includes(file), core = runtimeSources.includes(file) || file === tableFile, s = own ? hash(...Object.entries(files).flat()) : await stampOf(file);
    const name = `${basename(file)}-${core ? hash(file === tableFile ? '' : file, s, headerStamp) : hash(file, s, headerStamp, usedStamp, ...words, ...await stampsOf(reads.get(file)))}.o`, ready = join(root, '.cache', 'obj', name);
    const object = home !== root && existsSync(ready) ? ready : join(cache, 'obj', name);   // the container brings the usual ones
    if (!existsSync(object)) {
      const r = await compileOnce(object, work.signal, signal => compile({ ...work, signal }, object, program(file), [...flags(file), ...(own ? [...quiet(), ...keys] : core ? [...base.slice(0, 1), `-I${slash(join(runtime, 'src'))}`] : includes()), ...(core ? [...defines, ...forRuntime] : [...compat(file), ...(process.env.SIMULATOR_CHECK ? [] : careful)]), '-O1', '-pthread', '-ffunction-sections', '-fdata-sections', ...selfCheck(!own && !core),
        ...(own ? ['-Wall', '-Wno-unused', '-Wno-format', '-Wno-sign-compare', '-Wno-deprecated-declarations', compiler.clang ? '-fno-caret-diagnostics' : '-fno-diagnostics-show-caret'] : ['-w', ...(extname(file) === '.c' && compiler.clang ? ['-Wno-incompatible-function-pointer-types'] : [])]), '-c', slash(file)], async () => await unchanged([file, ...(reads.get(file) || [])]) && await sameRuntime()));
      report(null, basename(file));
      return { file, object: r.object || object, ok: r.ok, text: r.stderr };
    }
    return { file, object, ok: true, text: own ? await readFile(`${object}.txt`, 'utf8').catch(() => '') : '' };
  });
  report('Compiling');
  const results = await every(jobs), found = new Map(results.flatMap(r => readErrors(r.text, r.file)).map(m => [`${m.file}:${m.line}:${m.text}`, m]));   // a header can be in many files
  const messages = [...found.values()];
  const troubles = knownTroubles(used, files, board), errors = explainAll(messages.filter(m => m.kind === 'error'), files, board, troubles), warnings = messages.filter(m => m.kind === 'warning');
  if (!errors.length) warnings.unshift(...troubles);
  if (errors.length || results.some(r => !r.ok)) return done({ ok: false, errors: errors.length ? errors : [{ file: '', line: 0, text: results.find(r => !r.ok).text.trim().slice(0, 600) }], warnings, libraries: used.map(l => `${l.name} ${l.version}`) });

  report('Linking');
  const objects = results.map(r => slash(r.object));
  // Objects outside of all functions must start in this order: runtime, libraries, sketch. Many libraries set their pins at that moment. A program for Windows starts with the last file.
  if (windows) objects.reverse();
  // It gets its name when it is complete. So after "Stop" in the middle, the old program is still there.
  const linkedTo = join(dir, windows ? 'sketch-new.exe' : 'sketch-new'), link = () => run(work, compiler.cxx, ['-pthread', ...selfCheck(), ...(process.env.SIMULATOR_CHECK ? [process.platform === 'darwin' ? '-Wl,-undefined,dynamic_lookup' : '-Wl,--unresolved-symbols=ignore-all'] : []), ...objects, '-o', slash(linkedTo), process.platform === 'darwin' ? '-Wl,-dead_strip' : '-Wl,--gc-sections', ...(windows ? ['-static', '-lws2_32'] : [])]);
  let linked = await link();
  // A virus scanner can hold a program for a moment.
  for (let i = 0; windows && !linked.ok && i < 5 && /denied|in use|cannot open output/i.test(linked.stderr); i++) { await new Promise(r => setTimeout(r, 300)); linked = await link(); }
  if (!linked.ok) {
    const lost = undefinedNames(linked.stderr);
    return done({ ok: false, warnings, libraries: used.map(l => `${l.name} ${l.version}`), errors: lost.length ? [...new Set(lost)].slice(0, 5).map(f => ({ file: '', line: 0,
      text: /\b(setup|loop)\(\)/.test(f) ? `The function ${f} is missing in the sketch.` : `${f} is used, but nobody wrote it. If it is an ESP32 function, the simulator does not support it yet.` })) : [{ file: '', line: 0, text: linked.stderr.slice(0, 600) }] });
  }
  if (work.signal?.aborted) throw stopped();
  await rm(note, { force: true }).catch(() => {});   // it belongs to the old program
  for (let i = 0; ; i++) try { await rename(linkedTo, binary); break; } catch (e) { if (i > 20) throw e; await new Promise(r => setTimeout(r, 100)); }
  const answer = { warnings, libraries: used.map(l => `${l.name} ${l.version}`) }, known = { folders: used.map(l => l.src), read: [...new Set([...libSources, ...[...reads.values()].flat()])] };
  await writeFile(note, JSON.stringify({ state: await stateOf(known), program: await ageOf(binary), ...known, answer })).catch(() => {});
  return done({ ok: true, binary, ...answer });
}

/** What the linkers of macOS, Linux and Windows say about a function that nobody wrote. */
export const undefinedNames = text => [...text.matchAll(/"([^"\n]+)", referenced from|undefined reference to [`']([^'\n]+)'|undefined symbol: ([^\n]+)/g)].map(m => (m[1] || m[2] || m[3]).trim());
export function readErrors(text, file) {
  const out = [];
  for (const m of text.matchAll(/^(.*?):(\d+)(?::(\d+))?: (?:fatal )?(error|warning): (.*)$/gm)) {
    const permissive = m[5].endsWith('[-fpermissive]'), [, inside] = m[1].match(/[\\/]libraries[\\/]([^\\/]+)[\\/]/) || [];   // permissive: only a warning for this GCC, but the Arduino IDE refuses it. inside: the folder of a library
    if (permissive && /loses precision/.test(m[5])) continue;
    out.push({ file: basename(m[1]), line: +m[2], kind: permissive ? 'error' : m[4], text: m[5].replace(/ \[-[Wf][^\]]*\]$/, ''), from: basename(file), ...(inside ? { inside } : {}) });
  }
  return out;
}
