// One board: builds the sketch, runs it, and connects it with its circuit. Each browser window has its own.
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdir, rm } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { build, cache, home } from './build.mjs';
import { parts } from '../parts/index.mjs';
import { Circuit } from './circuit.mjs';
import { Faults } from './faults.mjs';
import { eraseFiles, flash, folderOf, uploadFiles } from './files.mjs';
import { Logic } from './logic.mjs';
import { openBridge, openDoor } from './netbridge.mjs';
import { Phone } from './phone.mjs';
import { loadSecrets } from './secrets.mjs';

const reasons = { power: 1, button: 1, software: 3, crash: 4, watchdog: 6, deepsleep: 8, brownout: 9 };
const wakes = { ext0: 2, ext1: 3, timer: 4, touch: 5 };
const boards = new Set();   // all sessions, for messages from board to board
const wifiNames = { 254: 'off', 0: 'idle', 1: 'network not found', 3: 'connected', 4: 'wrong password', 5: 'connection lost', 6: 'connecting' };
/** Why a program ended without wanting to. Windows has numbers instead of signals. */
export function crashReason(code, signal, windows = process.platform === 'win32') {
  const kind = signal || (windows && { 0xC0000005: 'SIGSEGV', 0xC0000094: 'SIGFPE', 0xC00000FD: 'STACK', 0xC0000409: 'SIGABRT', 3: 'SIGABRT' }[code]) || (windows && code >= 0x80000000 && `Code 0x${code.toString(16)}`);
  return kind && ({ SIGSEGV: 'It used memory that it does not own (for example an array index that is too big).', SIGBUS: 'It used memory that it does not own.', SIGFPE: 'It divided by zero.',
    SIGABRT: 'It stopped itself with abort().', STACK: 'A function called itself again and again, or its local variables are too big.' }[kind] || `${kind}.`);
}
const hex = s => Buffer.from(String(s)).toString('hex');

/** At the wrong speed the real board and the real Serial Monitor read other signs, and not all of them. */
const nonsense = text => [...text].filter((_, i) => i % 3 === 0).map(c => '�x⸮&~³¡'[c.codePointAt(0) % 7]).join('');

/** Where a program with "npm test -- --memory" writes what it finds. */
const checks = project => { const log = join(home, '.cache', 'checks', project); return { ASAN_OPTIONS: `log_path=${log}:detect_leaks=0:abort_on_error=0`, UBSAN_OPTIONS: `log_path=${log}:print_stacktrace=1`, TSAN_OPTIONS: `log_path=${log}` }; };

