// The simulator for AI agents: a few tools for projects, parts and running boards. mcp.mjs brings them to the outside, docs/MCP.md explains them.
// Every answer goes through call(), and there the keys of the folder "secrets" are covered.
import { createHash, randomUUID } from 'node:crypto';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { boardIn, notReal, onlyReal } from '../parts/boards/index.mjs';
import { parts, types as every } from '../parts/index.mjs';
import { compiler, noCompiler } from './build.mjs';
import { listFiles } from './files.mjs';
import { base, list, share } from './http.mjs';
import { inputsOf } from './inputs.mjs';
import { install, installed, search } from './libraries.mjs';
import { png } from './png.mjs';
import { catalog, change, describe, inspect, load } from './projects.mjs';
import { installReal, state as realHardware } from './real/install.mjs';
import { loadSecrets, prepareSecrets } from './secrets.mjs';
import { Session } from './session.mjs';
import { badStep, Board, casesOf, hasPoints, kinds, runSteps, runTest, speedOf } from './steps.mjs';

const SECONDS = 50;       // of one call. Many clients give up after 60
const MOST = 6;           // boards at the same time
const IDLE = 15 * 60e3;   // after this time without a call a board stops
const LONGEST = 45000;    // milliseconds of one step
const pause = ms => new Promise(r => setTimeout(r, ms));
const standing = { build: 'Waiting for another build', program: 'Waiting for another simulator program that uses the same folder' };

/** Covers the keys of all projects, not only those of one. The text of a board is covered before, letter by letter, see serialOut in session.mjs. */
const allKeys = async () => (await loadSecrets('', { all: true })).mask;
const deep = (v, f) => typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map(x => deep(x, f)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [f(k), deep(x, f)])) : v;
/** Real hardware mode needs programs of other people. Only the user may load them: they are big, and they have licenses. */
async function needReal(circuit) {
  const board = boardIn(circuit), why = notReal(board);
  if (why) throw new Error(`${why} Without "real_hardware" it works.`);
  const { ready, pieces, size } = await realHardware(board.chipId);
  if (!ready && onlyReal(board)) throw new Error(`The ${board.name} runs the real program of the Arduino IDE on an emulated chip. For that, this computer lacks: ${pieces.filter(p => !p.have).map(p => p.name).join(', ')} (${Math.max(1, Math.round(size / 1e6))} MB). Ask the user to get it: with Start in the page, or with "${installReal(board)}".`);
  if (!ready) throw new Error(`Real hardware mode is not complete on this computer. Missing: ${pieces.filter(p => !p.have).map(p => p.name).join(', ')} (${Math.max(1, Math.round(size / 1e6))} MB). Ask the user to get it: with the switch "Real hardware" in the page, or with "${installReal(board)}". Without "real_hardware" the usual way works.`);
}
/** What this project needs before a build: real hardware mode, or the C++ compiler of this computer. Returns true for real hardware mode. A board that is no ESP32 has no other way. */
async function ready(circuit, wanted) {
  const real = wanted || onlyReal(boardIn(circuit));
  if (real) await needReal(circuit); else if (!compiler) throw new Error(noCompiler);
  return real;
}
/** A long text keeps its start and its end. */
const cut = (text, most = 4000) => text.length <= most ? text : `${text.slice(0, most / 4)}\n[… ${text.length - most} letters are left out …]\n${text.slice(-most * 3 / 4)}`;
/** Leaves out what is empty, so that answers stay short. */
const short = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length)));
const problems = list => (list || []).slice(0, 12).map(({ file, line, text }) => short({ file, line, text }));
/** How much of the board a real firmware needs. In the usual way nobody knows it. */
const room = ({ sizes: { text, data } = {} }) => text && data ? { program_bytes: `${text[0]} of ${text[1]}`, memory_bytes: `${data[0]} of ${data[1]}` } : {};
const quote = v => JSON.stringify(v);

/** The speed of the Serial Monitor: the one that the sketch uses. */

/** What is wrong with the arguments of a tool. It knows only the words of JSON Schema that the tools use. */
export function wrong(schema, value, at = 'arguments') {
  const kind = v => v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v, types = schema.type === undefined ? [] : [schema.type].flat();
  if (types.length && !types.includes(kind(value)) && !(kind(value) === 'integer' && types.includes('number'))) return [`${at} must be: ${types.join(' or ')}. It is: ${kind(value)}`];
  if (schema.enum && !schema.enum.includes(value)) return [`${at} must be one of ${schema.enum.join(', ')}. It is: ${quote(value)}`];
  if (typeof value === 'number' && (value < schema.minimum || value > schema.maximum)) return [`${at} must be from ${schema.minimum} to ${schema.maximum}`];
  if (Array.isArray(value)) return [...(value.length > schema.maxItems ? [`${at} can have ${schema.maxItems} entries`] : value.length < schema.minItems ? [`${at} is empty`] : []), ...value.flatMap((v, i) => wrong(schema.items || {}, v, `${at}[${i}]`))];
  if (!value || typeof value !== 'object' || !schema.properties) return [];
  return [...(schema.required || []).filter(k => !(k in value)).map(k => `${at}: "${k}" is missing`),
    ...Object.entries(value).flatMap(([k, v]) => Object.hasOwn(schema.properties, k) ? wrong(schema.properties[k], v, `${at}.${k}`) : schema.additionalProperties === false ? [`${at}: there is no "${k}". Known are: ${Object.keys(schema.properties).join(', ')}`] : [])];
}

