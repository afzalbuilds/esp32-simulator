// Projects, parts and circuits as an AI agent reads and writes them (agent.mjs). It gets clear errors, and nothing outside of the project folders.
import { createHash } from 'node:crypto';
import { cp, lstat, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { boardOf, boards, factsOf, gpioOf, named, usbModeOf, usual } from '../parts/boards/index.mjs';
import { range } from '../parts/boards/chips.mjs';
import { schemesOf, schemeWord } from '../parts/boards/schemes.mjs';
import { carriedBy, create, parts, pinsOf, sizeOf, types } from '../parts/index.mjs';
import { root } from './build.mjs';
import { Circuit } from './circuit.mjs';
import { walk } from './files.mjs';
import { base, isCode, list, open, save } from './http.mjs';
import { Logic } from './logic.mjs';
import { inputsOf } from './inputs.mjs';
import { badStep, casesOf } from './steps.mjs';

const dots = '••••••••', most = 1e6, isName = n => /^[\w-]{1,60}$/.test(n);
const names = all => [...all].join(', ');
/** Words that look like the wrong one, for the message of an error. */
function near(word, all) {
  const w = String(word).toLowerCase().replace(/[^a-z0-9]/g, ''), plain = [...all].map(a => [a, a.toLowerCase().replace(/[^a-z0-9]/g, '')]);
  const hits = plain.filter(([, a]) => w && (a.includes(w) || w.includes(a))).map(([a]) => a);
  return hits.length ? ` Do you mean ${hits.slice(0, 4).join(' or ')}?` : '';
}

/** "examples/01-blink" or "my-lamp" → its folder and its name. */
export function parse(ref) {
  const [, folder, name] = /^(?:(examples|projects)\/)?([^/]*)$/.exec(String(ref).trim()) || [];
  if (!name || !isName(name)) throw new Error(`"${ref}" is not the name of a project. A name has only letters, numbers, - and _, for example "my-lamp". An example is written "examples/01-blink".`);
  return { folder: folder || 'projects', name, ref: folder === 'examples' ? `examples/${name}` : name };
}
/** The place of a file in a project. A link in the file system could lead to any place of the computer, so links are refused. */
async function place(dir, ...path) {
  let at = dir;
  for (const p of ['', ...path]) {
    at = join(at, p);
    const s = await lstat(at).catch(() => null);
    if (!s) break;
    if (s.isSymbolicLink()) throw new Error(`"${path.join('/') || 'This project'}" is a link to another place. Only files inside of the project folders can be used.`);
  }
  return join(dir, ...path);
}
const stampOf = p => createHash('sha1').update(JSON.stringify([p.files, p.circuit, p.test, p.extra])).digest('hex');

/** Everything of a project: code, circuit, test, the names of files for the memory of the board, and the names of the keys. */
export async function load(ref) {
  const { folder, name } = parse(ref), dir = join(base(folder), name);
  await place(dir);
  for (const f of await readdir(dir).catch(() => [])) if (isCode(f) || ['circuit.json', 'test.json', 'data', 'sd'].includes(f)) await place(dir, f);
  const p = await open(folder, name).catch(e => { throw new Error(`The files of "${ref}" cannot be read: ${e.message}`); });
  if (!p) {
    const all = [...(await list('projects')).map(p => p.name), ...(await list('examples')).map(p => `examples/${p.name}`)];
    throw new Error(`There is no project "${ref}".${near(name, all) || ' list_projects shows all of them.'}`);
  }
  const text = await readFile(join(dir, 'test.json'), 'utf8').catch(() => null), extra = [];
  for (const f of ['data', 'sd']) extra.push(...(await walk(join(dir, f))).map(x => ({ file: `${f}${x.path}`, size: x.size })));
  let test = null;
  try { test = text && JSON.parse(text); } catch (e) { throw new Error(`test.json of "${ref}" is not correct JSON: ${e.message}`); }
  const out = { ...(p.guide ? { guide: p.guide } : {}), ref: folder === 'examples' ? `examples/${name}` : name, folder, name, dir, files: p.files, circuit: p.circuit, test, extra, keys: [...p.secrets.matchAll(/#define (\w+)/g)].map(m => m[1]) };
  return { ...out, stamp: stampOf(out) };
}

const isPlace = p => [p.x, p.y].every(v => Number.isFinite(v) && Math.abs(v) <= 4000);
/** Finds the mistakes in a circuit, and adds what may be missing: the board, places for the parts, and colors of the wires. */
export function tidy(circuit, old = null) {
  const bad = [], before = new Map((old?.parts || []).map(p => [p.id, p])), all = [], byId = new Map(), added = [];
  if (!Array.isArray(circuit?.parts) || !Array.isArray(circuit?.wires ?? [])) return { bad: ['A circuit needs "parts": [ … ] and "wires": [ … ].'] };
  for (const p of circuit.parts) {
    const id = String(p?.id ?? ''), kind = types.includes(p?.type) && parts[p.type];
    if (!/^[A-Za-z][\w-]{0,40}$/.test(id)) { bad.push(`A part needs an "id" of letters and numbers, for example "led1". This one has ${JSON.stringify(p?.id)}.`); continue; }
    if (byId.has(id)) { bad.push(`Two parts have the id "${id}".`); continue; }
    if (!kind) { bad.push(`${id}: there is no part type "${p.type}".${near(p.type, types) || ' describe_parts shows all types.'}`); continue; }
    if (p.type === 'board' && all.some(q => q.type === 'board')) { bad.push('A circuit has only one board.'); continue; }
    const props = {};
    for (const [k, v] of Object.entries(p.props || {})) {
      const s = kind.props?.[k];
      if (!s) { bad.push(`${id}: ${p.type} has no setting "${k}". It has: ${names(Object.keys(kind.props || {})) || 'none'}.`); continue; }
      props[k] = s.options ? String(v) : typeof s.value === 'number' ? +v : String(v);
      if (s.options && !s.options.includes(props[k])) bad.push(`${id}: "${k}" cannot be ${JSON.stringify(v)}. It can be: ${names(s.options)}.`);
      if (typeof s.value === 'number' && !Number.isFinite(props[k])) bad.push(`${id}: "${k}" must be a number.`);
    }
    if (p.type === 'board' && kind.props.scheme.options.includes(props.scheme) && boards.has(props.model || usual)) {   // not every board has every one
      const board = boardOf({ props }), has = Object.keys(schemesOf(board));
      if (!has.length) bad.push(`${id}: the ${board.name} has no Partition Scheme. Leave "scheme" out.`);
      else if (!has.includes(props.scheme)) bad.push(`${id}: the ${board.name} has no ${schemeWord(board)} ${JSON.stringify(props.scheme)}. It can be: ${names(has)}.`);
    }
    if (p.type === 'board' && props.numbering && boards.has(props.model || usual) && !boards.get(props.model || usual).numbers) bad.push(`${id}: the setting "numbering" is only for these boards: ${names([...boards.values()].filter(b => b.numbers).map(b => b.name))}.`);
    if (p.type === 'board' && props.usb && boards.has(props.model || usual) && !usbModeOf(boards.get(props.model || usual))) bad.push(`${id}: the setting "usb" is only for a board with the ESP32-S3: ${names([...boards.values()].filter(usbModeOf).map(b => b.name))}.`);
    if (p.type === 'board' && props.position && boards.has(props.model || usual) && !boards.get(props.model || usual).positions) bad.push(`${id}: the setting "position" is only for a board with a display: ${names([...boards.values()].filter(b => b.positions).map(b => b.name))}.`);
    for (const k of Object.keys(p.input || {})) if (!(k in (kind.input || {}))) bad.push(`${id}: ${p.type} has no input "${k}". It has: ${names(Object.keys(kind.input || {})) || 'none'}.`);
    const was = before.get(id), at = isPlace(p) ? p : was?.type === p.type && isPlace(was) ? was : p.type === 'board' ? { x: 320, y: 40 } : null;
    if ((p.x ?? p.y) !== undefined && !isPlace(p)) bad.push(`${id}: x and y are numbers from -4000 to 4000. Leave them out, and the part gets a free place.`);
    const part = { id, type: p.type, ...(at ? { x: at.x, y: at.y } : {}), ...(Object.keys(props).length ? { props } : {}), ...(Object.keys(p.input || {}).length ? { input: p.input } : {}) };
    all.push(part); byId.set(id, part);
  }
  if (!all.some(p => p.type === 'board')) { const was = [...before.values()].find(p => p.type === 'board'), b = { id: was?.id || 'board', type: 'board', ...(was && isPlace(was) ? { x: was.x, y: was.y } : { x: 320, y: 40 }) }; if (byId.has(b.id)) bad.push(`The id "${b.id}" belongs to the board.`); else { all.unshift(b); byId.set(b.id, b); } }
  for (const c of carriedBy(create(all.find(p => p.type === 'board')))) if (byId.has(c.id)) bad.push(`The id "${c.id}" belongs to a part on the board itself (${parts[c.type].label}). circuit.json does not have it. Give your part another id.`);
  if (bad.length) return { bad };
  const wires = [], oldWires = new Map((old?.wires || []).map(w => [`${w.from} ${w.to}`, w]));
  for (const w of circuit.wires || []) {
    for (const end of [w?.from, w?.to]) {
      const [id, ...pin] = String(end ?? '').split('.'), p = byId.get(id);
      if (!p) { bad.push(`Wire ${w?.from} – ${w?.to}: there is no part "${id}". The parts are: ${names(byId.keys())}.`); continue; }
      const has = Object.entries(pinsOf(create(p))).filter(([, q]) => !q.hidden).map(([n]) => n);
      if (!has.includes(pin.join('.'))) bad.push(`Wire ${w.from} – ${w.to}: ${id} (${p.type === 'board' ? boardOf(p).name : p.type}) has no pin "${pin.join('.')}". Its pins are: ${names(has)}.`);
    }
    const was = oldWires.get(`${w?.from} ${w?.to}`), via = Array.isArray(w?.via) ? w.via : was?.via;
    wires.push({ from: w?.from, to: w?.to, color: typeof w?.color === 'string' ? w.color : was?.color || wireColor(w?.from, w?.to, wires.length), ...(via ? { via } : {}) });
  }
  if (bad.length) return { bad };
  for (const p of all) if (p.x === undefined) { Object.assign(p, freePlace(p, all, wires)); added.push(p.id); }
  return { bad, added, circuit: { title: String(circuit.title ?? old?.title ?? ''), about: String(circuit.about ?? old?.about ?? ''), parts: all, wires } };
}
const wireColor = (a, b, n) => { const s = `${a} ${b}`; return /GND|gnd|minus|cathode/.test(s) ? 'black' : /VIN|VBUS|5V|3V3|vcc|plus/.test(s) ? 'red' : ['green', 'yellow', 'blue', 'orange', 'purple'][n % 5]; };
/** A free place on the side of the board where the wires of the part go to. */
function freePlace(part, all, wires) {
  const board = all.find(p => p.type === 'board'), [bw, bh] = sizeOf(create(board)), [w, h] = sizeOf(create(part)), pins = pinsOf(create(board));
  const seen = new Set([part.id]), found = [];
  for (const id of seen) for (const q of wires) for (const [a, b] of [[q.from, q.to], [q.to, q.from]]) if (a.split('.')[0] === id) { const [other, ...pin] = b.split('.'); if (other !== board.id) seen.add(other); else if (!/GND|3V3|VIN|VBUS|5V/.test(b)) found.push(pins[pin.join('.')]); }
  const count = s => found.filter(q => q.side === s).length, side = ['right', 'left', 'bottom', 'top'].sort((a, b) => count(b) - count(a))[0], across = side === 'bottom' || side === 'top', middle = k => found.reduce((sum, q) => sum + q[k], 0) / found.length;
  const wanted = across ? board.x + middle('x') - w / 2 : board.y + (found.length ? middle('y') : 200) - h / 2, away = far => ({ right: board.x + bw + far, left: board.x - far - w, bottom: board.y + bh + far, top: board.y - far - h })[side];
  const others = all.filter(p => p.x !== undefined).map(p => { const [ow, oh] = sizeOf(create(p)); return [p.x - 24, p.y - 24, p.x + ow + 24, p.y + oh + 24]; });
  const free = (x, y) => others.every(([x0, y0, x1, y1]) => x + w <= x0 || x >= x1 || y + h <= y0 || y >= y1);
  for (let far = 70; far < 12000; far += 40) for (let off = 0; off <= 320; off += 20) for (const along of [wanted + off, wanted - off]) { const [x, y] = across ? [along, away(far)] : [away(far), along]; if ((across || y >= Math.min(-40, board.y)) && free(x, y)) return { x: Math.round(x), y: Math.round(y) }; }
  return { x: board.x, y: board.y };   // cannot happen, but this must end in any case
}

/** Looks at a circuit without a sketch: which GPIO leads where, and what is wrong already now. */
export function inspect(json) {
  const { bad, circuit } = tidy(json);
  if (!circuit) return { problems: bad, warnings: [], pins: {} };
  const c = new Circuit(circuit), warnings = [], pins = {}, own = `${c.board.id}.`;
  const logic = new Logic(c, { send() {}, hint: t => warnings.push(t), changed() {}, show() {}, level() {}, ports: () => [] });
  c.solve(); logic.volts(c);
  warnings.push(...c.solve().faults);
  const wired = new Set(c.wires.flatMap(w => [w.from.split('.')[0], w.to.split('.')[0]])), at = k => [...c.node].filter(([, n]) => n === k).map(([end]) => end);
  // A pin can feed a small sensor, only while the sketch measures. Then the question is if it works while this pin is HIGH.
  const fed = new Circuit(circuit);
  for (const p of fed.parts) for (const n of fed.gpioAt.get(fed.node.get(`${p.id}.vcc`)) || []) if (!range(fed.model.chip.readOnly).includes(n)) fed.setPin(n, { mode: 3, output: 1 });
  fed.solve();
  for (const p of c.parts) if (p !== c.board && !p.carried) { if (!wired.has(p.id)) warnings.push(`${p.id} (${p.type}) has no wires.`); else if (p.view.off && fed.byId.get(p.id).view.off) warnings.push(`${p.id} (${p.type}) has no power. Check its wires to a power pin and to GND.`); else if (p.view.warn) warnings.push(`${p.id} (${p.type}): ${p.view.warn}`); }
  for (const [pin, { hidden, label }] of Object.entries(pinsOf(c.board))) {
    const gpio = gpioOf(pin, c.model), name = c.model.numbered || label !== pin ? pin : `${pin} (GPIO ${gpio})`;
    if (gpio === null || (hidden && !c.model.numbered) || c.model.printed.get(gpio) !== pin) continue;
    const k = c.node.get(own + pin), ends = [], behind = [];
    for (const end of at(k)) {
      if (end.startsWith(own) && gpioOf(end.slice(own.length), c.model) === gpio) continue;   // the pin itself, or a second one with the same GPIO
      ends.push(end);
      const [id, leg] = end.split('.'), p = c.byId.get(id);
      if (p.type === 'resistor') { const k2 = c.node.get(`${id}.${leg === 'a' ? 'b' : 'a'}`); behind.push(...(k2 === -1 ? ['GND'] : at(k2).filter(e => e.split('.')[0] !== id)).map(e => `${e} (through ${id}, ${p.props.ohms} ohm)`)); }
    }
    if (k === -1) pins[name] = ['GND']; else if (ends.length) pins[name] = [...ends, ...behind];
  }
  return { problems: [], warnings: [...new Set(warnings.map(t => named(t, c.model)))], pins };
}

/** Writes a project. Everything is checked first, so a mistake changes nothing. known: what the agent saw last, so that it does not overwrite work that it does not know. */
export async function change({ project, copy_from: from, title, about, files = [], edits = [], circuit, test, remove = [] }, known = () => null) {
  const { folder, name } = parse(project), dir = join(base('projects'), name), bad = [];
  if (folder === 'examples') throw new Error(`Examples stay as they are. Make a copy: {"project": "my-${name.replace(/^\d+-/, '')}", "copy_from": "${project}"}.`);
  await place(dir);
  const there = await lstat(dir).then(() => true, () => false), old = there ? await load(name) : from ? await load(from) : null;
  if (there && from) throw new Error(`The project "${name}" exists already. A copy needs a new name.`);
  if (there && !known(name)) throw new Error(`The project "${name}" exists already. Look at it first with read_project, or take another name.`);
  if (there && known(name) !== old.stamp) throw new Error(`The project "${name}" was changed by somebody else since you read it. Look at it again with read_project.`);
  const now = { ...old?.files }, extra = {};
  for (const { name: f, text } of files) {
    const path = String(f).split('/');
    if (String(text).includes(dots)) bad.push(`${f}: the dots ${dots} stand for a key that you cannot see. Use the name of the key instead, for example SECRET_WIFI_PASSWORD.`);
    else if (Buffer.byteLength(String(text)) > most) bad.push(`${f}: a file can have 1 MB.`);
    else if (/^arduino_secrets\.h$/i.test(f)) bad.push('arduino_secrets.h: only the user writes the keys. A sketch uses them with #include "arduino_secrets.h" and names such as SECRET_WIFI_PASSWORD.');
    else if (/^(circuit|test)\.json$/i.test(f)) bad.push(`${f}: use the field "${f.split('.')[0]}" of this tool.`);
    else if (isCode(f)) now[f] = String(text);
    else if (['data', 'sd'].includes(path[0]) && path.length > 1 && path.length < 7 && path.slice(1).every(p => /^[^\\:*?"<>|\x00-\x1f]{1,80}$/.test(p) && !/^\.+$/.test(p))) extra[f] = String(text);
    else bad.push(`${f}: this file name is not allowed. A project has code files (.ino, .h, .hpp, .cpp, .c), and files for the memory of the board in data/ and for a memory card in sd/.`);
  }
  for (const { file, old_text: a, new_text: b } of edits) {
    const text = now[file], count = text === undefined ? 0 : text.split(a).length - 1;
    if (/^(circuit|test)\.json$/i.test(file)) bad.push(`${file}: give all of it in the field "${file.split('.')[0]}" of this tool.`);
    else if (text === undefined) bad.push(`${file}: this project has no such code file. It has: ${names(Object.keys(now)) || 'none'}.`);
    else if (!a || count !== 1) bad.push(`${file}: old_text is ${count ? `${count} times` : 'not'} in this file. It must be there exactly once: ${JSON.stringify(String(a).slice(0, 120))}`);
    else if (String(b).includes(dots)) bad.push(`${file}: the dots ${dots} stand for a key that you cannot see.`);
    else now[file] = text.replace(a, () => b);
  }
  for (const f of remove) { if (f in now) delete now[f]; else if (!old?.extra.some(x => x.file === f) && !(f === 'test.json' && old?.test)) bad.push(`${f}: this project has no such file.`); }
  if (!Object.keys(now).some(f => f.endsWith('.ino'))) bad.push('A project needs a sketch, for example the file "sketch.ino".');
  const tidied = tidy({ ...(circuit || old?.circuit || { parts: [] }), title: title ?? circuit?.title ?? (there ? old.circuit.title : name), about: about ?? circuit?.about ?? old?.circuit.about ?? '' }, old?.circuit);
  bad.push(...tidied.bad);
  if (test) for (const { name: n, steps } of casesOf(test).length ? casesOf(test) : [{}]) {
    const at = n ? `test "${n}"` : 'test';
    if (!Array.isArray(steps) || !steps.length) bad.push(`${at}: it needs "steps": [ … ], the same steps as in run_steps.`);
    else steps.forEach((s, i) => { const why = badStep(s); if (why) bad.push(`${at}, step ${i + 1}: ${why}.`); });
  }
  if (bad.length) throw new Error(`Nothing was changed.\n- ${bad.join('\n- ')}`);

  for (const f of [...Object.keys(now), ...Object.keys(extra), ...remove, 'circuit.json', 'test.json']) await place(dir, ...f.split('/'));
  await save({ name, files: now, circuit: tidied.circuit, from: from && parse(from) });
  for (const f of remove) await rm(join(dir, ...f.split('/')), { force: true });
  for (const [f, text] of Object.entries(extra)) { const file = join(dir, ...f.split('/')); await mkdir(dirname(file), { recursive: true }); await writeFile(file, text); }
  if (test) await writeFile(join(dir, 'test.json'), `${JSON.stringify(test, null, 2)}\n`);
  else if (from && old.test) await cp(join(old.dir, 'test.json'), join(dir, 'test.json'));
  return { ...await load(name), placed: tidied.added };
}

// ---------- parts ----------
/** The example with the fewest parts that uses this part: its wires are tested. */
let used = null;
export async function exampleOf(type) {
  used ||= (async () => {
    const all = new Map();
    for (const { name } of await list('examples')) {
      const circuit = JSON.parse(await readFile(join(root, 'examples', name, 'circuit.json'), 'utf8')), test = JSON.parse(await readFile(join(root, 'examples', name, 'test.json'), 'utf8').catch(() => '{}'));
      // The smallest one, and better one with the usual board than with another one.
      const size = circuit.parts.length + (boardOf(circuit.parts.find(p => p.type === 'board')).name === usual ? 0 : 100);
      for (const p of circuit.parts) if ((all.get(p.type)?.size ?? Infinity) > size) all.set(p.type, { name, circuit, size, libraries: test.libraries });
    }
    return all;
  })();
  return (await used).get(type);
}
/** What the names of the pins do not tell, for agents. For people it is in docs/PARTS.md. */
const divider = 'It is only a resistor. Build a voltage divider: 3V3, this part, a GPIO with an analog input, a resistor of 10 kΩ, GND.';
export const notes = {
  board: 'The setting "model" chooses the board, see "boards". Without it, this is the ESP32 DevKit V1 with 30 pins. There D4 is GPIO 4. TX2 is GPIO 17, RX2 is 16, VP is 36, VN is 39. D34, D35, VP and VN can only read. 3V3 gives 3.3 V, VIN gives 5 V. A pin allows 3.3 V and about 40 mA. With Wi-Fi on, analogRead works only with D32 to D35, VP and VN. The setting "scheme" is the Partition Scheme: how much room the flash memory has for the sketch and for files. A sketch can be too big only in real hardware mode. Not every board has every scheme. The setting "numbering" is only for the Arduino Nano ESP32: there a sketch writes the number of a pin and not the GPIO, see its facts. The setting "position" is only for a board with a display: it must fit to setRotation() of the sketch. The Arduino Uno R3 and the Arduino Nano have another chip, with 5 V at their pins, 2 KB of memory, and no Wi-Fi or Bluetooth: see their facts. The Arduino Uno R4 WiFi, the Uno R4 Minima and the Nano R4 have a third chip, also with 5 V. A pin of them gives only 8 mA, so an LED needs 560 ohms or more, and a digital input is HIGH only from 4 V on: a sensor with a 3.3 V output, such as the PIR, belongs to an analog pin there. The Uno R4 WiFi has a matrix of 12 x 8 lights: a step can look at them with "pixel" and "lit" of the board. The four Raspberry Pi Pico boards have 3.3 V, and their pins are GP0 to GP28; in the sketch it is only the number, 15 for GP15. Their setting "scheme" is the menu Flash Size, and LittleFS needs one with FS. Wi-Fi of the Uno R4 WiFi works with #include <WiFiS3.h>, its Bluetooth does not work here yet. Wi-Fi of the Raspberry Pi Pico W and Pico 2 W works with #include <WiFi.h>, also WebServer.h, HTTPClient.h and WiFiClientSecure.h; names in the home network come from LEAmDNS.h, and the time from NTP.begin(). After the router was away, the sketch must call WiFi.begin() again. Their Bluetooth does not work here yet. All of these boards always run the real program of the Arduino IDE.',
  display: 'The display of the board and its touch panel. Look at it with read_board and "pictures". Steps: {"press":"board-display.finger","to":"120 160"} is a touch in the middle, {"pixel":"board-display","at":[120,160],"is":"red"} reads the color of one point. Both count as with setRotation(0). The touch panel measures 200 to 3700 along the long side and 240 to 3800 along the short one.',
  photocell: 'It is at an analog pin of the board. More light gives a LOWER voltage: about 15 mV in a normal room, and more than 100 mV only when it is nearly dark. So the sketch needs analogSetAttenuation(ADC_0db), or analogRead gives 0.',
  led: 'It needs a resistor of about 220 to 330 Ω in its line.', 'rgb-led': 'Common minus. Each color needs its own resistor.', neopixel: 'Connect dout with the next din for a longer chain.', buzzer: 'A passive one needs tone(), an active one only HIGH.',
  button: '1a and 1b are one side, 2a and 2b the other one. Between a GPIO with INPUT_PULLUP and GND it reads LOW while it is pressed.', 'slide-switch': 'com is connected with a, and with b when it is on.', joystick: 'vrx and vry are analog, sw is LOW while it is pressed (INPUT_PULLUP).', touch: 'For touchRead(): a low number when it is touched. On an ESP32-S3 it is the other way around: a high one.',
  ds18b20: 'dq needs a resistor of 4.7 kΩ to vcc.', ldr: divider, ntc: divider, soil: 'out is analog. Wet soil gives a LOWER voltage.', pir: 'It needs 5 V (pin VIN, 5V or VBUS).', vl53l0x: 'I2C, address 0x29. Two of them on one bus: hold xshut of both LOW, wake one after the other, and give each a new address with begin(0x30). gpio1 is LOW while a new measurement waits. It sees 1.2 m far, and 2 m with VL53L0X_SENSE_LONG_RANGE. RangeStatus 4 means: nothing there.', bme680: 'I2C, address 0x77, or 0x76 with sdo at GND. Leave cs without a wire. The value "gas" is in kiloohm: fresh air is a high number.', aht20: 'I2C, address 0x38, always.', sht31: 'I2C, address 0x44, or 0x45 with ad at 3V3. al does nothing here.', bmp180: 'I2C, address 0x77, always. Library: Adafruit BMP085 Library.', max6675: 'Not I2C: sck, cs and so can be at any GPIO, for example MAX6675 probe(sck, cs, so). Wait at least 250 ms between two readings. The value "loose" takes the probe off, then readCelsius() gives nan.', hcsr04: 'The 5 V type gives 5 V at echo, too much for the ESP32. Choose the type HC-SR04P with 3V3.',
  ina219: 'I2C, address 0x40 or the setting "address". It goes into the plus wire: supply to plus, minus to the part. Without a wire at minus, no current flows.', ads1115: 'I2C, address 0x48, or 0x49 with addr at VDD, 0x4A at SDA, 0x4B at SCL. alrt is LOW when the comparator has an alarm. No input may get more than VDD.',
  max30102: 'I2C, address 0x57. Library: SparkFun MAX3010x, #include "MAX30105.h". Without "finger" the numbers are small. The first sample of the library is old: throw it away. Steps: {"set":"pulse1.finger","to":true}, then "bpm" and "oxygen".', apds9960: 'I2C, address 0x39. For gestures, the sketch needs enableProximity(true) and enableGesture(true). A step for a hand: {"press":"eye1.swipe","to":"left"}, also up, down and right. "cm" is how near something is, 20 is nothing. Colors: red, green and blue, 0 to 255.',
  pca9685: 'I2C, address 0x40 or the setting "address". vcc needs 3V3 for the chip, supply and ground get 5 V from a power supply for the servos. Servo number 3: its sig at pwm3, vcc at v3, gnd at g3. The outputs also dim lights, with 220 Ω inside. A pin of the board cannot count its pulses.',
  rs485: 'tx (RO) goes to the RX pin of a serial port, rx (DI) to its TX pin. HIGH at de and re: it sends. Then call flush(), and make both LOW to listen. a goes to a, b to b.', soilprobe: 'Modbus over RS485: address 1 and 9600 baud, or the settings. Library ModbusMaster. Register 0 is the temperature, register 1 the water, both times 100. It needs 3.6 V or more.',
  canmodule: 'Only 3.3 V at vcc. ctx goes to the TX GPIO of the driver, crx to its RX GPIO (not crossed). No library: #include "driver/twai.h", then TWAI_GENERAL_CONFIG_DEFAULT(tx, rx, TWAI_MODE_NORMAL), twai_driver_install(), twai_start(). Alone on the bus, nothing is confirmed: use TWAI_MODE_NO_ACK for a test with one board.', cancable: 'canh to canh and canl to canl of a CAN module. It connects this board with the boards of other windows or tests.',
  car: 'canh to canh, canl to canl. 500 kbit/s or the setting "rate". Ask with ID 0x7DF and always 8 bytes, for example 2, 1, 0x0D for the speed. The answer comes with ID 0x7E8. Steps: {"set":"car1.speed","to":90}, also rpm, coolant, fuel, code (true) and on (false: ignition off).',
  lora: 'SPI, only 3.3 V. Library LoRa: LoRa.setPins(nss, rst, dio0), LoRa.begin(433E6). The setting "band" chooses 433 MHz or 868 and 915 MHz. It needs a second board to talk to. Use LoRa.parsePacket() in loop() without long pauses: LoRa.onReceive() uses SPI inside an interrupt, and that can stop a real board. "way" is how far away it is: 0 is 1 m, 2 is 100 m, 3 is 1 km, 4 is 10 km, and the distances of both radios are added.',
  'light-sensor': 'ao is analog, and HIGHER when it is darker (not a straight line). do is digital: HIGH when the light is below the setting "limit", else LOW.', gas: 'It needs 5 V (pin VIN, 5V or VBUS). ao is analog, and higher with more gas. do is digital: LOW when the gas is above the setting "limit", else HIGH with 5 V, too much for a GPIO: use a voltage divider.',
  reed: 'Two wires, any order. The contact is closed while the door is closed. Between a GPIO with INPUT_PULLUP and GND, the open door reads HIGH.', tilt: 'Two legs, any order. The contact is closed while it stands upright, and open from about 45 degrees on. Between a GPIO with INPUT_PULLUP and GND, upright reads LOW.',
  vibration: 'do is LOW at rest, and gives short HIGH pulses (1 to 11 ms) while something shakes it. Count them with an interrupt (RISING), or use pulseIn(pin, HIGH).', obstacle: 'out is LOW when something is nearer than the setting "reach", else HIGH.', line: 's is HIGH over a black line, and LOW over a white floor.',
  hall: 's is analog: half of the supply without a magnet, higher with a south pole, lower with a north pole. Use 3V3: with 5 V, s can be too much for a GPIO.', flame: 'do is LOW when the fire is above the setting "limit", else HIGH. ao is analog, and LOWER with more fire.', rain: 'do is LOW when it is wetter than the setting "limit", else HIGH. ao is analog, and LOWER with more rain. It can get its power from a GPIO, only for a measurement.',
  'water-level': 's is analog, and higher with more water, but not a straight line. With 3.3 V, the end is at about 1.5 V. It can get its power from a GPIO, only for a measurement.',
  relay: 'It needs 5 V (pin VIN, 5V or VBUS). com is connected with nc, and with no when the relay is on.', fan: 'Too much for a GPIO. Use a relay or a transistor.', pump: 'Too much for a GPIO. Use a relay or a transistor.', servo: 'It needs 5 V (pin VIN, 5V or VBUS).', 'step-driver': 'vmot needs its own supply of 8 V or more.', transistor: 'The base needs a resistor of about 1 kΩ. A motor also needs a diode.', supply: 'Connect its minus with GND of the board.',
  oled: 'Look at it with read_board and "pictures". Steps: lit counts the points that are on, pixel reads one point.', tft: 'Connect led with 3V3, or it stays dark. Look at it with read_board and "pictures". Steps: pixel reads the color of one point.', 'tft-touch': 'An ILI9341 with 240x320 points and the touch chip XPT2046. Connect led with 3V3, or it stays dark. Both chips can share one SPI bus: sck and tclk, mosi and tdin, miso and tdo at one GPIO each, but cs and tcs at two. tirq is LOW while a finger is there. The setting position must fit to setRotation() of the sketch. The chip measures 200 to 3700 along the long side and 240 to 3800 along the short one. For setTouch() of TFT_eSPI with setRotation(1) these are {200, 3500, 240, 3560, 1}, with setRotation(3) {200, 3500, 240, 3560, 7}. Steps: {"press":"tft1.finger","to":"120 160"} is a touch in the middle, pixel reads the color of one point. Both count as with setRotation(0).', lcd: 'It needs 5 V (pin VIN, 5V or VBUS). Its text is the value "text".', 'lcd-wires': 'It needs 5 V (pin VIN, 5V or VBUS). Connect rw with GND. Its text is the value "text".',
  'seven-segment': 'Each segment needs a resistor.', max7219: 'It needs 5 V (pin VIN, 5V or VBUS).', '74hc595': 'oe needs GND, mr needs 3V3.', '74hc165': 'ce needs GND.', pcf8574: 'I2C, address 0x20 or the setting "address". One byte is all it knows: bit 0 is p0. Write 1 to a pin that reads: a button between it and GND makes it 0. An LED with 220 Ω goes between vcc and the pin, and 0 turns it on. HIGH gives only 0.1 mA. int is LOW after a change until the sketch reads or writes; it needs INPUT_PULLUP.', rfid: 'Only 3.3 V.',
  max98357a: 'An amplifier with a speaker, for I2S: bclk, lrc and din can be at any GPIO that can write. sd and gain can stay without a wire: then it plays both sides together, with 9 dB. sd at GND switches it off, sd at 3V3 plays only the left side. gain at GND is louder. The sketch needs ESP_I2S.h, 16 bits or more, and a rate of 8000, 16000, 32000, 44100 or 48000. The value "tone" is what the speaker plays in hertz, "loud" how loud it is in percent. Example of a step: {"part":"amp1.tone","above":430,"below":450}.',
  inmp441: 'A microphone for I2S. Only 3.3 V. lr says on which side it speaks: at GND left, at 3V3 right. It must have one of both. Take 32 bits: the number is at the top of them, so value >> 8 has 24 bits. After I2S.begin(), it gives only zeros for a quarter of a second. "db" is how loud the sound around it is, "hz" its tone, "clap" a short loud noise.',
  'pdm-microphone': 'The microphone of the board: I2S.setPinsPdmRx(42, 41), then I2S.begin(I2S_MODE_PDM_RX, 16000, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO). Its numbers do not have their middle at 0, so take their average away before you measure how loud it is. "db" is how loud the sound around it is, "hz" its tone, "clap" a short loud noise.'
};
/** The parts on a board that somebody can use or look at, with the names that they have on a board with the id "board". */
function builtIn(b) {
  const all = carriedBy(create({ id: 'board', type: 'board', props: { model: b.name } })).filter(p => notes[p.type] && p.carried.id !== 'rgb').map(p => [p.id, { about: notes[p.type], inputs: inputsOf(p.type, p.props) }]);
  return all.length ? { parts: Object.fromEntries(all) } : {};
}
export async function describe(type) {
  const kind = parts[type], ex = await exampleOf(type), p = create({ id: 'x', type }), inputs = inputsOf(type), one = ex?.circuit.parts.find(q => q.type === type);
  const wires = one && type !== 'board' ? ex.circuit.wires.filter(w => [w.from, w.to].some(e => e.split('.')[0] === one.id)).map(w => [w.from, w.to].sort((a, b) => b.startsWith(`${one.id}.`) - a.startsWith(`${one.id}.`)).join(' - ')) : [];
  // Some values are only there when the part has power. The example shows them.
  const values = new Set(Object.keys(kind.view?.({}, p, { png: () => '' }) || {}));
  if (ex) { const c = new Circuit(ex.circuit), l = new Logic(c, { send() {}, hint() {}, changed() {}, show() {}, level() {}, ports: () => [] }); c.solve(); l.volts(c); c.solve(); for (const k of Object.keys(c.byId.get(one.id).view)) values.add(k); }
  for (const k of ['warn', 'off', 'image', ...Object.keys(p.input)]) values.delete(k);
  return { type, label: kind.label, ...(notes[type] ? { about: notes[type] } : {}),
    pins: Object.entries(pinsOf(p)).filter(([, q]) => !q.hidden).map(([n, q]) => q.label && q.label.toLowerCase() !== n.toLowerCase() && type !== 'board' ? `${n} (${q.label})` : n),
    ...(Object.keys(kind.props || {}).length ? { settings: Object.fromEntries(Object.entries(kind.props).map(([k, s]) => [k, { about: s.label, start: k === 'model' ? usual : s.value, ...(s.options ? { options: s.options } : {}) }])) } : {}),
    ...(type === 'board' ? { boards: Object.fromEntries([...boards.values()].slice(1).map(b => [b.name, { pins: Object.entries(b.pins).filter(([, q]) => !q.hidden).map(([n, q]) => q.about ? `${n} (${q.about})` : n), facts: factsOf(b), ...builtIn(b) }])) } : {}),
    ...(Object.keys(inputs).length ? { inputs } : {}), ...(values.size ? { values: [...values] } : {}),
    ...(ex ? { example: { project: `examples/${ex.name}`, ...(wires.length ? { wires } : {}), ...(ex.libraries ? { libraries: ex.libraries } : {}) } } : {}) };
}
/** All parts in one short list. */
export const catalog = () => Object.fromEntries([['Board', [{ type: 'board', label: `${usual}, or with the setting "model" one of these: ${[...boards.keys()].slice(1).join(', ')}` }]], ...Map.groupBy(Object.values(parts).filter(p => p.group), p => p.group)].map(([g, all]) => [g, all.map(p => `${p.type}: ${p.label}`)]));
