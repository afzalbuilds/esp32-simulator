// One board: builds the sketch, runs it, and connects it with its circuit. Each browser window has its own.
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { StringDecoder } from 'node:string_decoder';
import { build, cache, home } from './build.mjs';
import { highOf, range } from '../parts/boards/chips.mjs';
import { named, noPort, onlyReal, pinOf, pinsInWords, portName, sameBoard } from '../parts/boards/index.mjs';
import { parts } from '../parts/index.mjs';
import { Circuit } from './circuit.mjs';
import { Faults } from './faults.mjs';
import { eraseFiles, flash, folderOf, hasData, uploadFiles } from './files.mjs';
import { Logic, oneBus } from './logic.mjs';
import * as datagrams from './datagrams.mjs';
import { dial, openBridge, openDoor } from './netbridge.mjs';
import * as names from './names.mjs';
import { Computer } from './computer.mjs';
import { Phone } from './phone.mjs';
import { keep, keptIn, pack, take } from './programs.mjs';
import { pack as packUpdate } from './real/ra4m1/update.mjs';
import { buildFirmware, jobFor } from './real/firmware.mjs';
import { FlashFiles } from './real/flashfs.mjs';
import { find } from './real/install.mjs';
import { Port } from './real/port.mjs';
import { loadSecrets } from './secrets.mjs';
import * as can from './can.mjs';
import { Sound } from './sound.mjs';

const reasons = { power: 1, button: 1, software: 3, crash: 4, interrupts: 5, watchdog: 6, deepsleep: 8, brownout: 9 };
const wakes = { ext0: 2, ext1: 3, timer: 4, touch: 5, gpio: 7 };
const boards = new Set();   // all sessions, for messages from board to board
const wifiNames = { 254: 'off', 0: 'idle', 1: 'network not found', 3: 'connected', 4: 'wrong password', 5: 'connection lost', 6: 'connecting' };
/** Why a program ended without wanting to. Windows has numbers instead of signals. */
export function crashReason(code, signal, windows = process.platform === 'win32') {
  const kind = signal || (windows && { 0xC0000005: 'SIGSEGV', 0xC0000094: 'SIGFPE', 0xC00000FD: 'STACK', 0xC0000409: 'SIGABRT', 3: 'SIGABRT' }[code]) || (windows && code >= 0x80000000 && `Code 0x${code.toString(16)}`);
  return kind && ({ SIGSEGV: 'It used memory that it does not own (for example an array index that is too big).', SIGBUS: 'It used memory that it does not own.', SIGFPE: 'It divided by zero.',
    SIGABRT: 'It stopped itself with abort().', STACK: 'A function called itself again and again, or its local variables are too big.' }[kind] || `${kind}.`);
}
const hex = s => Buffer.from(String(s)).toString('hex');
const chip = fileURLToPath(new URL('./real/chip.mjs', import.meta.url));

/** At the wrong speed the real board and the real Serial Monitor read other signs, and not all of them. */
const nonsense = text => [...text].filter((_, i) => i % 3 === 0).map(c => '�x⸮&~³¡'[c.codePointAt(0) % 7]).join('');

/** Where a program with "npm test -- --memory" writes what it finds. */
const checks = project => { const log = join(home, '.cache', 'checks', project); return { ASAN_OPTIONS: `log_path=${log}:detect_leaks=0:abort_on_error=0`, UBSAN_OPTIONS: `log_path=${log}:print_stacktrace=1`, TSAN_OPTIONS: `log_path=${log}` }; };

export class Session extends EventEmitter {
  constructor(id, project) {
    super();
    this.id = id; this.project = project.replace(/[^\w-]/g, '') || 'sketch'; this.store = '';   // store: the name of its flash memory and of the folder with its files
    this.router = { on: true, internet: true, rssi: -52, ssid: 'Simulator-WiFi', password: '12345678' };
    this.servers = {};   // only for tests: { 'name:port': { host, port, rejectUnauthorized } }
    this.placeholders = false;   // only for tests: not the keys of the user
    this.wanted = false;   // real hardware mode for the next start: see docs/REAL-HARDWARE.md, and "real" below
    this.newProgram = false;   // real hardware mode: the flash memory does not have the program yet that was built last
    this.programs = [null, null]; this.boot = 0;   // see upload(). A board that starts only through its port has none here
    this.port = null;   // real hardware mode: the port for upload programs, see real/port.mjs
    this.monitorBaud = 115200; this.sketchBaud = 0;
    this.status = 'stopped'; this.wifi = 'off'; this.hints = []; this.levels = {}; this.crashes = [];
    this.circuit = new Circuit(); this.pending = this.dirty = false; this.log = '';
    this.told = new Map(); this.uarts = new Map(); this.doors = new Map(); this.network = null; this.exact = new Set(); this.sent = {}; this.sentDevices = new Map();
    this.number = 1; while ([...boards].some(b => b.number === this.number)) this.number++;   // each board has its own MAC address
    this.room = '';   // boards hear each other over Wi-Fi, ESP-NOW, LoRa and CAN only in the same room. Every test has a room of its own
    boards.add(this);
    const session = this;
    this.computer = new Computer({ send: line => this.toSketch(line), mask: t => session.secrets ? session.secrets.mask(t) : t, changed: () => this.show() });
    this.phone = new Phone({ number: this.number, send: line => this.toSketch(line), mask: t => session.secrets ? session.secrets.mask(t) : t, cover: b => session.secrets ? session.secrets.cover(b) : b, pieces: show => session.secrets ? session.secrets.pieces(show) : show, changed: () => this.show(), real: () => !!this.job,
      own: () => this.network, home: () => names.addressOf(this), called: () => names.nameOf(this), doors: () => [...this.doors.values()], other: name => { const o = names.find(this, name); return o && { ip: o.ip, doors: [...o.board.doors.values()] }; }, dial: (port, from) => this.bridge && this.child ? dial(this.bridge, port, from) : null });
    this.faults = new Faults(this); this.sound = new Sound(this);
    this.connectLogic();
  }
  /** Real hardware mode. A board with a chip of another family has no other way. */
  get real() { return this.wanted || onlyReal(this.circuit.model); }
  set real(on) { this.wanted = !!on; }
  setCircuit(json) {
    const old = this.circuit;
    this.circuit = new Circuit(json); this.told.clear();   // the page draws the parts again
    const other = !sameBoard(this.circuit.model, old.model), on = ['building', 'running', 'sleeping'].includes(this.status);
    if (!other) this.circuit.board.gpio = old.board.gpio;
    for (const p of this.circuit.parts) { const before = old.byId.get(p.id); if (before?.type === p.type) { p.mem = before.mem; p.kept = before.kept; if (p.carried) p.input = before.hand || before.input; } }   // a part that was only moved keeps its memory. circuit.json does not know the parts on the board, so they keep what the hand has set, too
    this.faults.carry();
    this.connectLogic();
    if (other) { this.binary = null; this.job = this.made = null; }   // the program was made for the old board
    const wish = this.circuit.board.props.model;
    if (wish && wish !== this.circuit.model.name) this.hint(`This version of the simulator has no board "${wish}". It shows the ${this.circuit.model.name}.`);
    if (other && on) { this.stop(); this.hint(`The board is now the ${this.circuit.model.name}. Press Start to build the sketch for it.`); }
    if (other) if (noPort(this.circuit.model)) this.closePort(); else this.port?.other();
    this.changed();
  }
  connectLogic() {
    this.logic = new Logic(this.circuit, { send: line => this.toSketch(line), hint: text => this.hint(text), changed: () => this.changed(), solve: () => { if (this.dirty) this.solve(); }, show: () => this.show(), ports: () => this.uarts.values(), exact: () => this.real, air: message => { for (const other of boards) if (other !== this && other.child && other.room === this.room) other.logic.air(message); }, can: (p, frame) => { if (this.child) can.from(this, p, frame); },
      level: (n, level) => { if (this.sent[n]?.level !== level) { this.toSketch(`D ${n} ${level}`); this.sent[n] = { ...this.sent[n], level }; } } });
    this.unwired = new Set([...this.circuit.gpioAt].filter(([k]) => !this.logic.wired(k)).flatMap(([, list]) => list).filter(n => !this.circuit.model.own.has(n)));
    if (this.child) this.tellExact();
    this.sound.fresh = true;
  }
  /** Which pins must report every change, and if a chip answers on an SPI bus. */
  tellExact(all = false) {
    const now = this.logic.exact;
    for (const n of now) if (all || !this.exact.has(n)) this.toSketch(`E ${n} 1`);
    for (const n of this.exact) if (!now.has(n)) this.toSketch(`E ${n} 0`);
    if (all || this.answers !== this.logic.answers) this.toSketch(`Y ${this.logic.answers}`);
    this.exact = now; this.answers = this.logic.answers;
  }
  say(type, data) { this.emit('event', { type, ...data }); }
  setStatus(status, extra = {}) { this.status = status; this.say('status', { status, ...extra }); }
  hint(text) { text = named(text, this.circuit.model); if (this.secrets) text = this.secrets.mask(text); if (this.hints.includes(text)) return; this.hints.push(text); this.say('hint', { text }); }
  hintOver(text) { this.hints = this.hints.filter(h => h !== text); this.say('hintOver', { text }); }