/** A board of an agent. Its programs end when it is closed, when a call is cancelled, or when nobody uses it any more. */
class Bench extends Board {
  constructor(id, project, source) { super(id, project, source); this.s.agent = true; this.call = null; this.used = Date.now(); this.queue = Promise.resolve(); this.building = null; this.seen = 0; this.s.on('event', e => { if (e.type === 'progress') this.files = e.count; }); }
  halt(waiting) {
    if (this.closed) return 'The board was stopped';
    if (this.call?.signal.aborted) return 'The call was cancelled';
    if (this.call && Date.now() > this.call.end) return 'The time of this call is over. Go on with the next call';
    return waiting && ['stopped', 'error'].includes(this.s.status) ? 'The board is not running' : '';
  }
  /** Takes the project as it is on the disk now, builds it and starts it. Does not wait for the end. */
  begin(p, real) {
    this.s.real = real; this.patience = real || onlyReal(boardIn(p.circuit)) ? 3 : 1;   // the chip starts, crashes and loses its Wi-Fi as slowly as a real one
    Object.assign(this, { project: { files: p.files, circuit: p.circuit }, ref: p.ref, stamp: p.stamp, result: null, files: 0, seen: this.s.hints.length = 0, from: this.end, first: this.end });
    // Two boards of one project need two memories. The keys are always those of the project.
    Object.assign(this.s, { source: p.dir, project: this.name === p.name ? p.name : `${p.name}-${this.name}`, keys: p.name });
    this.s.setBaud(speedOf(p.files));
    this.s.setCircuit(p.circuit);
    this.s.say('project', { folder: p.folder, name: p.name });   // for a page that watches this board
    const job = this.building = this.s.run(p.files).then(r => r, e => ({ ok: false, errors: [{ text: e.message }] })).then(r => { if (this.building === job) { this.result = r; this.building = null; } });
  }
  /** One call after the other: two calls at once would disturb each other. */
  turn(call, work) {
    const now = this.queue.then(async () => {
      if (this.closed) throw new Error('This board was stopped.');
      this.call = call; this.used = Date.now();
      try { return await work(); } finally { this.call = null; this.used = Date.now(); }
    });
    this.queue = now.catch(() => {});
    return now;
  }
  /** Waits for the compiler. false: it needs more time than this call has. */
  async ready() {
    while (this.building) {
      if (this.closed || this.call.signal.aborted) { this.s.stop(); throw new Error(`${this.halt()}.`); }
      if (Date.now() > this.call.end - 1500) return false;
      if (this.files) this.call.say(`Building: ${this.files} files`);
      await Promise.race([this.building, pause(100)]);
    }
    return true;
  }
  /** What the page shows about the board, in a few words. */
  news(call, more = {}) {
    const s = this.s, state = s.state(), hints = s.hints.slice(this.seen);
    this.seen = s.hints.length;
    return short({ board: this.name, project: this.ref, real_hardware: s.real || undefined, status: this.building ? 'building' : s.status, wifi: state.wifi === 'off' ? undefined : state.wifi, own_network: state.network, broken: state.faults, web_pages: state.doors.map(d => ({ port: d.port, url: `http://localhost:${d.address}/` })), hints, ...more });
  }
  /** The result comes when the program is gone, and its folder too. */
  async close() { const { dir } = this.s; this.closed = true; this.s.close(); await this.building; await this.s.ended; if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}

/** A step for a board that runs: its form, the names in it, and values that a hand can really set. */
function checkStep(b, step, n) {
  const say = why => { throw new Error(`Nothing was done. Step ${n}, ${quote(step)}: ${why}.`); }, why = badStep(step, { longest: LONGEST });
  const point = typeof step.lit === 'string' ? step.lit : typeof step.pixel === 'string' ? step.pixel : '', shown = b.s.circuit.byId.get(point.split('.')[0]);
  if (shown && !hasPoints(shown)) say(`${'lit' in step ? 'lit' : 'pixel'} is for the points of an oled or tft display. For ${shown.id} (${shown.type}) use {"part":"${shown.id}.value"}. read_board shows its values`);
  if (why) say(why);
  if ('run' in step || 'board' in step) say(`"${'run' in step ? 'run' : 'board'}" is only for the steps of a test`);
  const path = step.set ?? step.press ?? step.pulse;
  if (path === undefined) return;
  const [id, key] = path.split('.'), p = b.s.circuit.byId.get(id);
  if (!p) say(`there is no part "${id}". The parts are: ${[...b.s.circuit.byId.keys()].join(', ')}`);
  const all = inputsOf(p.type, p.props), i = Object.hasOwn(all, key ?? '') && all[key];
  if (!i) say(`${id} (${p.type}) has no input "${key}". Its inputs are: ${Object.keys(all).join(', ') || 'none'}`);
  const v = 'press' in step ? step.to ?? (i.options ? undefined : true) : step.to;
  if ('pulse' in step) return i.do === 'pulse' ? undefined : say(`use "${i.do}" for ${path}`);
  if (i.min !== undefined && !(typeof v === 'number' && v >= i.min && v <= i.max)) say(`${path} goes from ${i.min} to ${i.max}`);
  if (i.options && !i.options.includes(v) && !('set' in step && v === i.start)) say(`${path} can be: ${i.options.join(' ')}`);
  if (i.points && v !== '' && !(/^\d+ \d+$/.test(v) && v.split(' ').every((n, k) => +n < i.points[k]))) say(`${path} is the place of a finger as a text, for example "${i.points.map(n => n / 2).join(' ')}". It goes from "0 0" to "${i.points.map(n => n - 1).join(' ')}", and "" is no finger`);
  if (typeof i.start === 'boolean' && typeof v !== 'boolean') say(`${path} is true or false`);
  if (typeof i.start === 'number' && !Number.isFinite(v)) say(`${path} needs a number`);
}
/** The picture of a display. Small ones are drawn bigger, because their letters have only a few points. */
function picture(p) {
  const head = Buffer.from(p.view.image.slice(p.view.image.indexOf(',') + 1), 'base64'), [w, h] = [head.readUInt32BE(16), head.readUInt32BE(20)], kind = parts[p.type], big = 4;
  if (!kind.pixel || w > 160) return head;
  const rows = Buffer.alloc(w * big * h * big * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = kind.pixel(p, x, y), color = typeof v === 'string' ? parseInt(v.slice(1), 16) : v ? 0xFFFFFF : 0;
    for (let i = 0; i < big; i++) for (let j = 0; j < big; j++) rows.writeUIntBE(color, ((y * big + i) * w * big + x * big + j) * 3, 3);
  }
  const url = png(w * big, h * big, rows);
  return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
}

// ---------- the tools ----------
const text = (description, more = {}) => ({ type: 'string', description, ...more }), object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const hardware = { type: 'boolean', description: 'true: real hardware mode. The official ESP32 package makes the same firmware that a real board gets, and an emulated chip runs it: with the memory, the limits and the crash texts of the board. The build needs 10 to 60 seconds. The Arduino Uno R3, the Nano and the Raspberry Pi Pico boards always work in this way.' };
const board = text('Name of the board, from start_board. Not needed when only one board runs.'), projectName = text('For example "my-lamp", or "examples/01-blink" for an example.');
const STEPS = `Look and wait:
{"wait":"text"} until this text comes in the Serial Monitor · {"never":"text","for":1000} it must not come · {"part":"led1.light","above":0.5} a value of a part · {"pin":"D4","is":"high"} high, low, pwm or float · {"hint":"text"} a warning of the simulator · {"pause":500}
part, pin, lit, pixel and colors compare with is, above or below. Without them the value comes back in "values".
{"lit":"oled1","area":[x,y,w,h]} points that are on · {"pixel":"tft1","at":[x,y]} · {"colors":"strip1","led":0} · {"file":"littlefs/log.txt","has":"text"} · {"phone":"text"} the phone shows this text · {"computer":{"text":"Hello"}} what the computer at the USB port has, when an ESP32-S3 is a USB keyboard or mouse: text, keys, pointer {x, y}, lights, volume
Do something:
{"press":"button1.pressed","for":150} press and let go, a key with "to":"5" · {"set":"dht1.celsius","to":30} · {"pulse":"pir1.motion"} · {"type":"on\\n"} into the Serial Monitor · {"visit":"/led?on=1","has":"text"} open the web page of the board (also "form":{}, "status":404, and "upload":{"name":"a.bin","field":"update","firmware":true} the program of this project as a file) · {"mqtt":"plant/soil","has":"60"} a message that came to the broker of a test, and {"publish":"plant/limit","text":"50"} somebody sends one: only in a test.json with "answers":{"broker.example.com:1883":{"mqtt":true}} · {"ota":true} send the program to a sketch with ArduinoOTA (also "password") · {"socket":"/ws","send":"text","has":"text"}
{"router":{"on":false}} the Wi-Fi (also "internet":false, "rssi":-85, "ssid", "password") · {"cut":"led1.anode"} take off the wires of a pin: "restart" does not put them back, the next start_board does (in a test: off until its end) · {"restart":true} the EN button · {"erase":true} stop and delete the flash memory · {"baud":9600} speed of the Serial Monitor · {"phone":{"what":"connect","kind":"ble"}} also say, read, write, listen, disconnect; for Wi-Fi {"what":"join"} the own network of the board, {"what":"open","value":"http://esp32.local"}
Break something, to see how the sketch deals with it:
{"break":"dht1","how":"silent"} a part: silent (no answer), loose (comes and goes), stuck (keeps its value), noisy (jumps, "by":5) · {"break":"wifi","how":"off"} also drops (again and again), "no internet", slow ("by" milliseconds) · {"break":"power","how":"dip"} the board restarts, or low ("by":2.8 volts) · {"repair":"dht1"} or "all". With "for":2000 it repairs itself after that time
"within" is the longest time that a step waits, in milliseconds (4000, for values 400).`;

export const tools = {
  list_projects: {
    title: 'List projects', readOnly: true,
    about: 'Lists the examples and the projects of the user. With "search" it finds those that use a part or are about something, for example "oled" or "mqtt". "guide": true is a complete project that joins several topics. Every example is tested, so it is a good start for a new project.',
    input: object({ search: text('Words that must be in the name, the description or the parts.') }),
    async run({ search: words = '' }) {
      const wanted = words.toLowerCase().split(/\s+/).filter(Boolean), out = {};
      for (const folder of ['projects', 'examples']) {
        out[folder] = [];
        for (const p of await list(folder)) {
          const project = folder === 'examples' ? `examples/${p.name}` : p.name;
          if (!wanted.length) { out[folder].push({ project, title: p.title, ...(p.guide ? { guide: true } : {}) }); continue; }
          const circuit = JSON.parse(await readFile(join(base(folder), p.name, 'circuit.json'), 'utf8').catch(() => '{}')), types = [...new Set((circuit.parts || []).map(q => q.type))].filter(t => t !== 'board');
          const all = `${p.name} ${p.title} ${p.about} ${types.map(t => `${t} ${parts[t]?.label}`).join(' ')}`.toLowerCase();
          if (wanted.every(w => all.includes(w))) out[folder].push({ project, title: p.title, about: p.about, parts: types });
        }
      }
      return { data: out };
    }
  },
  read_project: {
    title: 'Read a project', readOnly: true,
    about: 'Shows the files of a project or an example: the sketch, the circuit and the test. Keys of the user (Wi-Fi password and so on) are not in it: a sketch uses them by name, for example SECRET_WIFI_PASSWORD, from #include "arduino_secrets.h".',
    input: object({ project: projectName }, ['project']),
    async run({ project }, call) {
      const p = await load(project), { title, about, parts: all, wires } = p.circuit;
      this.known.set(p.name, p.stamp);
      const head = short({ project: p.ref, title, about, files: Object.keys(p.files), other_files: p.extra.map(x => `${x.file} (${x.size} bytes)`), names_of_keys: Object.values(p.files).some(t => t.includes('SECRET_')) ? p.keys : [], ...(p.folder === 'examples' ? { note: 'Examples cannot be changed. write_project makes a copy with "copy_from".' } : {}) });
      return { blocks: [quote(head), ...Object.entries(p.files).map(([f, t]) => `--- ${f} ---\n${cut(call.mask(t), 60000)}`), `--- circuit.json ---\n${quote({ parts: all, wires })}`, ...(p.test ? [`--- test.json ---\n${cut(quote(p.test), 20000)}`] : []), ...(p.guide ? [`--- guide.md ---\n${cut(p.guide, 20000)}`] : [])] };
    }
  },
  write_project: {
    title: 'Write a project', destructive: true,
    about: 'Makes a new project, or changes one of the user. Only what you give is changed. Everything is checked first, and with a mistake nothing is written. "copy_from" starts with a copy of an example. A board that runs keeps its old program until start_board.\nCircuit: {"parts":[{"id":"led1","type":"led","props":{"color":"red"}}],"wires":[{"from":"board.D4","to":"led1.anode"}]}. The ESP32 board has the id "board" and is always there. For another board than the ESP32 DevKit V1 put it into the parts with its setting: {"id":"board","type":"board","props":{"model":"XIAO ESP32C3"}}. describe_parts tells the types, pins and settings. Places (x, y) are found for you. An LED needs a resistor.',
    input: object({
      project: text('Name of the project: letters, numbers, - and _.'), copy_from: text('For a new project: the example or project to copy, for example "examples/06-temperature".'), title: text('Title for people.'), about: text('One sentence about it.'),
      files: { type: 'array', maxItems: 40, description: 'Whole files. The sketch is "sketch.ino". Files in data/ go into the flash memory (LittleFS), files in sd/ onto the memory card.', items: object({ name: text('For example sketch.ino, settings.h or data/index.html'), text: text('The whole text of the file.') }, ['name', 'text']) },
      edits: { type: 'array', maxItems: 40, description: 'Small changes in code files that are there.', items: object({ file: text('Name of the file.'), old_text: text('Text that is in the file exactly once.'), new_text: text('The text that takes its place.') }, ['file', 'old_text', 'new_text']) },
      circuit: { type: 'object', description: 'The whole circuit.', properties: { parts: { type: 'array', items: { type: 'object', properties: { id: text('For example led1'), type: text('For example led'), props: { type: 'object', description: 'Settings of the part.' } }, required: ['id', 'type'] } }, wires: { type: 'array', items: { type: 'object', properties: { from: text('For example board.D4'), to: text('For example led1.anode') }, required: ['from', 'to'] } } }, required: ['parts', 'wires'] },
      test: { type: 'object', description: 'A test for run_test: {"steps":[…]} with the steps of run_steps. Several: {"tests":[{"name":"no Wi-Fi","steps":[…]}]}, each one starts with a new board.', properties: { steps: { type: 'array', items: { type: 'object' } }, tests: { type: 'array', minItems: 1, items: { type: 'object', properties: { name: text('What it tests.'), steps: { type: 'array', items: { type: 'object' } } }, required: ['name', 'steps'] } } } },
      remove: { type: 'array', maxItems: 40, description: 'Files to delete from the project.', items: { type: 'string' } }
    }, ['project']),
    async run(args) {
      // Many models give the circuit and the test as files. That is right as well.
      for (const field of ['circuit', 'test']) {
        const file = args.files?.find(f => f.name === `${field}.json`);
        if (!file || args[field]) continue;
        try { args[field] = JSON.parse(file.text); } catch (e) { throw new Error(`Nothing was changed. ${file.name} is not right JSON: ${e.message}`); }
        args.files = args.files.filter(f => f !== file);
        const bad = wrong(tools.write_project.input.properties[field], args[field], file.name);
        if (bad.length) throw new Error(`Nothing was changed.\n${bad.join('\n')}`);
      }
      const p = await change(args, name => this.known.get(name)), strange = args.copy_from && p.test && !args.test && (args.files || args.circuit);
      this.known.set(p.name, p.stamp);
      return { data: short({ note: strange ? 'The test of the example came along (test.json). Does it still fit? Give a new "test", or remove it.' : undefined, project: p.ref, files: [...Object.keys(p.files), 'circuit.json', ...(p.test ? ['test.json'] : []), ...p.extra.map(x => x.file)], placed: p.placed, warnings: inspect(p.circuit).warnings }) };
    }
  },
  describe_parts: {
    title: 'Describe parts', readOnly: true,
    about: 'Tells how a part is wired and used: pins, settings, inputs (what a hand or the world can change, with limits), values that can be read, a tested wiring from an example, and the libraries. Without "types" it lists all parts.',
    input: object({ types: { type: 'array', maxItems: 10, items: { type: 'string' }, description: 'For example ["dht22", "oled"]. "board" is the ESP32: it shows all the boards that you can choose, with their pins.' } }),
    async run({ types = [] }) {
      if (!types.length) return { data: { parts: catalog() } };
      const bad = types.find(t => !every.includes(t));
      if (bad !== undefined) throw new Error(`There is no part "${bad}". The parts are: ${every.join(', ')}.`);
      return { data: { parts: await Promise.all([...new Set(types)].map(describe)) } };
    }
  },
  check_project: {
    title: 'Check a project', readOnly: true,
    about: 'Checks the circuit and compiles the sketch, without starting it. It tells to which part every GPIO leads, what is wrong with the wires, and the errors of the compiler with file and line. With "real_hardware" it is the compiler for the real board.',
    input: object({ project: projectName, real_hardware: hardware }, ['project']),
    async run({ project, real_hardware: real = false }, call) {
      const p = await load(project), { problems: bad, warnings, pins } = inspect(p.circuit), out = { circuit: short({ problems: bad, warnings, pins }) };
      await ready(p.circuit, real);
      const s = new Session(`agent-${this.id}-check${++this.count}`, p.name);
      s.real = real; s.setCircuit(p.circuit);   // the board has a setting for the size of the sketch
      s.on('event', e => { if (e.type === 'progress' && (e.waits || e.count)) call.say(e.waits ? standing[e.waits] : `Building: ${e.count} files`); });
      const stop = () => s.stop();
      call.signal.addEventListener('abort', stop);
      try {
        const work = s.run(p.files, { start: false }), r = await Promise.race([work, pause(call.end - Date.now()).then(() => null)]);
        if (!r) { work.catch(() => {}).then(() => s.close()); return { data: { ok: false, ...out, build: 'It needs more time. The computer goes on, so call check_project again.' }, failed: true }; }
        if (r.cancelled) throw new Error('The call was cancelled.');
        return { data: { ok: r.ok && !bad.length, ...out, build: short({ ok: r.ok, seconds: r.seconds && +r.seconds.toFixed(1), errors: problems(r.errors), warnings: problems(r.warnings), libraries: r.libraries, missing_libraries: r.missingLibraries, ...room(r) }) } };
      } finally { call.signal.removeEventListener('abort', stop); if (s.status !== 'building') { s.close(); if (s.dir) await rm(s.dir, { recursive: true, force: true }).catch(() => {}); } }
    }
  },
  start_board: {
    title: 'Start a board', open: true,
    about: `Builds a project and runs it on a simulated ESP32. It answers with the first text of the Serial Monitor, or with the errors of the compiler. The first build with a new library can take a minute: then the answer says "building", and the same call again waits for the rest. A board that runs already starts again with the files as they are now. Boards stop after 15 minutes without a call. "watch" is a page where the user can look at the board.`,
    input: object({ project: projectName, board: text('Another name for the board, to run several at once. Usually the name of the project.'), real_hardware: { ...hardware, description: `${hardware.description} Without it, a board that is there keeps its mode, and a new one starts in the usual way.` } }, ['project']),
    async run({ project, board: wanted, real_hardware: hard }, call) {
      const p = await load(project), name = wanted || p.name;
      if (!/^[\w-]{1,40}$/.test(name)) throw new Error('The name of a board has only letters, numbers, - and _.');
      if (!this.boards.has(name) && this.boards.size >= MOST) throw new Error(`There are ${MOST} boards already: ${[...this.boards.keys()].join(', ')}. Stop one with stop_board.`);
      let b = this.boards.get(name);
      const real = hard ?? !!b?.s.wanted;
      await ready(p.circuit, real);
      if (!b) {
        b = new Bench(`agent-${this.id}-${name}`, { name, files: p.files, circuit: p.circuit }, p.dir);
        b.name = name; this.boards.set(name, b); this.gone.delete(name); share(b.s);
      }
      return b.turn(call, async () => {
        if (!(b.building && b.stamp === p.stamp && b.s.wanted === real)) b.begin(p, real);
        if (!await b.ready()) return { data: { ...b.news(call), next: 'Call start_board again to wait for the end of the build.' } };
        const r = b.result, build = { seconds: r.seconds && +r.seconds.toFixed(1), libraries: r.libraries, warnings: problems(r.warnings), ...room(r) };
        if (!r.ok) return { failed: true, data: b.news(call, { status: 'not started', errors: r.cancelled ? [{ text: 'Somebody stopped the board.' }] : problems(r.errors), missing_libraries: r.missingLibraries }) };
        // The first words of the sketch, until it is quiet for a moment. The emulated chip of an ESP32 always says something when it starts, but on a slow computer this takes some seconds. An Uno or a Pico says nothing by itself.
        const speaks = real && !onlyReal(boardIn(p.circuit)), quiet = () => !b.since(b.first).replace(/^--- .* ---$/gm, '').trim();
        for (let i = 0; speaks && i < 80 && quiet() && b.s.status === 'running'; i++) await b.sleep(100);
        for (let i = 0, last = -1, calm = 0; i < 30 && calm < (real ? 10 : 5) && ['running', 'sleeping'].includes(b.s.status); i++) { await b.sleep(100); calm = i > 7 && b.end === last ? calm + 1 : 0; last = b.end; }
        const page = await call.page?.(), next = b.end;
        return { failed: b.s.status === 'error', data: b.news(call, { build: short(build), serial: cut(call.mask(b.since(b.first))), next_serial: next, watch: page && `${page}/?${p.folder === 'examples' ? 'example' : 'project'}=${p.name}&board=${b.s.id}` }) };
      });
    }
  },
  run_steps: {
    title: 'Use a board',
    about: `Does steps with a running board, one after the other, and stops at the first one that fails. The answer has the values, and the text that came in the Serial Monitor during the steps.\n${STEPS}`,
    input: object({ board, steps: { type: 'array', minItems: 1, maxItems: 60, items: { type: 'object' }, description: 'For example [{"press":"button1.pressed"},{"wait":"Pressed"},{"part":"led1.light","above":0.5}]' } }, ['steps']),
    async run({ board: name, steps }, call) {
      const b = this.board(name);
      return b.turn(call, async () => {
        if (!await b.ready()) return { failed: true, data: { ...b.news(call), next: 'The board is still building. Call again.' } };
        steps.forEach((s, i) => checkStep(b, s, i + 1));
        // After something was done, only new text is an answer to it.
        if (['press', 'set', 'pulse', 'type', 'visit', 'ota', 'socket', 'router', 'cut', 'restart', 'erase', 'baud', 'break', 'repair'].some(k => k in steps[0])) b.from = b.end;
        const began = b.end, values = [];
        let failed;
        try { await runSteps([b], steps, { read: (step, s, value) => { if (!('is' in s || 'above' in s || 'below' in s)) values.push({ step, value: typeof value === 'string' ? cut(call.mask(value), 3000) : value }); } }); }
        catch (e) { if (call.signal.aborted) throw e; failed = { step: e.step, what: steps[e.step - 1], error: cut(call.mask(e.message), 1500) }; }
        return { data: { ok: !failed, ...short({ failed, values }), ...b.news(call, { serial: cut(call.mask(b.since(began))), next_serial: b.end }) } };
      });
    }
  },
  read_board: {
    title: 'Look at a board', readOnly: true,
    about: 'Shows a running board: status, Wi-Fi, warnings and what you ask for in "include". Without a name it lists all boards when there are several.\nserial: the last text of the Serial Monitor · parts: values and inputs of all parts · pins: high, low, pwm or float · pictures: what the displays show · files: files in the flash memory and on the card (read one with the step "file") · phone: the Bluetooth phone.',
    input: object({ board, include: { type: 'array', items: { type: 'string', enum: ['serial', 'parts', 'pins', 'pictures', 'files', 'phone', 'computer'] }, description: 'Usually serial and parts.' }, since: { type: 'integer', minimum: 0, description: 'Only text after this place: "next_serial" of an earlier answer.' } }),
    async run({ board: name, include = ['serial', 'parts'], since }, call) {
      if (!name && this.boards.size !== 1) return { data: { boards: [...this.boards.values()].map(b => ({ board: b.name, project: b.ref, status: b.building ? 'building' : b.s.status })) } };
      const b = this.board(name), s = b.s, out = {}, images = [];
      b.used = Date.now();
      if (include.includes('serial')) { const all = call.mask(b.since(Math.max(since ?? 0, b.first))); out.serial = since === undefined ? all.slice(-3000) : cut(all); out.next_serial = b.end; }
      if (include.includes('parts')) out.parts = Object.fromEntries(s.circuit.parts.map(p => [p.id, short({ ...(p.hand || p.input), ...Object.fromEntries(Object.entries(s.covered(p.view)).filter(([k, v]) => k !== 'image' && !(k === 'off' && !v)).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(3) : typeof v === 'string' ? cut(call.mask(v), 1000) : v])) })]).filter(([, v]) => Object.keys(v).length));
      if (include.includes('pins')) out.pins = s.state().levels;
      if (include.includes('files')) out.files = (await listFiles(s.store || s.project)).flatMap(({ place, files }) => files.map(f => ({ file: `${place}${f.path}`, bytes: f.size }))).slice(0, 200);
      if (include.includes('phone')) out.phone = s.phone.view;
      if (include.includes('computer')) out.computer = s.computer.view;
      if (include.includes('pictures')) for (const p of s.circuit.parts) if (p.view.image) images.push({ name: p.id, png: picture(p) });
      if (include.includes('pictures') && !images.length) out.pictures = 'No display shows a picture now.';
      return { data: b.news(call, out), images };
    }
  },
  run_test: {
    title: 'Run a test', open: true,
    about: 'Builds a project and does all steps of its test (test.json) on a new board with an empty memory, which stops at the end. Good to see if a change broke something. write_project saves a test.',
    input: object({ project: projectName, real_hardware: hardware, limit_seconds: { type: 'integer', minimum: 5, maximum: 600, description: `For long tests, when your client can wait. Usually ${SECONDS}.` } }, ['project']),
    async run({ project, real_hardware: real = false, limit_seconds: limit }, call) {
      const p = await load(project), cases = casesOf(p.test);
      const slow = await ready(p.circuit, real);
      if (!cases[0]?.steps?.length) throw new Error(`"${project}" has no test. Save one with write_project: {"project": "${project}", "test": {"steps": [{"wait": "Ready"}]}}.`);
      if (p.test.cloud) throw new Error('The test of this example needs a stand-in for Arduino Cloud. It works only with: npm test -- 14-arduino-cloud');
      if (limit) call.end = Date.now() + limit * 1000;
      const names = `test-${p.name}-${createHash('sha256').update(p.dir).digest('hex').slice(0, 8)}`;   // no project of the user has this name, so its memory is safe
      let all = [];
      const stop = () => all.forEach(b => b.s.stop());
      call.signal.addEventListener('abort', stop);
      const late = setTimeout(stop, call.end - Date.now());
      try {
        const passed = [];
        for (const test of cases) {
          for (const b of all) { this.tests.delete(b); b.close(); }
          const r = await runTest({ id: `agent-${this.id}-test${++this.count}`, name: names, Kind: Bench, project: { ...p, name: names, keys: p.name }, source: p.dir, test, fresh: true,
            made: boards => { all = boards; for (const b of all) { b.call = call; b.s.real = real; if (slow) b.patience = 3; b.s.setBaud(speedOf(p.files)); this.tests.add(b); } } });
          if (call.signal.aborted) throw new Error('The call was cancelled.');
          const one = { ...(test.name ? { test: test.name } : {}), steps: r.steps, of: test.steps?.length, seconds: r.seconds && +r.seconds.toFixed(1) };
          if (r.ok) { passed.push(short(one)); continue; }
          const over = Date.now() > call.end ? 'The time of this call is over. Try "limit_seconds", or call again: the second build is faster.' : undefined;
          return { data: short({ ok: false, ...one, error: over || (r.missing ? r.skipped : r.error), missing_libraries: r.missing, what: r.step ? test.steps[r.step - 1] : undefined, passed: passed.map(t => t.test), serial: r.log && cut(call.mask(r.log), 2500) }) };
        }
        return { data: cases.length > 1 ? { ok: true, tests: passed } : { ok: true, ...passed[0] } };
      } finally { clearTimeout(late); call.signal.removeEventListener('abort', stop); for (const b of all) { this.tests.delete(b); b.close(); } }
    }
  },
  stop_board: {
    title: 'Stop a board', idempotent: true,
    about: 'Stops a board. Its project and its flash memory stay. Without a name it stops all your boards.',
    input: object({ board: text('Name of the board. Leave it out to stop all.') }),
    async run({ board: name }) {
      const all = name === undefined ? [...this.boards.values()] : [this.board(name)];
      for (const b of all) this.drop(b, 'It was stopped with stop_board.');
      return { data: { stopped: all.map(b => b.name) } };
    }
  },
  search_libraries: {
    title: 'Search for Arduino libraries', readOnly: true, open: true,
    about: 'Searches in the official list of Arduino libraries, with words or with the name of a header ("DHT.h"). Without words it shows what is installed. It needs the internet, and loads the list once a day.',
    input: object({ words: text('For example "dht sensor" or "PubSubClient.h".') }),
    async run({ words = '' }) {
      if (!words.trim()) return { data: { installed: (await installed()).map(l => `${l.name} ${l.version}`) } };
      return { data: { found: (await search(words)).slice(0, 12).map(l => short({ name: l.name, version: l.version, about: l.about.slice(0, 160), author: l.author.slice(0, 60), installed: l.installed })) } };
    }
  },
  install_library: {
    title: 'Install an Arduino library', open: true, idempotent: true,
    about: 'Loads a library, and the libraries that it needs, from the server of Arduino into the folder "libraries" of the simulator. Every file is compared with its checksum. Not every library works in the simulator.',
    input: object({ name: text('The exact name from search_libraries, for example "DHT sensor library", or with a version: "ArduinoJson@7.4.2".') }, ['name']),
    async run({ name }, call) {
      let job = this.installs.get(name);
      if (!job) { job = { text: '' }; this.installs.set(name, job); job.end = install(name, t => { job.text = t; }).then(done => { job.done = done; }, e => { job.error = e; }).finally(() => this.installs.delete(name)); }
      while (!job.done && !job.error) {
        if (call.signal.aborted) throw new Error('The call was cancelled. The download goes on.');
        if (Date.now() > call.end) return { data: { installing: name, now: job.text, next: 'Call install_library again to wait for the end.' } };
        if (job.text) call.say(job.text);
        await Promise.race([job.end, pause(200)]);
      }
      if (job.error) throw job.error;
      return { data: job.done.length ? { installed: job.done } : { installed: [], note: `"${name}" was there already.` } };
    }
  }
};

