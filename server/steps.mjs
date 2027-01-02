// The steps of a test.json: what a hand does with a board, and what an eye sees there.
// test/run.mjs tests the examples with them, and agent.mjs gives them to AI agents. docs/MCP.md has the list.
import { createServer } from 'node:http';
import { join } from 'node:path';
import { changeBoard } from '../parts/boards/change.mjs';
import { behind, gpioOf } from '../parts/boards/index.mjs';
import { parts } from '../parts/index.mjs';
import { fits, openBroker } from './broker.mjs';
import { ways } from './faults.mjs';
import { getFile } from './files.mjs';
import { cleanName, open } from './http.mjs';
import { send, waiting } from './ota.mjs';
import { Session } from './session.mjs';

const pause = ms => new Promise(r => setTimeout(r, ms));
const names = list => [...list].join(', ') || 'none';

/** The speed that the sketch gives to Serial, for the Serial Monitor. */
export const speedOf = files => /\bSerial\s*\.\s*begin\s*\(\s*(\d+)/.exec(Object.values(files).join('\n'))?.[1];
/** One simulated board, and the text that it sent. */
export class Board {
  /** project: { name, files, circuit }. source: its folder, for the files that go into the memory of the board. */
  constructor(id, project, source) {
    this.log = ''; this.gone = 0; this.from = 0;   // gone: letters at the start of the text that were thrown away. from: the next "wait" looks from here
    this.built = null; this.project = project; this.patience = 1; this.letGo = {};   // letGo: when the hand left a button
    const s = this.s = new Session(id, project.name);
    s.keys = project.keys;   // the project that the file with the keys belongs to, when it is another one
    s.source = source; s.servers = {};
    s.on('event', e => { if (e.type === 'serial') this.hear(e.text); if (e.type === 'build') this.built = e; });
    s.setCircuit(project.circuit);
  }
  hear(text) { this.log += text; if (this.log.length > 4e6) { this.gone += this.log.length - 2e6; this.log = this.log.slice(-2e6); } }
  /** How many letters came until now. */
  get end() { return this.gone + this.log.length; }
  since(at) { return this.log.slice(Math.max(0, at - this.gone)); }
  /** Is this text there, after the last one that was found? */
  find(text, go = true) {
    const at = this.log.indexOf(text, Math.max(0, this.from - this.gone));
    if (at >= 0 && go) this.from = this.gone + at + text.length;
    return at >= 0;
  }
  async start() {
    const r = await this.s.run(this.project.files);
    if (r.missingLibraries?.length) throw Object.assign(new Error(`library missing: ${r.missingLibraries.join(', ')}`), { missing: r.missingLibraries });
    if (r.cancelled) throw new Error('the board was stopped, or started again by somebody else');
    if (!r.ok) throw Object.assign(new Error(`does not compile: ${r.errors.map(e => `${e.file}:${e.line} ${e.text}`).join(' | ')}`), { errors: r.errors });
  }
  /** A reason to end the steps at once, or ''. waiting: a step waits for something that only a running board can do. */
  halt(waiting) { return ''; }
  look(waiting, say) { const why = this.halt(waiting); if (why) throw new Error(say ? `${say()}. ${why}` : why); }
  /** On a busy computer this program can stand still for a moment. That time does not count, because the board heard nothing in it. */
  async sleep(ms) {
    for (let left = ms; left > 0;) {
      this.look();
      const part = Math.min(50, Math.max(1, left)), from = Date.now();
      await pause(part);
      left -= Math.min(Date.now() - from, part + 10);
    }
  }
  async until(ok, ms, say) {
    for (let left = ms * this.patience, from = Date.now(); !await ok();) {
      this.look(true, say);
      left -= Date.now() - from;
      if (left < 0) throw new Error(say());
      const part = Date.now();
      await pause(10);
      from = Date.now(); left -= Math.min(from - part, 50);   // as in sleep()
    }
  }
}

/** A server of the internet, played by the test: { "api.example.com:80": { "text": "the answer" } }. Also with "status", and with "pages": { "/news": { "text": "…" } }: then all other pages are 404.
 * Or a broker: { "broker.example.com:1883": { "mqtt": true } }. */
export async function answers(list, servers) {
  const open = [];
  for (const [name, site] of Object.entries(list || {})) {
    if (site.mqtt) { const broker = await openBroker(); servers[name] = { host: '127.0.0.1', port: broker.port, broker }; open.push(broker); continue; }
    const server = createServer((req, res) => {
      const path = req.url.split('?')[0], { text = '', status = 200, headers } = !site.pages ? site : Object.hasOwn(site.pages, path) ? site.pages[path] : { status: 404 };
      res.writeHead(status, { 'Content-Type': 'application/json', Connection: 'close', 'Content-Length': Buffer.byteLength(text), ...headers }).end(text);
    }).listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    servers[name] = { host: '127.0.0.1', port: server.address().port }; open.push(server);
  }
  return open;
}

const brokerOf = b => { const all = Object.values(b.s.servers).find(s => s.broker); if (!all) throw new Error('this test has no broker. Write for example "answers": { "broker.example.com:1883": { "mqtt": true } }'); return all.broker; };
/** The part that a step names, for example "led1.light" → its part and "light". */
function partOf(b, path) {
  const [id, ...key] = String(path).split('.'), p = b.s.circuit.byId.get(id);
  if (!p) throw new Error(`there is no part "${id}". The parts are: ${names(b.s.circuit.byId.keys())}`);
  return { p, id, key: key.join('.') };
}
function inputOf(b, path) {
  const { p, id, key } = partOf(b, path);
  if (!(key in p.input)) throw new Error(`${id} has no input "${key}". Its inputs are: ${names(Object.keys(p.input))}`);
  return { p, id, key };
}
/** Has this part single points that a step can look at? Of the boards, only the Uno R4 WiFi has them: its matrix of lights. */
export const hasPoints = p => !!parts[p.type].pixel && (parts[p.type].points?.(p) ?? true);
function pointOf(b, id) { const { p } = partOf(b, id); if (!hasPoints(p)) throw new Error(`${id} has no single points. This works with displays, for example oled and tft`); return p; }
/** The name on the board, or the number that a sketch writes: on the DevKit V1, "D4", "4", 4 and "GPIO4" are the same pin. On an Arduino Nano ESP32, 4 is D4 and GPIO 7. */
export function pinName(pin, board) {
  const text = String(pin).trim(), [, gpio, number] = /^(GPIO\s*)?(\d+)$/i.exec(text) || [], n = number === undefined ? null : gpio ? +number : behind(+number, board);
  const found = Object.keys(board.pins).find(k => n === null ? [k, k.replace(/\.\d+$/, '')].some(name => name.toLowerCase() === text.toLowerCase()) : gpioOf(k, board) === n);   // a name that is printed twice, such as IO22: the first one
  if (!found || gpioOf(found, board) === null) throw new Error(`the board has no pin "${pin}". The pins of the ${board.name} are: ${names(Object.keys(board.pins).filter(n => gpioOf(n, board) !== null && !board.pins[n].hidden))}`);
  return found;
}
/** Waits until a value fits, and returns it. Without "is", "above" and "below" it only reads the value. */
async function compare(b, step, name, read) {
  const fits = v => (!('is' in step) || JSON.stringify(v) === JSON.stringify(step.is)) && (!('above' in step) || v > step.above) && (!('below' in step) || v < step.below);
  await b.until(() => fits(read()), step.within ?? 400, () => `${name} is ${JSON.stringify(read())}`);
  return read();
}

/** Every kind of step. `b` is the board, `step` the step, `within` the time that it may need, in milliseconds. */
export const kinds = {
  async wait(b, step, within) {
    const began = Date.now();
    await b.until(() => b.find(step.wait), within, () => `"${step.wait}" did not come within ${within} ms. Last text: ${JSON.stringify(b.log.slice(-160))}`);
    if (step.after && Date.now() - began < step.after) throw new Error(`"${step.wait}" came after ${Date.now() - began} ms, too early`);
  },
  async never(b, step) { await b.sleep(step.for ?? 1000); if (b.find(step.never, false)) throw new Error(`"${step.never}" came, but it must not`); },
  // A value: of a part (led1.light), of a pin, or what a display shows.
  part(b, step) {
    const { p, id, key } = partOf(b, step.part);
    if (!(key in p.view) && !('is' in step || 'above' in step || 'below' in step)) throw new Error(`${id} has no value "${key}". Its values are: ${names(Object.keys(p.view))}`);
    return compare(b, step, step.part, () => b.s.circuit.byId.get(id).view[key]);
  },
  pin(b, step) { const pin = pinName(step.pin, b.s.circuit.model); return compare(b, step, step.pin, () => b.s.circuit.board.levels?.[pin]); },
  lit(b, step) { const p = pointOf(b, step.lit), [x, y, w, h] = step.area; return compare(b, step, step.lit, () => Array.from({ length: w * h }, (_, i) => parts[p.type].pixel(p, x + i % w, y + Math.floor(i / w))).filter(Boolean).length); },
  pixel(b, step) { const p = pointOf(b, step.pixel); return compare(b, step, step.pixel, () => parts[p.type].pixel(p, ...step.at)); },
  colors(b, step) { const { p } = partOf(b, step.colors); return compare(b, step, step.colors, () => `#${(p.view.colors || '').slice(step.led * 6, step.led * 6 + 6)}`); },
  hint: (b, step, within) => b.until(() => b.s.hints.some(h => h.includes(step.hint)), within, () => `no hint with "${step.hint}", only ${JSON.stringify(b.s.hints)}`),
  // What a hand does.
  set(b, step) { const { p, id, key } = inputOf(b, step.set); b.s.setInput(id, key, step.to); if (step.keep !== false && key !== parts[p.type].sends && (p.hand || p.input)[key] !== step.to) throw new Error(`cannot set ${step.set}`); },
  /** Presses a button or a key, and lets it go: { "press": "button1.pressed" } or { "press": "keypad1.key", "to": "5" }. A hand needs a moment
   *  before it presses again, and without that moment a sketch sees one long press, or misses the next key. */
  async press(b, step) { const { p, id, key } = inputOf(b, step.press), rest = typeof p.input[key] === 'string' ? '' : false, free = (b.letGo[id] || 0) + 150 - Date.now(); if (free > 0) await b.sleep(free); b.s.setInput(id, key, step.to ?? true); try { await b.sleep(step.for ?? 150); } finally { b.s.setInput(id, key, rest); b.letGo[id] = Date.now(); } },
  pulse(b, step) { const { id, key } = inputOf(b, step.pulse); b.s.pulse(id, key); },
  cut(b, step) {   // from the wires as they are now, so that an earlier "cut" stays. The board adds its own wires itself
    const now = b.s.circuit;
    b.s.setCircuit({ ...b.project.circuit, parts: now.parts.map(p => ({ ...p })), wires: now.wires.filter(w => !now.fixed.includes(w) && w.from !== step.cut && w.to !== step.cut) });
  },
  async type(b, step, within) { await b.until(() => b.s.sketchBaud, within, () => 'the sketch did not call Serial.begin(), so it cannot get text'); b.s.serialIn(step.type); },
  router: (b, step) => b.s.setRouter(step.router),
  /** Something goes wrong on purpose, see faults.mjs: { "break": "dht1", "how": "silent" }. With "for" it is good again after this time. */
  async break(b, step) {
    if (step.break === 'power') b.from = b.end;   // the board may restart: what it says then is what counts
    await b.s.faults.break(step.break, step.how, step.by);
    if (step.for !== undefined) try { await b.sleep(step.for); } finally { b.s.faults.end(step.break); }
  },
  repair: (b, step) => b.s.faults.repair(step.repair),
  baud: (b, step) => b.s.setBaud(step.baud),
  async restart(b) { b.from = b.end; await b.s.restart(); },
  erase: b => b.s.eraseFlash(),
  run: b => b.start(),
  pause: (b, step) => b.sleep(step.pause),
  /** The computer at the USB port, for a board that is a keyboard or a mouse: { text, keys, pointer ... } as in computer.mjs, or { "do": "lock", "key": "caps" }. */
  async computer(b, { computer }, within) {
    if (computer.do) return b.s.computer.do({ what: computer.do, key: computer.key });
    const { computer: pc } = b.s, wrong = () => Object.entries(computer).filter(([k, v]) => { const now = pc.view[k]; return Array.isArray(now) && typeof v === 'string' ? !now.includes(v) : v && typeof v === 'object' && !Array.isArray(v) ? !now || Object.entries(v).some(([key, x]) => JSON.stringify(now[key]) !== JSON.stringify(x)) : JSON.stringify(now) !== JSON.stringify(v); });
    await b.until(() => !wrong().length, within, () => `the computer has ${wrong().map(([k]) => `${k}: ${JSON.stringify(pc.view[k] ?? null)}`).join(', ')}`);
  },
  /** The phone of the page: a text that it must show, or something to do: connect, say, read, write, listen ... see phone.mjs */
  async phone(b, { phone }, within) {
    if (typeof phone === 'string') return b.until(() => JSON.stringify(b.s.phone.view).includes(phone), within, () => `the phone does not show "${phone}", only ${JSON.stringify(b.s.phone.view)}`);
    if (phone.what === 'connect') await b.until(() => b.s.phone.view.finds.some(f => f.kind === phone.kind), within, () => `the phone finds nothing of the kind ${phone.kind}`);
    if (phone.uuid) await b.until(() => [...b.s.phone.characteristics.values()].some(c => c.uuid.includes(phone.uuid)), within, () => `the phone sees no value ${phone.uuid}, only ${names([...b.s.phone.characteristics.values()].map(c => c.uuid))}`);   // real firmware must be asked for its values
    if (phone.what === 'join' || phone.what === 'open') await b.until(() => b.s.phone.view.web.own || b.s.phone.view.web.at, within, () => phone.what === 'join' ? 'the board has no Wi-Fi of its own' : 'the board is in no network');
    b.s.phone.do(phone);
  },
  /** The computer sends the program over Wi-Fi to a sketch with ArduinoOTA: { "ota": true, "password": "secret" }. has: a part of the error that must come. */
  async ota(b, step, within) {
    const find = () => waiting().find(o => o.board === b.s);
    await b.until(find, within, () => 'the sketch does not wait for a new one. It needs ArduinoOTA.begin() and Wi-Fi');
    const problem = await send(find(), step.image || await b.s.image(true), step.password, b.patience).then(() => '', e => e.message);
    if (step.has ? !problem.includes(step.has) : problem) throw new Error(problem || 'the board took the sketch, but it must not');
  },
  /** A message that came to the broker of the test: { "mqtt": "plant/soil", "has": "12" }. After it, only newer messages count. */
  async mqtt(b, step, within) {
    const broker = brokerOf(b), fresh = () => broker.messages.slice(broker.seen || 0);
    const i = await b.until(() => fresh().findIndex(m => fits(step.mqtt, m.topic) && m.text.includes(step.has ?? '')) + 1, within, () => `no message "${step.has ?? ''}" came for ${step.mqtt}. New messages: ${fresh().map(m => `${m.topic} = ${m.text}`).slice(-6).join(' · ') || 'none'}`);
    broker.seen = (broker.seen || 0) + i;
  },
  /** Somebody else sends a message: { "publish": "plant/pump", "text": "on" }. It waits until a board listens. "keep": true: the broker keeps it for boards that come later. */
  async publish(b, step, within) {
    const broker = brokerOf(b);
    if (!step.keep) await b.until(() => broker.listens(step.publish), within, () => `no board has subscribed to ${step.publish}`);
    broker.publish(step.publish, String(step.text ?? ''), !!step.keep);
  },
  /** Somebody opens the web page of the board, or sends it a form or a file. */
  async visit(b, step, within) {
    if (!String(step.visit).startsWith('/')) throw new Error('visit needs a path on the board, for example "/" or "/data"');
    const door = await openedDoor(b, step, within), file = step.upload && new FormData();
    file?.append(step.upload.field || 'file', new Blob([step.upload.firmware === true ? await b.s.image(true) : step.upload.text]), step.upload.name);
    const seen = await fetch(`http://127.0.0.1:${door.address}${step.visit}`, { ...(step.form || file ? { method: 'POST', body: file || new URLSearchParams(step.form) } : {}), headers: { ...(step.form || file ? { Origin: `http://127.0.0.1:${door.address}` } : {}), ...(step.user ? { Authorization: `Basic ${btoa(step.user)}` } : {}), ...(step.browser ? { Accept: 'text/html,*/*' } : {}) }, signal: AbortSignal.timeout(within * b.patience) }).then(async r => ({ status: r.status, text: await r.text() }), e => ({ status: 0, text: e.message }));
    if (seen.status !== (step.status || 200) || (step.has && !seen.text.includes(step.has))) throw new Error(`${step.visit} answered ${seen.status}: ${seen.text.slice(0, 200)}`);
    return seen.text;
  },
  /** A page opens a WebSocket to the board, sends a text and gets an answer. */
  async socket(b, step, within) {
    if (!String(step.socket).startsWith('/')) throw new Error('socket needs a path on the board, for example "/ws"');
    const door = await openedDoor(b, step, within), socket = new WebSocket(`ws://127.0.0.1:${door.address}${step.socket}`, step.protocol || []);
    let got = '';
    socket.onmessage = m => { got += `${m.data}\n`; };
    try {
      await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = () => no(new Error('the WebSocket does not open')); setTimeout(() => no(new Error('the WebSocket does not open in time')), within * b.patience); });
      if (step.send) socket.send(step.send);
      await b.until(() => step.has ? got.includes(step.has) : got, within, () => `the WebSocket got ${JSON.stringify(got)}`);
      return got;
    } finally { socket.close(); }
  },
  /** A file on the board or on its card, for example "sd-card1/log.csv". */
  async file(b, step, within) {
    const [place, ...path] = String(step.file).split('/');
    let text = null;
    await b.until(async () => { text = await getFile(b.s.store || b.s.project, place, path.join('/')).then(String, () => null); return text !== null && text.includes(step.has ?? ''); }, within, () => text === null ? `there is no file ${step.file} on the board` : `${step.file} contains ${JSON.stringify(text.slice(0, 200))}`);
    return text;
  }
};
async function openedDoor(b, step, within) {
  const port = step.port || 80, door = () => b.s.state().doors.find(d => d.port === port);
  await b.until(door, within, () => `the board has no server at port ${port}`);
  return door();
}