  /**
   * Usually the memory of a board has the name of its project. But two windows can run the same project, and these are two boards. In real
   * hardware mode the whole flash memory is in one file, and two boards would destroy it. So the second one gets a memory of its own.
   */
  twins() { return [...boards].filter(b => b !== this && b.project === this.project && !['stopped', 'error'].includes(b.status) && (b.real || this.real)); }
  memory() {
    const taken = new Set(this.twins().map(b => b.store));
    if (this.real && this.store.split('.')[0] === this.project && !taken.has(this.store)) return this.store;
    for (let n = 1; ; n++) { const name = n > 1 ? `${this.project}.${n}` : this.project; if (!taken.has(name)) return name; }
  }
  take() {
    this.store = this.memory();
    if (this.store !== this.project) this.hint('Another window runs this project. So the board here has a flash memory and files of its own.');
  }
  /** The files that come with the sketch go into the memory of the board. One copy after the other, also when somebody presses Stop and Start. */
  upload() {
    return this.copying = Promise.resolve(this.copying).catch(() => {}).then(async () => {
      const { chip, name } = this.circuit.model, files = await uploadFiles(this.store, this.source, this.circuit.parts.filter(p => p.type === 'sd').map(p => p.id), !chip.core);
      if (chip.core && await hasData(this.source)) this.hint(`The files in the folder data of this project do not reach the ${name}: the simulator can do this only for boards with an ESP32.`);
      if (files.length) this.serialOut(`--- Copied to the board: ${files.join(', ').slice(0, 300)} ---\n`, true);
    });
  }

  /** The keys, so that no text shows them, and the folder of this board. */
  async prepare() {
    this.secrets = await loadSecrets(this.keys || this.project, { all: this.agent, placeholders: this.placeholders });
    this.tell = this.secrets.pieces(t => this.print(t));
    return this.dir = join(cache, 'sketches', `${this.project}-${this.id.replace(/\W/g, '')}`);
  }
  /** Somebody wants something else now: Start, Stop, or a program through the port. So nobody needs the build before it any more, and its compilers end. */
  nextTurn() { this.wanting?.abort(); return this.turn = (this.turn || 0) + 1; }
  /** Builds the sketch and starts it. With { start: false } it only builds. */
  async run(files, { start = true } = {}) {
    const turn = this.nextTurn(), before = this.work, wanted = this.wanting = new AbortController();
    if (this.real) this.port?.interrupt(); else this.closePort();
    this.stop(false);
    this.hints = []; this.crashes = []; this.log = '';
    const dir = await this.prepare();
    await this.ended;   // Windows cannot replace a program that still runs
    await mkdir(dir, { recursive: true });
    for (const b of this.twins()) if (b.listeners_ === 0 && !b.agent) { b.stop(); await b.ended; }   // its window was closed, or loaded again, a moment ago
    if (turn !== this.turn) return { ok: false, cancelled: true };
    this.take();
    this.setStatus('building', { text: 'Building' });
    let count = 0;
    const real = this.real, work = (real ? buildFirmware : build)({ ...files, 'arduino_secrets.h': this.secrets.text }, dir, (step, file, waits = '') => { if (turn !== this.turn) return; if (file) count++; this.say('progress', { step, count, ...(waits ? { waits } : {}) }); }, { ...this.circuit.parts.find(p => p.type === 'board')?.props, place: join(cache, 'real', this.project), signal: wanted.signal });
    this.work = Promise.allSettled([before, work]);
    const result = await work;
    if (turn !== this.turn) return { ok: false, cancelled: true };
    for (const m of result.errors || []) {
      const name = /undeclared|not declared/.test(m.text) && /'(SECRET_\w+)'/.exec(m.text)?.[1];
      if (name && !this.secrets.names.includes(name)) m.text = `${name} is missing in the file ${this.secrets.file}. Add this line there: #define ${name} "your value"`;
    }
    for (const m of [...(result.errors || []), ...(result.warnings || [])]) m.text = this.secrets.maskErrors(m.text);
    this.say('build', { ok: result.ok, same: !!result.same, seconds: result.seconds, errors: result.errors, warnings: result.warnings || [], libraries: result.libraries, sizes: result.sizes });
    if (!result.ok) { this.setStatus('error'); return result; }
    this.binary = result.binary; this.job = this.made = real ? result.job : null; this.newProgram = real;
    this.programs = [{ binary: result.binary }, null]; this.boot = 0;   // the two places for a program, and which one starts next. In real hardware mode they are in the flash memory
    await this.upload();
    if (turn !== this.turn) return { ok: false, cancelled: true };
    if (start) await this.start('power'); else this.setStatus('stopped');
    return result;
  }