export class Session extends EventEmitter {
  constructor(id, project) {
    super();
    this.id = id; this.project = project.replace(/[^\w-]/g, '') || 'sketch';
    this.router = { on: true, internet: true, rssi: -52, ssid: 'Simulator-WiFi', password: '12345678' };
    this.servers = {};   // only for tests: { 'name:port': { host, port, rejectUnauthorized } }
    this.monitorBaud = 115200; this.sketchBaud = 0;
    this.status = 'stopped'; this.wifi = 'off'; this.hints = []; this.levels = {}; this.crashes = [];
    this.circuit = new Circuit(); this.pending = this.dirty = false; this.log = '';
    this.told = new Map(); this.uarts = new Map(); this.doors = new Map(); this.network = null; this.exact = new Set(); this.sent = {}; this.sentDevices = new Map();
    this.number = 1; while ([...boards].some(b => b.number === this.number)) this.number++;   // each board has its own MAC address
    boards.add(this);
    const session = this;
    this.phone = new Phone({ number: this.number, send: line => this.toSketch(line), mask: t => session.secrets ? session.secrets.mask(t) : t, cover: b => session.secrets ? session.secrets.cover(b) : b, changed: () => this.show() });
    this.faults = new Faults(this);
    this.connectLogic();
  }
  setCircuit(json) {
    const old = this.circuit;
    this.circuit = new Circuit(json); this.told.clear();   // the page draws the parts again
    this.circuit.board.gpio = old.board.gpio;
    for (const p of this.circuit.parts) { const before = old.byId.get(p.id); if (before?.type === p.type) { p.mem = before.mem; p.kept = before.kept; } }   // a part that was only moved keeps its memory
    this.faults.carry();
    this.connectLogic();
    this.changed();
  }
  connectLogic() {
    this.logic = new Logic(this.circuit, { send: line => this.toSketch(line), hint: text => this.hint(text), changed: () => this.changed(), show: () => this.show(), ports: () => this.uarts.values(),
      level: (n, level) => { if (this.sent[n]?.level !== level) { this.toSketch(`D ${n} ${level}`); this.sent[n] = { ...this.sent[n], level }; } } });
    if (this.child) this.tellExact();
  }
  /** Which pins must report every change, and if a chip answers on an SPI bus. */
  tellExact(all = false) {
    const now = this.logic.exact;
    for (const n of now) if (all || !this.exact.has(n)) this.toSketch(`E ${n} 1`);
    for (const n of this.exact) if (!now.has(n)) this.toSketch(`E ${n} 0`);
    if (all || this.answers !== this.logic.answers) this.toSketch(`Y ${+this.logic.answers}`);
    this.exact = now; this.answers = this.logic.answers;
  }
  say(type, data) { this.emit('event', { type, ...data }); }
  setStatus(status, extra = {}) { this.status = status; this.say('status', { status, ...extra }); }
  hint(text) { text = this.secrets ? this.secrets.mask(text) : text; if (this.hints.includes(text)) return; this.hints.push(text); this.say('hint', { text }); }
  hintOver(text) { this.hints = this.hints.filter(h => h !== text); this.say('hintOver', { text }); }

  /** Builds the sketch and starts it. With { start: false } it only builds. */
  async run(files, { start = true } = {}) {
    const turn = this.turn = (this.turn || 0) + 1;
    this.stop(false);
    this.hints = []; this.crashes = []; this.log = '';
    this.secrets = await loadSecrets(this.keys || this.project, this.agent);
    const dir = this.dir = join(cache, 'sketches', `${this.project}-${this.id.replace(/\W/g, '')}`);
    await this.ended;   // Windows cannot replace a program that still runs
    await mkdir(dir, { recursive: true });
    this.setStatus('building', { text: 'Building' });
    let count = 0;
    const result = await build({ ...files, 'arduino_secrets.h': this.secrets.text }, dir, (step, file) => { if (file) count++; this.say('progress', { step, count }); });
    if (turn !== this.turn) return { ok: false, cancelled: true };
    for (const m of result.errors || []) {
      const name = /undeclared|not declared/.test(m.text) && /'(SECRET_\w+)'/.exec(m.text)?.[1];
      if (name) m.text = `${name} is missing in the file ${this.secrets.file}. Add this line there: #define ${name} "your value"`;
    }
    for (const m of [...(result.errors || []), ...(result.warnings || [])]) m.text = this.secrets.mask(m.text);
    this.say('build', { ok: result.ok, seconds: result.seconds, errors: result.errors, warnings: result.warnings || [], libraries: result.libraries });
    if (!result.ok) { this.setStatus('error'); return result; }
    this.binary = result.binary;
    const files_ = await uploadFiles(this.project, this.source, this.circuit.parts.filter(p => p.type === 'sd').map(p => p.id));
    if (files_.length) this.serialOut(`--- Copied to the board: ${files_.join(', ').slice(0, 300)} ---\n`, true);
    if (start) await this.start('power'); else this.setStatus('stopped');
    return result;
  }