/** The words that can stand next to the name of a step. */
const details = new Set(['within', 'for', 'after', 'is', 'above', 'below', 'to', 'keep', 'area', 'at', 'led', 'has', 'text', 'status', 'form', 'upload', 'user', 'password', 'browser', 'port', 'protocol', 'send', 'board', 'how', 'by', 'real']), times = ['within', 'for', 'after', 'pause'];
/** What is wrong with the form of a step, or ''. longest: the most milliseconds that one step may take. */
export function badStep(step, { more = [], longest = 6e5 } = {}) {
  const all = [...Object.keys(kinds), ...more];
  if (!step || typeof step !== 'object' || Array.isArray(step)) return 'a step is an object, for example {"wait": "Ready"}';
  const words = Object.keys(step), named = words.filter(k => all.includes(k)), unknown = words.find(k => !all.includes(k) && !details.has(k));
  if (unknown) return `a step has no word "${unknown}". The steps are: ${names(all)}. Next to them can be: ${names(details)}`;
  if (named.length !== 1) return `a step does one thing. ${named.length ? `This one has ${named.join(' and ')}, so make two steps` : `It has one of these names: ${names(all)}`}`;
  const time = times.find(k => k in step && !(typeof step[k] === 'number' && step[k] >= 0 && step[k] <= longest));
  if (time) return `"${time}" is a number of milliseconds, at most ${longest}`;
  if (named[0] === 'lit' && !(Array.isArray(step.area) && step.area.length === 4)) return 'lit needs "area": [x, y, width, height]';
  if (named[0] === 'pixel' && !(Array.isArray(step.at) && step.at.length === 2)) return 'pixel needs "at": [x, y]';
  if (named[0] === 'colors' && !Number.isInteger(step.led)) return 'colors needs "led", the number of the light, from 0';
  if (['wait', 'never', 'part', 'pin', 'hint', 'set', 'press', 'pulse', 'type', 'visit', 'socket', 'mqtt', 'publish', 'file', 'cut', 'break', 'repair'].includes(named[0]) && (typeof step[named[0]] !== 'string' || !step[named[0]]) && !(named[0] === 'pin' && typeof step.pin === 'number')) return `${named[0]} needs a text`;
  const how = Object.values(ways).flatMap(Object.keys);
  if ('how' in step && !(named[0] === 'break' && how.includes(step.how))) return named[0] === 'break' ? `"how" is one of: ${names(how)}` : '"how" belongs to break';
  if ('real' in step && typeof step.real !== 'boolean' && (typeof step.real !== 'object' || !step.real || Array.isArray(step.real))) return '"real" has the words that are different in real hardware mode, or it is false: then this mode leaves the step out, or it is true: then only this mode does the step';
  return '';
}