export const instructions = `This server is a simulator for the ESP32 (Arduino sketches), for the Arduino Uno R3 and the Nano, for the Uno R4 and the Nano R4, and for the Raspberry Pi Pico boards. The sketch is really compiled and runs together with its circuit, so you can test it without hardware.
Usual way: list_projects or describe_parts to find a start · write_project (with copy_from for an example) · check_project · start_board · run_steps to press buttons, set sensors, wait for text and look at pins · change it and call start_board again · save the steps as a test and use run_test · stop_board.
The user can watch a board at the address "watch" that start_board gives. Keys of the user are shown as •••••••• and are used by name in a sketch.
It is a simulation: what differs from a real board is in docs/LIMITS.md of the simulator. With "real_hardware": true, start_board, check_project and run_test use the firmware for a real board on an emulated chip. That is slower, and good for a last check before the real board, or when a crash or the memory matters.`;

export class Agent {
  constructor({ idle = IDLE } = {}) {
    this.id = randomUUID().slice(0, 8); this.count = 0;
    this.boards = new Map(); this.tests = new Set(); this.gone = new Map(); this.known = new Map(); this.installs = new Map();   // known: how a project looked when the agent saw it last
    this.timer = setInterval(() => { for (const b of this.boards.values()) if (!b.call && !b.building && !b.s.listeners_ && Date.now() - b.used > idle) this.drop(b, `It was stopped after ${Math.round(idle / 60e3)} minutes without a call.`); }, Math.min(30000, idle));
    this.timer.unref();
  }
  board(name) {
    if (name === undefined && this.boards.size === 1) return [...this.boards.values()][0];
    const b = this.boards.get(name), all = [...this.boards.keys()];
    if (b) return b;
    throw new Error(name === undefined ? all.length ? `Which board? These run: ${all.join(', ')}.` : 'No board runs. Start one with start_board.' : `There is no board "${name}". ${this.gone.get(name) || ''} ${all.length ? `These run: ${all.join(', ')}.` : 'Start one with start_board.'}`.replace('  ', ' '));
  }
  drop(b, why) { this.boards.delete(b.name); this.gone.set(b.name, why); share(b.s, false); return b.close(); }
  /** The agent has gone: nothing goes on running. */
  close() { clearInterval(this.timer); return Promise.all([...[...this.boards.values()].map(b => this.drop(b, '')), ...[...this.tests].map(b => b.close())]); }