  async start(reason, wake = {}) {
    this.circuit.reset(reason === 'power' || reason === 'brownout');
    this.connectLogic();
    this.levels = {}; this.sent = {}; this.sentDevices = new Map(); this.sketchBaud = 0; this.wifi = 'off'; this.uarts.clear(); this.closeDoors(); this.network = null; this.sleeping = null; this.phone.reset();
    const turn = this.turn;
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
    }, (name, port) => this.servers[`${name}:${port}`], () => this.secrets.coverStream(), () => [...this.doors.values()], () => this.faults.late);
    await Promise.all([bridge.ready, mkdir(folderOf(this.project), { recursive: true })]);
    if (turn !== this.turn) return bridge.close();   // somebody pressed Stop in the meantime
    this.bridge = bridge;
    try { child = spawn(this.binary, [], { stdio: 'pipe', cwd: this.dir, windowsHide: true,
      env: { PATH: process.env.PATH, HOME: this.dir, SIM_PORT: String(bridge.port), SIM_TOKEN: bridge.token, SIM_NVS: relative(this.dir, join(flash, `${this.project}.txt`)), SIM_FILES: relative(this.dir, folderOf(this.project)), SIM_RESET_REASON: String(reasons[reason] || 0), SIM_RTC: 'rtc-memory', SIM_BOARD: String(this.number), ...wake,
        ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}), ...(process.env.TZ ? { TZ: process.env.TZ } : {}), ...(process.env.SIMULATOR_CHECK ? checks(this.project) : {}) } }); } catch (e) { return this.refused(e); }
    this.child = child;
    this.startedAt = Date.now();
    const decoder = new StringDecoder('utf8');
    child.stdout.on('data', d => this.serialOut(decoder.write(d)));
    child.stderr.on('data', d => this.hint(`The sketch stopped with a message: ${String(d).slice(0, 300)}`));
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
    this.setStatus('running', { reason });
    this.serialOut(`\n--- Board started: ${{ power: 'power on', button: 'EN button', software: 'restart by the sketch', crash: 'after a crash', watchdog: 'restart by the watchdog', deepsleep: 'woke up from deep sleep', brownout: 'restart because the voltage was too low (brownout)' }[reason]} ---\n`, true);
    clearInterval(this.ticker);
    this.ticker = setInterval(() => this.logic.tick(), 50);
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
    this.closeDoors(); this.phone.reset(); clearInterval(this.ticker);
    if (!reason) { this.setStatus('stopped'); return; }
    if (reason.startsWith('sleep')) return this.sleep(reason.split(' ').slice(1));
    this.crashes = [...this.crashes.filter(t => Date.now() - t < 10000), Date.now()];
    if (this.crashes.length > 6) { this.hint('The board restarted again and again, so the simulation was stopped.'); this.setStatus('stopped'); return; }
    this.timer = setTimeout(() => this.start(reason).catch(e => this.refused(e)), 500);
  }
  /** Deep sleep: the program has ended, and the board waits for the timer or for a pin. sources: "timer:microseconds", "ext0:pin:level:mode", "ext1:pin:any-high:mode", "touch:pin:limit:channel" */
  sleep(sources) {
    this.sleeping = sources.map(s => { const [kind, ...v] = s.split(':'); return { kind, v: v.map(Number) }; });
    this.circuit.reset(false);
    this.connectLogic();
    for (const { kind, v } of this.sleeping) if (kind === 'ext0' || kind === 'ext1') this.circuit.setPin(v[0], { mode: v[2] & 12 | 1 });   // pull-up and pull-down go on working
    const timer = this.sleeping.find(s => s.kind === 'timer');
    if (timer) this.timer = setTimeout(() => this.wake('timer'), Math.min(timer.v[0] / 1000, 2 ** 31 - 1));
    this.wifi = 'off';
    this.setStatus('sleeping', { seconds: timer ? timer.v[0] / 1e6 : null });
    this.solve();
  }
  checkWake(pins) {
    const level = n => pins[n]?.level, ext1 = this.sleeping.filter(s => s.kind === 'ext1'), high = ext1.filter(({ v }) => level(v[0]) === 1);
    for (const { kind, v } of this.sleeping) {
      if (kind === 'ext0' && level(v[0]) === v[1]) return this.wake('ext0');
      if (kind === 'touch' && this.touched(v[0]) && 12 < v[1]) return this.wake('touch', v[2]);
    }
    if (ext1.length && ext1[0].v[1] ? high.length : ext1.length && ext1.every(({ v }) => level(v[0]) === 0)) this.wake('ext1', (high.length ? high : ext1).reduce((sum, { v }) => sum + 2n ** BigInt(v[0]), 0n));
  }
  touched(n) { return this.circuit.parts.some(p => (parts[p.type].device?.({ ...this.circuit.reader(p, this.circuit.result) }, p) || []).some(d => d.kind === 'touch' && d.pin === n && d.value < 30)); }
  wake(why, pins = 0) {
    this.sleeping = null;
    clearTimeout(this.timer);
    this.start('deepsleep', { SIM_WAKE: String(wakes[why]), SIM_WAKE_PINS: String(pins) }).catch(e => this.refused(e));
  }
  restart() { if (!this.binary) return; this.stop(false); return this.start('button'); }
  /** The voltage falls for a moment. The board starts again, and nothing in the memory is left, also not in the parts. */
  async dip() {
    const { turn } = this;
    if (!['running', 'sleeping'].includes(this.status)) throw new Error('the board is not running');
    this.stop(false);
    await rm(join(this.dir, 'rtc-memory'), { force: true });
    if (turn === this.turn) await this.start('brownout');
  }
  stop(tell = true) {
    clearTimeout(this.timer); clearInterval(this.ticker); this.sleeping = null; this.closeDoors(); this.network = null; this.phone.reset();
    const child = this.child, channel = this.channel; this.child = null; this.channel = null;
    if (child) { child.kill('SIGKILL'); channel?.destroy(); this.bridge.close(); }
    this.circuit.reset(tell); this.connectLogic(); this.wifi = 'off'; this.changed();
    if (tell) { this.turn = (this.turn || 0) + 1; this.setStatus('stopped'); }
  }
  /** card: true deletes the files on the memory cards, too. Only for the boards of tests. */
  async eraseFlash(card = false) { this.stop(); await rm(join(flash, `${this.project}.txt`), { force: true }); await eraseFiles(this.project); if (card) await rm(folderOf(this.project), { recursive: true, force: true, maxRetries: 5 }); }
  close() { this.faults.close(); this.stop(); clearTimeout(this.showing); boards.delete(this); }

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
    else if (kind === 'M') { board.setPin(n, { mode: +b, duty: undefined, share: undefined, volts: undefined }); this.logic.pin(n, board.board.gpio[n].drive, +c); this.changed(); }
    else if (kind === 'W') { board.setPin(n, { output: +b, duty: undefined }); this.logic.pin(n, board.board.gpio[n].drive); this.changed(); }
    else if (kind === 'P') { board.setPin(n, { mode: 3, duty: +b, frequency: +c, share: undefined, volts: undefined }); this.changed(); }
    else if (kind === 'F') { if (b !== undefined) { board.setShare(n, +b, +c); this.show(); } else if (board.endShare(n)) this.changed(); }
    else if (kind === 'V') { board.setPin(n, { volts: b === undefined ? undefined : +b / 1000, duty: undefined, share: undefined }); this.changed(); }
    else if (kind === 'S') { this.logic.spi(n, +b, +c, Buffer.from(e || '', 'hex')); this.show(); }
    else if (kind === 'Z') { this.logic.colors(board.nodeOf(n), Buffer.from(b || '', 'hex')); this.show(); }
    else if (kind === 'U') { if (+d) this.uarts.set(n, { number: n, rx: +b, tx: +c, baud: +d }); else this.uarts.delete(n); }
    else if (kind === 'u') { const port = this.uarts.get(n); if (port) { this.logic.toUart(port, Buffer.from(b || '', 'hex')); this.show(); } }
    else if (kind === 'Q') this.toSketch(`J ${a} ${this.answer(b, line.split(' ').slice(3))}`);
    else if (kind === 'B') { this.sketchBaud = n; this.checkBaud(); }
    else if (kind === 'H') this.hint(line.slice(2));
    else if (kind === 'L') { const was = this.wifi; this.wifi = wifiNames[n] || String(n); if (was === 'connected' && this.wifi !== was) this.bridge?.cut(!this.network); this.changed(); }   // visitors of the own network stay
    else if (kind === 'b') this.phone.line(line.slice(2));
    else if (kind === 'O') this.openDoor(n);
    else if (kind === 'o') this.closeDoor(n);
    else if (kind === 'A') { this.network = a === undefined ? null : { ssid: Buffer.from(a.slice(1), 'hex').toString(), password: Buffer.from((b || 'p').slice(1), 'hex').toString() }; this.show(); }
    else if (kind === 'n') { for (const other of boards) if (other !== this && other.child) other.toSketch(line); }   // ESP-NOW
    else if (kind === 'R') { this.sendRouter(); this.tellExact(true); this.solve(true); this.toSketch('G'); }
  }
  /** Questions of the sketch that need an answer from a part. */
  answer(kind, words) {
    if (kind === 'i2c') {   // sda scl clock address data|- count
      const [sda, scl, , address, data, count] = words, r = this.logic.i2c(+sda, +scl, +address, data === '-' ? null : Buffer.from(data, 'hex'), +count);
      this.show();
      return `${r.status} ${r.data ? r.data.toString('hex') : ''}`;
    }
    if (kind === 'sd') {   // sck miso mosi cs: is there a card on these pins? Its files are in a folder of this computer
      const [sck, miso, mosi, cs] = words.map(n => this.logic.line(this.circuit.nodeOf(+n))), all = this.circuit.parts.filter(p => p.type === 'sd'), at = (p, pin) => this.logic.line(this.circuit.node.get(`${p.id}.${pin}`));
      const card = all.find(p => at(p, 'cs') === cs);
      if (!card) { this.hint(all.length ? `No SD card has its CS pin at GPIO ${words[3]}.` : 'There is no SD card in the circuit. Add the part "microSD card".'); return '0'; }
      const wrong = [['sck', sck, words[0]], ['miso', miso, words[1]], ['mosi', mosi, words[2]]].find(([pin, node]) => at(card, pin) !== node);
      if (wrong) { this.hint(`${wrong[0].toUpperCase()} of the SD card must be at GPIO ${wrong[2]}.`); return '0'; }
      if (!card.mem.on) { this.hint('The SD card has no power. Check VCC and GND.'); return '0'; }
      return card.props.size === 'no card' ? '0' : `${parseInt(card.props.size)} ${card.id}`;
    }
    if (kind === 'spi') { const [sck, miso, mosi, , data] = words, r = this.logic.spi(+sck, +miso, +mosi, Buffer.from(data || '', 'hex'), true); this.show(); return r ? r.toString('hex') : ''; }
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
  closeDoors() { for (const d of this.doors.values()) d.close(); this.doors.clear(); }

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
    const { pins, devices, faults } = this.circuit.solve();
    this.logic.volts(this.circuit);
    if (this.child) {
      for (const [n, p] of Object.entries(pins)) {
        const old = this.sent[n], mv = p.floating ? -1 : Math.max(0, Math.round(p.mv));
        if (all || !old || old.level !== p.level) this.toSketch(`D ${n} ${p.level}`);
        if (all || !old || old.mv !== mv) this.toSketch(`A ${n} ${mv}`);
        this.sent[n] = { level: p.level, mv };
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
      else if (d.kind === 'touch') now.set(`C ${d.pin}`, [`C ${d.pin} ${d.value}`, `C ${d.pin} -1`]);
    }
    for (const [key, [line]] of now) if (this.sentDevices.get(key)?.[0] !== line) this.toSketch(line);
    for (const [key, [, end]] of this.sentDevices) if (!now.has(key)) this.toSketch(end);
    this.sentDevices = now;
  }
  /** Text that a display or a terminal shows can have a key in it. */
  covered(view) { if (!this.secrets || !Object.values(view).some(v => typeof v === 'string' || Array.isArray(v))) return view; return Object.fromEntries(Object.entries(view).map(([k, v]) => [k, k === 'image' ? v : typeof v === 'string' ? this.secrets.mask(v) : Array.isArray(v) ? v.map(x => typeof x === 'string' ? this.secrets.mask(x) : x) : v])); }
  state() {
    return { doors: [...this.doors.values()].filter(d => d.address && (this.wifi === 'connected' || this.network)).map(d => ({ port: d.port, address: d.address })), network: this.network?.ssid ?? null, phone: this.phone.view, status: this.status, wifi: this.wifi, router: this.router, monitorBaud: this.monitorBaud, sketchBaud: this.sketchBaud, levels: this.circuit.board.levels || {},
      parts: Object.fromEntries(this.circuit.parts.map(p => [p.id, { view: this.covered(p.view), input: p.hand || p.input }])), faults: this.faults.list };
  }
  show() { if (this.showing) return; this.showing = setTimeout(() => { this.showing = null; this.circuit.picture(this.logic); this.say('state', this.news()); if (this.circuit.pictureTaken()) this.changed(); }, 30); }
  /** For the page: only the parts that changed since the last time. */
  news() {
    const { phone, parts, ...all } = this.state(), changed = (id, value) => { const text = JSON.stringify(value); if (this.told.get(id) === text) return false; this.told.set(id, text); return true; };
    return { ...all, parts: Object.fromEntries(Object.entries(parts).filter(([id, s]) => changed(id, s))), ...(changed('phone of the page', phone) ? { phone } : {}) };
  }

  setInput(id, key, value) {
    const p = this.circuit.byId.get(id), to = p?.hand || p?.input;   // hand: what the user sets, while a fault hides it from the part
    if (!p || !(key in p.input)) return;
    to[key] = typeof to[key] === 'boolean' ? !!value : typeof to[key] === 'string' ? String(value).slice(0, 500) : +value || 0;
    if (p.api && !p.hand) parts[p.type].onInput?.(p, key, p.api);
    this.changed();
  }
  pulse(id, key) {
    const p = this.circuit.byId.get(id);
    if (!p || !(key in p.input)) return;
    clearTimeout(p.pulse);
    this.setInput(id, key, true);
    p.pulse = setTimeout(() => this.setInput(id, key, false), (+p.props.hold || 1) * 1000);
  }
  serialIn(text) { if (this.child && this.sketchBaud) this.child.stdin.write(this.sketchBaud === this.monitorBaud ? text : nonsense(text)); }
  setBaud(baud) { this.monitorBaud = +baud || 115200; this.checkBaud(); this.show(); }
  checkBaud() {
    const wrong = this.sketchBaud && this.sketchBaud !== this.monitorBaud ? `The sketch sends with ${this.sketchBaud} baud, but the Serial Monitor listens with ${this.monitorBaud}.` : '';
    if (this.speedHint && this.speedHint !== wrong) this.hintOver(this.speedHint);
    this.speedHint = wrong;
    if (wrong) this.hint(wrong);
  }
  serialOut(text, own = false) {
    if (!own && this.sketchBaud && this.sketchBaud !== this.monitorBaud) text = nonsense(text);
    // A key can arrive in pieces. Letters that may be the start of one wait for the rest.
    clearTimeout(this.waiting);
    text = this.secrets.mask((this.held || '') + text);
    const open = own ? 0 : this.secrets.openEnd(text);
    this.held = open ? text.slice(-open) : '';
    if (open) { text = text.slice(0, -open); this.waiting = setTimeout(() => { const t = this.held; this.held = ''; this.print(t.length < 4 ? t : '••••'); }, 1000); }
    this.print(text);
  }
  print(text) {
    if (!text) return;
    text = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    this.log = (this.log + text).slice(-100000);
    this.say('serial', { text });
  }
}
