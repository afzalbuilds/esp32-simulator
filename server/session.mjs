// One board: builds the sketch, runs it, and connects it with its circuit. Each browser window has its own.
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { mkdir, rm } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { build, root } from './build.mjs';
import { Circuit } from './circuit.mjs';
import { openBridge } from './netbridge.mjs';
import { loadSecrets } from './secrets.mjs';

const reasons = { power: 1, button: 1, software: 3, crash: 4, watchdog: 6 };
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

export class Session extends EventEmitter {
  constructor(id, project) {
    super();
    this.id = id; this.project = project.replace(/[^\w-]/g, '') || 'sketch';
    this.router = { on: true, internet: true, rssi: -52, ssid: 'Simulator-WiFi', password: '12345678' };
    this.servers = {};   // only for tests: { 'name:port': { host, port, rejectUnauthorized } }
    this.monitorBaud = 115200; this.sketchBaud = 0;
    this.status = 'stopped'; this.wifi = 'off'; this.hints = []; this.levels = {}; this.crashes = [];
    this.circuit = new Circuit(); this.pending = false; this.log = '';
  }
  setCircuit(json) {
    const old = this.circuit;
    this.circuit = new Circuit(json);
    this.circuit.board.gpio = old.board.gpio;
    this.changed();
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
    this.secrets = await loadSecrets(this.project);
    const dir = this.dir = join(root, '.cache', 'sketches', `${this.project}-${this.id.replace(/\W/g, '')}`);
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
    if (start) await this.start('power'); else this.setStatus('stopped');
    return result;
  }