  async start(reason, wake = {}) {
    if (reason === 'update') await this.updated();
    this.circuit.reset(reason === 'power' || reason === 'brownout');
    this.connectLogic();
    this.levels = {}; this.sent = {}; this.sentDevices = new Map(); this.sketchBaud = 0; this.usb = false; this.wifi = 'off'; this.uarts.clear(); this.sound.clear(); can.clear(this); this.closeDoors(); this.network = null; this.sleeping = null; this.phone.reset(); this.computer[reason === 'power' ? 'reset' : 'unplug']();
    const mine = this.beginning = {};   // only the last start counts, also when somebody clicks EN two times
    let child, rest = '', next = null;
    // The sketch checks its own Wi-Fi state. Asking for it here would be too early: that message may still be on the way.
    const bridge = openBridge(() => this.router.on && this.router.internet, channel => {
      if (this.child !== child) return channel.destroy();
      this.channel = channel;
      channel.setEncoding('utf8');
      channel.on('data', d => {
        const lines = (rest + d).split('\n');
        rest = lines.pop();
        channel.cork();   // all answers leave together
        for (const l of lines) { if (l[0] === 'X') next = l.slice(2); else if (this.child === child) this.fromSketch(l); }
        channel.uncork();
      });
      channel.resume();
    }, (name, port) => this.servers[`${name}:${port}`], () => this.secrets.coverStream(), () => [...this.doors.values()], () => this.faults.late,
      { near: (name, port) => this.near(name, port), visited: (port, id, from) => { const there = this.child && this.doors.has(port); if (there) this.toSketch(`c ${port} ${id} ${from}`); return there; }, names: () => ({ list: names.nameOf(this) ? [`${names.nameOf(this)}.local`] : [], every: this.phone.every }) });
    await Promise.all([bridge.ready, mkdir(folderOf(this.store), { recursive: true }), this.ended]);
    if (mine !== this.beginning) return bridge.close();   // somebody pressed Stop in the meantime
    this.bridge = bridge;
    const job = this.job && { ...this.job, flash: this.flashFile(), files: folderOf(this.store), number: this.number, upload: reason === 'power' || this.newProgram, names: Object.keys(this.servers).map(n => n.split(':')[0]), log: !!process.env.SIM_CHIP_LOG, slower: +process.env.SIM_CHIP_SLOWER || 1,
      ...(reason === 'upload' ? { port: true, upload: false, use: null } : {}) };   // a program at the port writes into the flash memory now, and nobody else
    const program = !job && this.programs[this.boot];
    try { child = spawn(job ? process.execPath : program.binary, job ? [chip] : [], { stdio: 'pipe', cwd: this.dir, windowsHide: true,
      env: { PATH: process.env.PATH, HOME: this.dir, SIM_PORT: String(bridge.port), SIM_TOKEN: bridge.token, SIM_NVS: relative(this.dir, join(flash, `${this.store}.txt`)), SIM_FILES: relative(this.dir, folderOf(this.store)), SIM_RESET_REASON: String(reasons[reason] || 0), SIM_RTC: 'rtc-memory', SIM_BOARD: String(this.number), SIM_APP: String(this.boot), ...(this.programs[1 - this.boot] ? { SIM_APP_OTHER: '1' } : {}), ...wake, ...(job ? { SIM_CHIP: JSON.stringify(job) } : {}),
        ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}), ...(process.env.TZ ? { TZ: process.env.TZ } : {}), ...(process.env.SIMULATOR_CHECK ? checks(this.project) : {}) } }); } catch (e) { return this.refused(e); }
    this.child = child; this.port?.started();
    this.startedAt = Date.now(); this.running = this.boot;
    const decoder = new StringDecoder('utf8');
    child.stdout.on('data', d => { if (this.child !== child) return; const seen = this.port ? this.port.hear(d) : d; if (seen) this.serialOut(decoder.write(seen)); });
    child.stderr.on('data', d => { if (this.child === child) this.hint(`The sketch stopped with a message: ${String(d).slice(0, 300)}`); });
    child.stdin.on('error', () => {});
    child.on('error', e => { if (this.child === child) this.refused(e); });
    this.ended = new Promise(gone => child.on('close', (code, signal) => {
      gone();
      const finish = () => {
        if (this.child !== child) return;
        this.child = null; bridge.close();
        this.again(next, crashReason(code, signal));
      };
      const channel = this.channel;   // its last lines may still be on the way
      if (!channel || channel.destroyed) setImmediate(finish); else { channel.once('close', finish); setTimeout(finish, 200); }
    }));
    if (job?.use) this.ended = this.ended.then(() => new FlashFiles({ flash: job.flash, firmware: job.firmware, place: job.files, use: job.use, hint() {} }).after()).catch(() => {});   // the next start says what is wrong
    this.setStatus('running', { reason });
    this.serialOut(`\n--- Board started: ${{ power: 'power on', button: this.circuit.model.chip.word ? 'RESET button' : 'EN button', software: 'restart by the sketch', crash: 'after a crash', watchdog: 'restart by the watchdog', interrupts: 'restart by the interrupt watchdog', deepsleep: 'woke up from deep sleep', brownout: 'restart because the voltage was too low (brownout)', port: 'by the program at its port', upload: 'for an upload through its port', program: 'with the sketch that came through its port', update: 'with the sketch that came over Wi-Fi' }[reason]} ---\n${program?.name ? `--- It runs the program "${program.name}", which it got as a .bin file. Start brings back the sketch of this window. ---\n` : ''}`, true);
    clearInterval(this.ticker);
    this.ticker = setInterval(() => { this.logic.tick(); this.sound.check(); can.check(this); }, 50);
  }
  /** Windows reports a program that a security program blocks at once, as an exception. Other problems come a moment later. */
  refused(e) {
    this.hint(`The computer did not start the sketch: ${e.message}. A security program may have blocked it. See "Usual errors" in docs/INSTALL.md.`);
    this.child = null; this.bridge?.close(); this.setStatus('error');
  }
  again(reason, crash) {
    if (!reason && crash) {
      reason = 'crash';
      this.serialOut(`\n--- The sketch crashed. ${crash} ---\n`, true);
      this.hint(`The sketch crashed. ${crash}`);
    }
    this.closeDoors(); this.phone.reset(); this.computer.unplug(); clearInterval(this.ticker); can.clear(this);
    if (!reason) { this.setStatus('stopped'); return; }
    if (reason.startsWith('sleep')) return this.sleep(reason.split(' ').slice(1));
    this.crashes = [...this.crashes.filter(t => Date.now() - t < 10000), Date.now()];
    if (this.crashes.length > 6) { this.hint('The board restarted again and again, so the simulation was stopped.'); this.setStatus('stopped'); return; }
    this.timer = setTimeout(() => this.start(reason).catch(e => this.refused(e)), 500);
  }
  /** Deep sleep: the program has ended, and the board waits for the timer or for a pin. sources: "timer:microseconds", "ext0:pin:level:mode", "ext1:pin:how:mode", "gpio:pin:level:mode",
   *  "touch:pin:limit:channel". how: 1 is one HIGH pin, 2 is one LOW pin, 0 is all these pins LOW. mode: the resistors in the chip */
  sleep(sources) {
    this.sleeping = sources.map(s => { const [kind, ...v] = s.split(':'); return { kind, v: v.map(Number) }; });
    this.circuit.reset(false);
    this.connectLogic();
    for (const { kind, v } of this.sleeping) if (kind === 'ext0' || kind === 'ext1' || kind === 'gpio') this.circuit.setPin(v[0], { mode: v[2] & 12 | 1 });   // pull-up and pull-down go on working
    const timer = this.sleeping.find(s => s.kind === 'timer');
    if (timer) this.timer = setTimeout(() => this.wake('timer'), Math.min(timer.v[0] / 1000, 2 ** 31 - 1));
    this.wifi = 'off';
    this.setStatus('sleeping', { seconds: timer ? timer.v[0] / 1e6 : null });
    this.solve();
  }
  checkWake(pins) {
    const level = n => pins[n]?.level, all = this.sleeping.filter(s => s.kind === 'ext1' && !s.v[1]), bits = found => found.reduce((sum, { v }) => sum + 2n ** BigInt(v[0]), 0n);
    for (const { kind, v } of this.sleeping) {
      if (kind === 'ext0' && level(v[0]) === v[1]) return this.wake('ext0');
      if (kind === 'touch' && this.touched(v[0]) && 12 < v[1]) return this.wake('touch', v[2]);
    }
    const one = this.sleeping.filter(({ kind, v }) => kind === 'ext1' && v[1] && level(v[0]) === (v[1] === 1 ? 1 : 0)), gpio = this.sleeping.filter(({ kind, v }) => kind === 'gpio' && level(v[0]) === v[1]);
    if (one.length) this.wake('ext1', bits(one)); else if (all.length && all.every(({ v }) => level(v[0]) === 0)) this.wake('ext1', bits(all)); else if (gpio.length) this.wake('gpio', bits(gpio));
  }
  touched(n) { return this.circuit.parts.some(p => (parts[p.type].device?.({ ...this.circuit.reader(p, this.circuit.result) }, p) || []).some(d => d.kind === 'touch' && d.pin === n && d.value < 30)); }
  wake(why, pins = 0) {
    this.sleeping = null;
    clearTimeout(this.timer);
    this.start('deepsleep', { SIM_WAKE: String(wakes[why]), SIM_WAKE_PINS: String(pins) }).catch(e => this.refused(e));
  }
  /** EN. A board that gets a new program just now has none to start. While a board is off, another window can take its memory: the other one has another program. */
  async restart(reason = 'button') {
    if (!this.binary && !this.job || this.status === 'building') return;
    if (reason === 'button') this.port?.interrupt();
    const off = ['stopped', 'error'].includes(this.status), turn = this.turn, before = this.store;
    this.stop(false);
    if (off) { this.take(); if (this.store !== before) { this.newProgram = !!this.job; await this.upload(); } }
    if (reason === 'upload') this.newProgram = false;   // from now on, the flash memory has what the program at the port writes
    if (turn === this.turn) return this.start(reason);
  }

  // ---------- the port for upload programs ----------
  /** The window shows this project now. The program of the project before is not for this board, and every project has a flash memory of its own. */
  open(project, source) {
    if (project !== this.project) Object.assign(this, { project, job: null, made: null, binary: '', secrets: null, store: '' });
    this.source = source; this.port?.tell();
  }
  /** Real hardware mode: the board gets a port, as if it was connected with a USB cable. See real/port.mjs. */
  async openPort() {
    if (this.port) return this.port;
    if (!this.real) throw new Error('The port only works with real hardware mode. Switch "Real hardware" on first.');
    for (const b of boards) if (b !== this && b.port && b.listeners_ === 0 && !b.agent) b.closePort();   // its window was closed, or loaded again: then this window gets the same address
    if (noPort(this.circuit.model)) throw new Error(noPort(this.circuit.model));
    if (!onlyReal(this.circuit.model) && (await find()).need.length) throw new Error('Real hardware mode is not complete on this computer. Switch it off and on again: then the page says what is missing.');
    const session = this, port = new Port({ kind: () => portName(this.circuit.model), get load() { return onlyReal(session.circuit.model) ? files => session.load(files) : null; }, name: () => this.project, off: () => this.hold(), start: upload => this.plug(upload), write: d => { this.child?.stdin.write(d); }, speed: () => this.sketchBaud, cover: () => this.secrets?.coverStream(), changed: () => this.show() });
    await port.open();
    if (this.port || this.closed) { port.close(); return this.port; }
    this.port = port; this.show();
    return port;
  }
  closePort() { const { port } = this; if (!port) return; this.port = null; port.close(); this.show(); }
  /** The program at the port makes EN LOW: the chip is off. It is the last wish, so a build that still works does not count any more. */
  hold() { this.nextTurn(); this.stop(false); this.timer = setTimeout(() => this.setStatus('stopped'), 1000); }
  /** EN is HIGH again. Without a sketch from the page it is like a new board from the shop: its flash memory is empty, or has what the last upload brought. */
  async plug(upload) {
    clearTimeout(this.timer);
    if (this.status === 'building') this.setStatus('stopped');
    if (!this.job) {
      const { chip, rom } = await find();
      if (!this.secrets) await this.prepare();
      await mkdir(this.dir, { recursive: true });
      this.job = { chip, rom, firmware: '', source: '', addr2line: '', symbols: {}, bluetooth: null, use: null };
    }
    return this.restart(upload ? 'upload' : 'port');
  }
  /** A board without a boot loader got a program through its port: [the program, the .elf file]. It is the last wish, as in hold(). */
  async load([program, elf]) {
    const { model } = this.circuit, before = this.store, off = ['stopped', 'error'].includes(this.status), turn = this.nextTurn();
    this.stop(false); this.setStatus('stopped');
    if (!this.secrets) await this.prepare();
    await this.ended;
    const binary = join(this.dir, 'port', 'sketch.ino');
    await mkdir(join(this.dir, 'port'), { recursive: true });
    await writeFile(`${binary}${model.chip.arch === 'avr' ? '.hex' : '.bin'}`, program); await writeFile(`${binary}.elf`, elf);
    const job = await jobFor(model, binary);
    if (turn !== this.turn) return;   // somebody pressed Start in the meantime
    Object.assign(this, { job, made: job, binary, newProgram: true, crashes: [] });
    if (off || !this.store) { this.take(); if (this.store !== before) await this.upload(); }
    if (turn === this.turn) await this.start('program');
  }
  /** The voltage falls for a moment. The board starts again, and nothing in the memory is left, also not in the parts. */
  async dip() {
    const { turn } = this;
    if (!['running', 'sleeping'].includes(this.status)) throw new Error('the board is not running');
    this.port?.interrupt();
    if (this.job && await this.brownout()) return;
    this.stop(false); await this.ended;   // Windows cannot delete a file that is still in use
    await rm(join(this.dir, 'rtc-memory'), { force: true });
    if (turn === this.turn) await this.start('brownout');
  }
  /** Real hardware mode: the chip has a detector for this. The firmware hears it, says so in the Serial Monitor, and restarts by itself. False:
   *  nobody hears it, because the sketch has switched the detector off, or because the chip sleeps. Then the power comes back like after a new start. */
  brownout() {
    const { child } = this;
    return this.dipping ||= new Promise(done => {
      this.dipped = done; setTimeout(done, 3000, false);
      this.serialOut('\n--- The voltage was too low for a moment ---\n', true);
      this.toSketch('v');
    }).then(good => { this.dipping = this.dipped = null; return good || this.child !== child; });
  }
  stop(tell = true) {
    if (tell) this.port?.interrupt();
    this.beginning = null; clearTimeout(this.timer); clearInterval(this.ticker); can.clear(this); this.sleeping = null; this.closeDoors(); this.network = null; this.phone.reset(); this.computer.unplug();
    const child = this.child, channel = this.channel; this.child = null; this.channel = null;
    if (child) { child.kill('SIGKILL'); channel?.destroy(); this.bridge.close(); }
    this.circuit.reset(tell); this.connectLogic(); this.wifi = 'off'; this.changed();
    if (tell) { this.nextTurn(); this.setStatus('stopped'); }
  }
  /** What stays when the power is off: the flash memory of an ESP32 or a Pico, or the EEPROM of an ATmega. So a project can change its board, and both keep what they know. */
  flashFile() { return join(flash, `${this.store}.${this.circuit.model.chip.core ? `${this.circuit.model.chipId}.eeprom` : 'bin'}`); }
  /** card: true deletes the files on the memory cards, too. Only for the boards of tests. */
  async eraseFlash(card = false) {
    this.stop(); await this.ended;
    const store = this.memory();
    for (const end of ['txt', 'bin']) await rm(join(flash, `${store}.${end}`), { force: true });
    if (this.circuit.model.chip.core) await rm(join(flash, `${store}.${this.circuit.model.chipId}.eeprom`), { force: true });
    await eraseFiles(store);
    if (card) await rm(folderOf(store), { recursive: true, force: true, maxRetries: 5 });
  }
  /** The window is gone. Its folder has only the program, and the next window builds its own. keep: only the tests need the program again. */
  close(keep = false) {
    this.closed = true; this.closePort(); this.faults.close(); this.stop(); clearTimeout(this.showing); boards.delete(this);
    if (this.dir && !keep) this.ended = Promise.all([this.ended, this.work]).then(() => rm(this.dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 })).catch(() => {});
    return this.ended;
  }

  toSketch(line) { if (this.channel?.writable) this.channel.write(`${line}\n`); }
  fromSketch(line) {
    const board = this.circuit, kind = line[0];
    if (kind === 'w') {   // one change of a pin that a chip listens to
      const [, pin, level, time] = line.split(' '), n = +pin;
      board.setLevel(n, +level);
      this.logic.pin(n, board.board.gpio[n].drive, +time);
      if (this.logic.gpio.get(n)?.pure) this.show(); else this.changed();
      return;
    }
    const [, a, b, c, d, e] = line.split(' '), n = +a;
    if (kind === 'k') { if (this.dirty) this.solve(); this.toSketch(`K ${a}`); }
    else if (kind === 'M') { if (!this.real || b !== '1') this.lonely(n); board.setPin(n, { mode: +b, duty: undefined, share: undefined, volts: undefined }); this.logic.pin(n, board.board.gpio[n].drive, +c); this.changed(); }
    else if (kind === 'W') { board.setPin(n, { output: +b, duty: undefined }); this.logic.pin(n, board.board.gpio[n].drive); this.changed(); }
    else if (kind === 'P') { board.setPin(n, { mode: 3, duty: +b, frequency: +c, share: undefined, volts: undefined }); this.changed(); }
    else if (kind === 'F') { if (b !== undefined) { board.setShare(n, +b, +c); this.show(); } else if (board.endShare(n)) this.changed(); }
    else if (kind === 'V') { board.setPin(n, { volts: b === undefined ? undefined : +b / 1000, duty: undefined, share: undefined }); this.changed(); }
    else if (kind === 'S') { this.logic.spi(a, b, c, Buffer.from(e || '', 'hex')); this.show(); }
    else if (kind === 'Z') { if (!this.logic.colors(board.nodeOf(n), Buffer.from(b || '', 'hex'))) this.otherLight(n); this.show(); }
    else if (kind === 'U') { if (+d) this.uarts.set(n, { number: n, rx: +b, tx: +c, baud: +d }); else this.uarts.delete(n); }
    else if (kind === 'u') { const port = this.uarts.get(n); if (port && d !== 'start') { this.logic.toUart(port, Buffer.from(b || '', 'hex'), +c); this.show(); } }   // start: the text of the chip at every start, with 115200 baud. No part waits for that
    else if (kind === 'i') this.sound.port(n, line.split(' ').slice(2));
    else if (kind === 'a') this.sound.play(n, +b, c);
    else if (kind === 'Q') this.toSketch(`J ${a} ${this.answer(b, line.split(' ').slice(3))}`);
    else if (kind === 'B') { if (!this.port?.upload) { this.usb = a === 'usb'; this.sketchBaud = this.usb ? 115200 : n; this.checkBaud(); } }   // a USB socket has no speed: every number is right
    else if (kind === 'H') this.hint(line.slice(2));
    else if (kind === 'l') { board.board.lights = a; this.show(); }   // the matrix on the board
    else if (kind === 'f') this.newProgram = false;
    else if (kind === 'L') { const was = this.wifi; this.wifi = wifiNames[n] || String(n); if (was === 'connected' && this.wifi !== was) this.bridge?.cut(!this.network); if (n === 254 && this.job) names.forget(this); if (n !== 3 || b) names.live(this, n === 3 ? b : ''); this.changed(); }   // visitors of the own network stay
    else if (kind === 'b') this.phone.line(line.slice(2));
    else if (kind === 'h') this.computer.line(line.slice(2));   // USB keyboard and mouse
    else if (kind === 't') can.line(this, line.split(' ').slice(1));
    else if (kind === 'd') datagrams.send(this, n, b, +line.split(' ')[3], Buffer.from(line.split(' ')[4] || '', 'hex'));
    else if (kind === 'm') { names.told(this, line.split(' ').slice(1)); this.show(); }
    else if (kind === 'y') { const { child } = this; names.heard(this, Buffer.from(b || '', 'hex')).then(answer => { if (answer && this.child === child) this.toSketch(`y ${a} ${answer.toString('hex')}`); this.show(); }); }   // real firmware talks to everybody in the network
    else if (kind === 'g' || kind === 'j') this.phone.heard(kind, a);
    else if (kind === 'O') this.openDoor(n);
    else if (kind === 'o') this.closeDoor(n);
    else if (kind === 'A') { this.network = a === undefined ? null : { ssid: Buffer.from(a.slice(1), 'hex').toString(), password: Buffer.from((b || 'p').slice(1), 'hex').toString() }; if (!this.network) this.phone.leaveNetwork(); this.show(); }
    else if (kind === 'n') { for (const other of boards) if (other !== this && other.child && other.room === this.room) other.toSketch(line); }   // ESP-NOW
    else if (kind === 'z') { if (n) { this.closeDoors(); this.network = null; this.setStatus('sleeping', { seconds: b === '-' ? null : +b }); } else this.setStatus('running', { reason: 'deepsleep' }); }   // the emulated chip sleeps and wakes up by itself
    else if (kind === 'v') {   // the answer to a short dip of the voltage. 1: the chip starts again, and all parts lose what they know, too
      if (n) { board.reset(true); this.connectLogic(); this.levels = {}; this.sent = {}; this.sentDevices = new Map(); this.tellExact(true); this.solve(true); }
      this.dipped?.(!!n);
    }
    else if (kind === 'R') { this.sendRouter(); this.tellExact(true); this.solve(true); this.toSketch('G'); }
  }
  /** Small boards do not lead every GPIO of the chip to a pin. A sketch for another board then does nothing at all, and nobody sees why.
   *  The emulated chip says "input" for every pin when it starts. That is not the sketch, so nobody asks here then. */
  lonely(n) {
    const { model, nodeOfGpio } = this.circuit;
    if (range(model.memory).includes(n)) this.hint(`GPIO ${n} belongs to the extra memory (PSRAM) of the ${model.name}. Do not use it. On a real board, this pin is not free.`);
    if (nodeOfGpio.has(n) || [model.inside, model.chip.flash, model.chip.usb].some(pins => range(pins).includes(n))) return;   // for those of the flash memory and of the USB socket the sketch itself has a message
    this.hint(`GPIO ${n} does not lead to a pin of the ${model.name}. Use one of its pins: ${pinsInWords([...model.printed.keys()].join(' '), model)}.`);
  }
  /** RGB_BUILTIN is a number of the ESP32 package. On some boards the light is at another pin. */
  otherLight(n) {
    const { model } = this.circuit, { rgb, name, numbers } = model, meant = numbers?.[n], strip = p => p.type === 'neopixel' && this.circuit.node.get(`${p.id}.din`) === this.circuit.nodeOf(meant);
    if (numbers && this.circuit.parts.some(strip)) this.hint(`The colors go to GPIO ${n}, but the LED strip is at ${pinOf(meant, model)}. Some libraries, for example FastLED, want the GPIO and not the number of the pin. In the sketch, write ${meant} for the pin ${pinOf(meant, model)}.`);
    if (rgb && n === rgb.builtin) this.hint(`RGB_BUILTIN is GPIO ${n}, but the light of the ${name} is at GPIO ${rgb.gpio}. Write rgbLedWrite(${rgb.gpio}, red, green, blue).`);
  }
  /** Another board that the sketch wants to talk to: by its name in the network ("lamp.local"), or by its address. */
  near(name, port) {
    const local = datagrams.offered(this, name, port);
    if (local) return { local };
    const other = this.wifi === 'connected' && names.find(this, name);
    if (!other) return null;
    const { bridge, child, doors } = other.board;
    if (bridge && child && doors.has(port)) return { port: bridge.port, token: bridge.token, from: names.addressOf(this) };
    return /\.local\.?$/i.test(name) ? 'refused' : null;   // a number can also belong to a real device in the network of this computer
  }
  /** Two boards have the same name, see names.mjs. */
  renamed(to) { this.hint(`Another board has the same name, so this board is ${to}.local now. The board with the higher address keeps the name. Real boards do the same, and they do not say it.`); this.show(); }
  hears(message) { if (this.child) this.toSketch(`y 0 ${message.toString('hex')}`); }
  /** A message with UDP for this port of the sketch. group: it went to all that joined this group, or "-". */
  gets(port, ip, from, group, data) { if (this.child) this.toSketch(`d ${port} ${ip} ${from} ${group} ${data.toString('hex')}`); }
  /** The other boards in the network. The emulated chip needs to know which addresses are real devices. */
  neighbours(list) { if (this.child && this.job) this.toSketch(`d = ${list.join(',')}`); }
  /** Questions of the sketch that need an answer from a part, or from another board. */
  /** The program as a file. air: for an update over Wi-Fi. A Raspberry Pi Pico wants the .bin file then, and the Uno R4 WiFi an .ota file. */
  async image(air = false) {
    const { chip, chipId, wifi } = this.circuit.model;
    if (this.made && chip.core && wifi) { const data = keep(this.made, chipId); if (air) return chip.arch === 'ra4m1' ? packUpdate(data) : data; }
    return this.made ? readFile(`${this.made.firmware}${chip.file || '.bin'}`) : pack(this.binary, { chip: this.circuit.model.chipId, name: this.keys || this.project });
  }
  /** A board with a chip of another family has written a new program into its flash memory, and starts again. Which one is it? */
  async updated() {
    if (!this.job) return;
    const { model } = this.circuit, r4 = model.chip.arch === 'ra4m1', file = `${this.flashFile()}${r4 ? '.program' : ''}`, program = await readFile(file), found = keptIn(program, model.chipId), own = r4 && !found ? join(this.dir, 'air', 'sketch.ino') : '';
    if (own) { await mkdir(dirname(own), { recursive: true }); await writeFile(`${own}.bin`, program); }   // the memory of this board is not in a file, so the program needs one
    if (r4) await rm(file, { force: true });
    this.job = found ? { ...found, chip: this.job.chip, rom: this.job.rom } : { ...this.job, firmware: own, symbols: {}, addr2line: '' }; this.newProgram = false;
    this.hint(found ? 'The board runs another program now. It came over Wi-Fi. Start brings back the sketch of this window.' : `The board runs a program now that did not come from this simulator. ${r4 ? 'I2C parts may not work with it, because' : 'Its Wi-Fi does not work here, because'} the simulator does not know where its functions are. Better make the file here: open the new sketch, and choose More, Save the program for an update.`);
  }

  answer(kind, words) {
    if (kind === 'program') {   // a new one is there: its first bytes, its size
      const found = take(Buffer.from(words[0], 'hex'), +words[1], this.circuit.model.chipId), other = 1 - this.running;
      if (found.why) { this.hint(found.why); return ''; }
      this.programs[other] = found; this.boot = other;
      return 'ok';
    }
    if (kind === 'boot') { if (!this.programs[+words[0]]) return ''; this.boot = +words[0]; return 'ok'; }
    if (kind === 'udp') return datagrams.known(this, words[0]) ? '1' : '';
    if (kind === 'mdns') {   // mdns name in hex, or mdns service in hex and "s"
      const text = Buffer.from(words[0] || '', 'hex').toString();
      if (this.wifi !== 'connected') return '';
      if (words[1] !== 's') return text === datagrams.computer(this) ? text : names.find(this, text)?.ip || '';
      return names.services(this, text).slice(0, 20).map(s => [hex(s.name), hex(s.host), s.ip, s.port, hex(s.text.flat().map(t => `${t}\0`).join('')) || '-'].join(',')).join(' ');
    }
    if (kind === 'i2c') {   // sda scl clock address data|- count, and the time of an emulated chip in microseconds
      if (words[6]) this.logic.time = +words[6];
      const [sda, scl, , address, data, count] = words, r = this.logic.i2c(+sda, +scl, +address, data === '-' ? null : Buffer.from(data, 'hex'), +count);
      this.show();
      return `${r.status} ${r.data ? r.data.toString('hex') : ''}`;
    }
    if (kind === 'sd') {   // sck miso mosi cs: is there a card on these pins? Its files are in a folder of this computer
      const [sck, miso, mosi, [cs]] = words.map(pins => pins.split('+').map(n => this.logic.line(this.circuit.nodeOf(+n)))), all = this.circuit.parts.filter(p => p.type === 'sd'), at = (p, pin) => this.logic.line(this.circuit.node.get(`${p.id}.${pin}`));
      const card = all.find(p => at(p, 'cs') === cs);
      if (!card) { this.hint(all.length ? `No SD card has its CS pin at GPIO ${words[3]}.` : 'There is no SD card in the circuit. Add the part "microSD card".'); return '0'; }
      const wrong = [['sck', sck, words[0]], ['miso', miso, words[1]], ['mosi', mosi, words[2]]].find(([pin, nodes]) => !nodes.includes(at(card, pin))), own = wrong?.[0] === 'miso' && words[0].includes('+') ? this.gpioAt(card, 'miso') : undefined;
      if (wrong) { this.hint(own !== undefined ? oneBus(words[1], own) : `${wrong[0].toUpperCase()} of the SD card must be at GPIO ${wrong[2].replaceAll('+', ' or ')}.`); return '0'; }
      if (!card.mem.on) { this.hint('The SD card has no power. Check VCC and GND.'); return '0'; }
      return card.props.size === 'no card' ? '0' : `${parseInt(card.props.size)} ${card.id}`;
    }
    if (kind === 'spi') { const [sck, miso, mosi, , data] = words, r = this.logic.spi(sck, miso, mosi, Buffer.from(data || '', 'hex'), true); this.show(); return r ? r.toString('hex') : ''; }
    return '';
  }

  // ---------- servers in the sketch ----------
  async openDoor(port) {
    if (this.doors.has(port)) return;
    const door = { port, address: null, close() {} }, bridge = this.bridge;
    this.doors.set(port, door);
    const real = await openDoor(process.env.SIMULATOR_HOST || '127.0.0.1', port, socket => { if (this.bridge === bridge && this.child && (this.wifi === 'connected' || this.network)) this.toSketch(`c ${port} ${bridge.visitor(socket, door)}`); else socket.destroy(); });
    if (this.doors.get(port) !== door) return real?.close();   // closed again in the meantime
    if (!real) { this.hint('All addresses for web pages of a board (port 8080 to 8089) are in use. Close other simulator windows.'); return; }
    Object.assign(door, { address: real.port, close: real.close });
    this.show();
  }
  closeDoor(port) { this.doors.get(port)?.close(); this.doors.delete(port); this.show(); }
  closeDoors() { for (const d of this.doors.values()) d.close(); this.doors.clear(); names.forget(this); }

  sendRouter() { const r = this.router; this.toSketch(`N ${+r.on} ${+r.internet} ${Math.round(r.rssi)} s${hex(r.ssid)} p${hex(r.password)}`); }
  setRouter(change) {
    const r = this.router;
    if ('on' in change) r.on = !!change.on;
    if ('internet' in change) r.internet = !!change.internet;
    if ('rssi' in change) r.rssi = Math.max(-95, Math.min(-30, +change.rssi || -52));
    for (const k of ['ssid', 'password']) if (typeof change[k] === 'string') r[k] = change[k].slice(0, k === 'ssid' ? 32 : 63);
    if (!r.on || !r.internet) this.bridge?.cut(!r.on && !this.network);
    this.sendRouter(); this.changed();
  }

  /** Many changes in a short time become one calculation. */
  changed() { this.dirty = true; if (this.pending) return; this.pending = true; setImmediate(() => { this.pending = false; if (this.dirty) this.solve(); }); }
  solve(all = false) {
    this.dirty = false;
    if (all) this.sentDevices = new Map();   // the sketch has just started. What was sent before did not reach it
    const { pins, devices, faults } = this.circuit.solve();
    this.logic.volts(this.circuit);
    if (this.child) {
      for (const [n, p] of Object.entries(pins)) {
        const old = this.sent[n], answer = this.logic.answer(+n), mv = answer !== undefined ? answer * 1000 * highOf(this.circuit.model.chip) : p.floating ? -1 : Math.max(0, Math.round(p.mv));
        const level = answer ?? (this.real && this.unwired.has(+n) ? 2 : p.level);   // nothing is connected: the emulated chip knows its own pull resistors, and must not wait for us
        if (all || !old || old.level !== level) this.toSketch(`D ${n} ${level}`);
        if (all || !old || old.mv !== mv) this.toSketch(`A ${n} ${mv}`);
        this.sent[n] = { level, mv };
      }
      this.tellDevices(devices);
    } else if (this.sleeping) this.checkWake(pins);
    for (const f of faults) this.hint(f);
    this.show();
  }
  /** Sensors with an own timing are simulated inside of the sketch process. Here it learns which pins they have, and their values. */
  tellDevices(devices) {
    const now = new Map();   // key → [line, line that takes it back]
    for (const d of devices) {
      if (d.kind === 'dht22') now.set(`T ${d.pin}`, [`T ${d.pin} ${d.values.map(v => (+v).toFixed(1)).join(' ')} ${d.old ? 11 : 22}`, `U ${d.pin}`]);
      else if (d.kind === 'ds18b20') { const key = `O ${d.pin}`; now.set(key, [`${now.get(key)?.[0] || key} ${d.id}:${(+d.celsius).toFixed(4)}`, `${key} -`]); }
      else if (d.kind === 'hcsr04') now.set(`Q ${d.trigger}`, [`Q ${d.trigger} ${d.echo} ${(+d.centimeters).toFixed(1)}`, `Q ${d.trigger} -1 0`]);
      else if (d.kind === 'microphone') now.set(`M ${d.data} ${d.side}`, [`M ${d.data} ${d.side} ${d.clk} ${d.ws} ${d.pdm} ${d.db} ${d.hz} ${d.offset} ${d.claps}`, `M ${d.data} ${d.side}`]);
      else if (d.kind === 'touch') now.set(`C ${d.pin}`, [`C ${d.pin} ${d.value}`, `C ${d.pin} -1`]);
    }
    if (this.job) now.set('s', [this.cards(), 's']);
    for (const [key, [line]] of now) if (this.sentDevices.get(key)?.[0] !== line) this.toSketch(line);
    for (const [key, [, end]] of this.sentDevices) if (!now.has(key)) this.toSketch(end);
    this.sentDevices = now;
  }
  /** The GPIO at a pin of a part, or undefined. */
  gpioAt(p, pin) { const k = this.logic.line(this.circuit.node.get(`${p.id}.${pin}`)); return Object.keys(this.circuit.board.gpio).map(Number).find(n => this.logic.line(this.circuit.nodeOf(n)) === k); }
  /** The real firmware talks with a memory card itself, so it must know which pins the cards have: cs, sck, mosi, miso, name, size. */
  cards() {
    const card = p => { if (p.type !== 'sd' || !p.mem.on || p.props.size === 'no card') return ''; const at = ['cs', 'sck', 'mosi', 'miso'].map(pin => this.gpioAt(p, pin)); return at.includes(undefined) ? '' : `${at},${p.id},${parseInt(p.props.size)}`; };
    return ['s', ...this.circuit.parts.map(card).filter(Boolean)].join(' ');
  }
  /** Text that a display or a terminal shows can have a key in it. */
  covered(view) { if (!this.secrets || !Object.values(view).some(v => typeof v === 'string' || Array.isArray(v))) return view; return Object.fromEntries(Object.entries(view).map(([k, v]) => [k, k === 'image' ? v : typeof v === 'string' ? this.secrets.mask(v) : Array.isArray(v) ? v.map(x => typeof x === 'string' ? this.secrets.mask(x) : x) : v])); }
  state() {
    return { doors: [...this.doors.values()].filter(d => d.address && (this.wifi === 'connected' || this.network)).map(d => ({ port: d.port, address: d.address })), name: names.nameOf(this), network: this.network?.ssid ?? null, phone: this.phone.view, computer: this.computer.view, status: this.status, wifi: this.wifi, router: this.router, monitorBaud: this.monitorBaud, sketchBaud: this.sketchBaud, levels: this.circuit.board.levels || {},
      parts: Object.fromEntries(this.circuit.parts.map(p => [p.id, { view: this.covered(p.view), input: p.hand || p.input }])), faults: this.faults.list, real: !!this.real, port: this.port?.state ?? null };
  }
  show() { if (this.showing) return; this.showing = setTimeout(() => { this.showing = null; this.circuit.picture(this.logic); this.say('state', this.news()); if (this.circuit.pictureTaken()) this.changed(); }, 30); }
  /** For the page: only the parts that changed since the last time. */
  news() {
    const { phone, computer, parts, ...all } = this.state(), changed = (id, value) => { const text = JSON.stringify(value); if (this.told.get(id) === text) return false; this.told.set(id, text); return true; };
    return { ...all, parts: Object.fromEntries(Object.entries(parts).filter(([id, s]) => changed(id, s))), ...(changed('phone of the page', phone) ? { phone } : {}), ...(changed('computer at the USB port', computer) ? { computer } : {}) };
  }

  setInput(id, key, value) {
    const p = this.circuit.byId.get(id), to = p?.hand || p?.input;   // hand: what the user sets, while a fault hides it from the part
    if (!p || !(key in p.input)) return;
    to[key] = typeof to[key] === 'boolean' ? !!value : typeof to[key] === 'string' ? String(value).slice(0, 500) : +value || 0;
    if (p.api && !p.hand) parts[p.type].onInput?.(p, key, p.api);
    if (key === 'boot' && p === this.circuit.board && this.circuit.model.chip.arch === 'rp2') this.toSketch(`D 99 ${+!p.input.boot}`);   // BOOTSEL hangs on the flash memory and not on a pin: BOOTSEL.pressed() in the sketch
    this.changed();
  }
  pulse(id, key) {
    const p = this.circuit.byId.get(id);
    if (!p || !(key in p.input)) return;
    clearTimeout(p.pulse);
    this.setInput(id, key, true);
    p.pulse = setTimeout(() => this.setInput(id, key, false), (+p.props.hold || 1) * 1000);
  }
  /** Do the sketch and the Serial Monitor use different speeds? */
  get apart() { return !!this.sketchBaud && !this.usb && this.sketchBaud !== this.monitorBaud; }
  serialIn(text) { if (this.child && this.sketchBaud) this.child.stdin.write(this.apart ? nonsense(text) : text); }
  setBaud(baud) { this.monitorBaud = +baud || 115200; this.checkBaud(); this.show(); }
  checkBaud() {
    const wrong = this.apart ? `The sketch sends with ${this.sketchBaud} baud, but the Serial Monitor listens with ${this.monitorBaud}.` : '';
    if (this.speedHint && this.speedHint !== wrong) this.hintOver(this.speedHint);
    this.speedHint = wrong;
    if (wrong) this.hint(wrong);
  }
  serialOut(text, own = false) {
    if (!own && this.apart) text = nonsense(text);
    this.tell(text, own);
  }
  print(text) {
    if (!text) return;
    const half = this.half; this.half = text.endsWith('\r');   // the two signs at the end of a line can come one after the other
    text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (half && text[0] === '\n' && !(text = text.slice(1))) return;
    this.log = (this.log + text).slice(-100000);
    this.say('serial', { text });
  }
}