  /**
   * One call of a tool. Returns { content, structuredContent?, isError? } as MCP wants it. A mistake is an answer, too, so that the agent can correct it.
   * signal: ends the call. say(text): how far it is. page(): the address of the simulator for a browser.
   */
  async call(name, args = {}, { signal = new AbortController().signal, say = () => {}, page } = {}) {
    const tool = tools[name];
    await prepareSecrets();
    const mask = await allKeys(), answer = [], began = Date.now(), call = { signal, page, mask, say: t => { now = mask(t); say(now); }, end: began + SECONDS * 1000 };
    let now = tool.title;
    const alive = setInterval(() => say(`${now} · ${Math.round((Date.now() - began) / 1000)} s`), 5000);   // some clients wait longer when they hear something
    try {
      args = Object.fromEntries(Object.entries(args).filter(([, v]) => v !== null));   // some clients send null for what they leave out
      // Many models write a list or an object as a text with JSON in it.
      for (const [k, v] of Object.entries(args)) if (typeof v === 'string' && ['object', 'array'].includes(tool.input.properties[k]?.type)) try { args[k] = JSON.parse(v); } catch { /* the check below says it */ }
      const bad = wrong(tool.input, args);
      if (bad.length) throw new Error(bad.join('\n'));
      const { data, blocks, images = [], failed } = await tool.run.call(this, args, call), clean = data && deep(data, mask);
      if (clean) answer.push({ type: 'text', text: quote(clean) });
      for (const t of blocks || []) answer.push({ type: 'text', text: mask(t) });
      for (const i of images) answer.push({ type: 'text', text: `Picture of ${i.name}:` }, { type: 'image', data: i.png.toString('base64'), mimeType: 'image/png' });
      return { content: answer, ...(clean && !images.length ? { structuredContent: clean } : {}), ...(failed ? { isError: true } : {}) };
    } catch (e) {
      if (e.name !== 'Error') console.error(mask(e.stack));   // a mistake of the simulator, not of the agent
      return { content: [{ type: 'text', text: mask(e.message) }], isError: true };
    } finally { clearInterval(alive); }
  }
}