  async start(reason) {
    this.circuit.reset();
    this.levels = {}; this.sent = {}; this.sentDevices = new Map(); this.sketchBaud = 0; this.wifi = 'off';
    const turn = this.turn, nvs = join(root, '.cache', 'flash');
    let child, rest = '', next = null;
    // The sketch checks its own Wi-Fi state. Asking for it here would be too early: that message may still be on the way.
    const bridge = openBridge(() => this.router.on && this.router.internet, channel => {
      if (this.child !== child) return channel.destroy();
      this.channel = channel;
      channel.setEncoding('utf8');
      channel.on('data', d => { const lines = (rest + d).split('\n'); rest = lines.pop(); for (const l of lines) { if (l[0] === 'X') next = l.slice(2); else if (this.child === child) this.fromSketch(l); } });
      channel.resume();
    }, (name, port) => this.servers[`${name}:${port}`]);
    await Promise.all([bridge.ready, mkdir(nvs, { recursive: true })]);
    if (turn !== this.turn) return bridge.close();   // somebody pressed Stop in the meantime
    this.bridge = bridge;
    try { child = spawn(this.binary, [], { stdio: 'pipe', cwd: this.dir, windowsHide: true,
      env: { PATH: process.env.PATH, HOME: this.dir, SIM_PORT: String(bridge.port), SIM_TOKEN: bridge.token, SIM_NVS: relative(this.dir, join(nvs, `${this.project}.txt`)), SIM_RESET_REASON: String(reasons[reason] || 0),
        ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}), ...(process.env.TZ ? { TZ: process.env.TZ } : {}) } }); } catch (e) { return this.refused(e); }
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
    this.serialOut(`\n--- Board started: ${{ power: 'power on', button: 'EN button', software: 'restart by the sketch', crash: 'after a crash', watchdog: 'restart by the watchdog' }[reason]} ---\n`, true);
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
    if (!reason) { this.setStatus('stopped'); return; }
    this.crashes = [...this.crashes.filter(t => Date.now() - t < 10000), Date.now()];
    if (this.crashes.length > 6) { this.hint('The board restarted again and again, so the simulation was stopped.'); this.setStatus('stopped'); return; }
    this.timer = setTimeout(() => this.start(reason).catch(e => this.refused(e)), 500);
  }
  restart() { if (!this.binary) return; this.stop(false); return this.start('button'); }
  stop(tell = true) {
    clearTimeout(this.timer);
    const child = this.child, channel = this.channel; this.child = null; this.channel = null;
    if (child) { child.kill('SIGKILL'); channel?.destroy(); this.bridge.close(); }
    this.circuit.reset(); this.wifi = 'off'; this.changed();
    if (tell) { this.turn = (this.turn || 0) + 1; this.setStatus('stopped'); }
  }
  async eraseFlash() { this.stop(); await rm(join(root, '.cache', 'flash', `${this.project}.txt`), { force: true }); }
  close() { this.stop(); }

  toSketch(line) { if (this.channel?.writable) this.channel.write(`${line}\n`); }
  fromSketch(line) {
    const [kind, a, b, c] = line.split(' '), n = +a, board = this.circuit;
    if (kind === 'M') { board.setPin(n, { mode: +b, duty: undefined, share: undefined }); this.solve(); this.toSketch(`K ${c}`); }
    else if (kind === 'W') { board.setPin(n, { output: +b, duty: undefined }); this.changed(); }
    else if (kind === 'P') { board.setPin(n, { mode: 3, duty: +b, frequency: +c, share: undefined }); this.changed(); }
    else if (kind === 'F') { const on = b !== undefined; board.setPin(n, { share: on ? +b : undefined, hertz: +c }); if (on) this.show(); else this.changed(); }
    else if (kind === 'B') { this.sketchBaud = n; this.checkBaud(); }
    else if (kind === 'H') this.hint(line.slice(2));
    else if (kind === 'L') { this.wifi = wifiNames[n] || String(n); if (this.wifi !== 'connected') this.bridge?.cut(); this.changed(); }
    else if (kind === 'R') { this.sendRouter(); this.solve(true); this.toSketch('G'); }
  }
  sendRouter() { const r = this.router; this.toSketch(`N ${+r.on} ${+r.internet} ${Math.round(r.rssi)} s${hex(r.ssid)} p${hex(r.password)}`); }
  setRouter(change) {
    const r = this.router;
    if ('on' in change) r.on = !!change.on;
    if ('internet' in change) r.internet = !!change.internet;
    if ('rssi' in change) r.rssi = Math.max(-95, Math.min(-30, +change.rssi || -52));
    for (const k of ['ssid', 'password']) if (typeof change[k] === 'string') r[k] = change[k].slice(0, k === 'ssid' ? 32 : 63);
    if (!r.on || !r.internet) this.bridge?.cut();
    this.sendRouter(); this.changed();
  }

  /** Many changes in a short time become one calculation. */
  changed() { if (this.pending) return; this.pending = true; setImmediate(() => { this.pending = false; this.solve(); }); }
  solve(all = false) {
    const { pins, devices, faults } = this.circuit.solve();
    if (this.child) {
      for (const [n, p] of Object.entries(pins)) {
        const old = this.sent[n], mv = p.floating ? -1 : Math.max(0, Math.round(p.mv));
        if (all || !old || old.level !== p.level) this.toSketch(`D ${n} ${p.level}`);
        if (all || !old || old.mv !== mv) this.toSketch(`A ${n} ${mv}`);
        this.sent[n] = { level: p.level, mv };
      }
      const now = new Map(devices.map(d => [d.pin, d.values.map(v => (+v).toFixed(1)).join(' ')]));
      for (const [pin, values] of now) if (this.sentDevices.get(pin) !== values) this.toSketch(`T ${pin} ${values}`);
      for (const pin of this.sentDevices.keys()) if (!now.has(pin)) this.toSketch(`U ${pin}`);
      this.sentDevices = now;
    }
    for (const f of faults) this.hint(f);
    this.show();
  }
  state() {
    return { status: this.status, wifi: this.wifi, router: this.router, monitorBaud: this.monitorBaud, sketchBaud: this.sketchBaud, levels: this.circuit.board.levels || {},
      parts: Object.fromEntries(this.circuit.parts.map(p => [p.id, { view: p.view, input: p.input }])) };
  }
  show() { if (this.showing) return; this.showing = setTimeout(() => { this.showing = null; this.circuit.picture(); this.say('state', this.state()); }, 30); }

  setInput(id, key, value) {
    const p = this.circuit.byId.get(id);
    if (!p || !(key in p.input)) return;
    p.input[key] = typeof p.input[key] === 'boolean' ? !!value : +value || 0;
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