/** Does the steps one after the other. An error has `step`, the number of the step. read(number, step, value) hears every value that a step saw. */
export async function runSteps(boards, steps, { more = {}, read = () => {} } = {}) {
  const all = { ...kinds, ...more };
  let n = 0;
  for (const plain of steps) {
    n++;
    try {
      const b = boards[(plain.board || 1) - 1], real = !!b?.s.real;
      if (plain.real === !real) continue;   // false: not in real hardware mode. true: only there
      const step = real && plain.real ? { ...plain, ...plain.real } : plain, kind = Object.keys(all).find(k => k in step);   // the real chip is not perfect, for example its analog inputs. docs/REAL-HARDWARE.md
      if (!kind) throw new Error(`unknown step ${JSON.stringify(step)}. A step has one of these names: ${names(Object.keys(all))}`);
      if (!b) throw new Error(`there is no board ${step.board} in this test`);
      b.look();
      const value = await all[kind](b, step, step.within ?? 4000);
      if (value !== undefined) read(n, step, value);
    } catch (e) { throw Object.assign(e, { step: n }); }
  }
  return n;
}

/** A test.json has "steps", or several "tests", each with a name and steps of its own. */
export const casesOf = test => Array.isArray(test?.tests) ? test.tests.map((t, i) => ({ ...test, tests: undefined, ...t, name: String(t?.name || `test ${i + 1}`) })) : [{ ...test }];

/**
 * Builds a project, starts it and does the steps of its test. Returns { ok, steps, seconds } or { ok: false, error, step }, or { skipped } when a library is missing.
 * Kind: another class of board. made(boards): before the start. after(boards): a last look when all steps were good, it may throw. more: other kinds of steps. fresh: the memory of the board and its cards are empty at the start. keep: the next test needs the same program.
 */
export async function runTest({ id, name = id, Kind = Board, project, source, test, more, made = () => {}, after = () => {}, fresh = false, keep = false }) {
  const steps = test?.steps;
  if (!Array.isArray(steps) || !steps.length) return { ok: false, error: 'test.json has no steps' };
  // "model" tests the project on another board, a list has one name for each board. The wires move as in the page, see parts/boards/change.mjs.
  const models = [test.model ?? []].flat(), circuitFor = i => models.length ? changeBoard(project.circuit, models[i] ?? models.at(-1)).circuit : project.circuit;
  try { models.map((_, i) => circuitFor(i)); } catch (e) { return { ok: false, error: `"model": ${e.message}` }; }
  // "others": the other boards run other projects. Their folders are next to the one of this project.
  const others = [];
  for (const other of [test.others ?? []].flat()) {
    const dir = join(source, '..', cleanName(other)), p = await open('projects', other, dir);
    if (!p) return { ok: false, error: `"others": there is no project "${other}" next to this one` };
    others.push({ dir, project: { ...project, ...p, folder: project.folder } });
  }
  const boards = Array.from({ length: Math.min(4, test.boards || 1 + others.length) }, (_, i) => {
    const n = i ? `-${i + 1}` : '', o = others[i - 1];
    return new Kind(`${id}${n}`, { ...project, ...o?.project, circuit: o ? o.project.circuit : circuitFor(i), name: `${name}${n}` }, o?.dir || source);
  });
  for (const b of boards) b.s.room = `test ${id}`;   // other tests at the same time must not hear them
  const hints = () => { const all = boards.flatMap(b => b.s.hints); return all.length ? ` Hints: ${all.join(' | ')}` : ''; };
  let servers = [], began = Date.now();
  try {
    await made(boards);
    servers = await answers(test.answers, boards[0].s.servers);
    for (const b of boards.slice(1)) b.s.servers = boards[0].s.servers;
    if (fresh) for (const b of boards) await b.s.eraseFlash(true);
    if (!steps[0].erase) for (const b of boards) await b.start();
    began = Date.now();
    const done = await runSteps(boards, steps, { more });
    after(boards);
    return { ok: true, steps: done, seconds: (Date.now() - began) / 1000, build: boards[0].built.seconds };
  } catch (e) {
    if (e.missing) return { ok: false, skipped: `not tested, library missing: ${e.missing.join(', ')}`, missing: e.missing };
    return { ok: false, error: `step ${e.step || 0}: ${e.message}${hints()}`, step: e.step || 0, errors: e.errors, log: boards.map(b => b.log.slice(-2000)).join('\n') };
  } finally { for (const server of servers) server.close(); await Promise.all(boards.map(b => b.s.close(keep))); }   // the next try has the same folder, so this one must be gone first
}
