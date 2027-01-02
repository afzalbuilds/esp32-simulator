import { changeBoard, changeInWords, numbersInstead } from '/parts/boards/change.mjs';
import { boardOf, factsOf, hasRadio, hasWifi, noPort, notReal, numberingOf, numberings, usbModeOf, usbModes } from '/parts/boards/index.mjs';
import { schemesOf, schemeWord } from '/parts/boards/schemes.mjs';
import { carriedBy, create, parts, pinsOf, sizeOf } from '/parts/index.mjs';
import { esc, lying, usualPosition } from '/parts/shared.mjs';
import { hides, layWires, makeRoom, wireColors as colors, wirePath } from '/parts/wires.mjs';
import { makeEditor } from '/web/editor.mjs';
import { makeGallery } from '/web/gallery.mjs';
import { makePanels } from '/web/panels.mjs';
import { draw as drawGuide } from '/web/guide.mjs';
import { makePort } from '/web/port.mjs';
import { makeReal } from '/web/real.mjs';
import { makeSend } from '/web/send.mjs';
import { makeShelf } from '/web/shelf.mjs';

const $ = s => document.querySelector(s), icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`, svg = $('#circuit');
// With "?board=…" the page watches the board of an AI agent, see docs/MCP.md. Then the project comes from there, and the page never sends its own.
const watching = new URLSearchParams(location.search).get('board'), session = watching || `s${crypto.randomUUID().slice(0, 12)}`;
let project = { name: 'sketch', folder: 'examples', files: {}, circuit: { parts: [], wires: [] } }, current = 'sketch.ino', items = new Map(), inner = new Map(), wires = [], selected = null, status = 'stopped', saved = true;

async function api(action, data = {}) {
  const r = await fetch('/api/do', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session, project: project.name, action, ...data }) }).catch(() => null);
  const body = await r?.json().catch(() => null);
  if (!r?.ok) throw new Error(body?.error || 'The simulator does not answer. Is it still running?');
  return body;
}
const quiet = (action, data) => api(action, data).catch(e => hint(e.message));
const isOn = () => status === 'running' || status === 'sleeping', isBusy = () => isOn() || status === 'building';
const panels = makePanels({ api, quiet, hint, session, project: () => project, running: isOn, cards: () => { const b = boardPart(); return [...items.values()].filter(i => i.part.type === 'sd').map(i => i.part.id).concat((boardOf(b).carries || []).filter(c => c.type === 'sd').map(c => `${b?.id}-${c.id}`)); } }), { print } = panels;
const real = makeReal({ api, hint, changed: () => { address(); inspect(); hasPort(); }, board: () => boardOf(boardPart()), refuse: () => watching ? '' : notReal(boardOf(boardPart())) });
const port = makePort({ api, hint, over: text => hintAt(text)?.remove(), folder: () => project.folder, changed: () => { $('#status span').textContent = words(); } });
const openSend = makeSend({ api, sketch: () => ({ name: project.name, files: project.files, circuit: circuit() }), problems: list => problems(list, 'bad') });
const shelf = makeShelf({
  add: (type, e) => addPart(type, null, e && point(e)), board: name => takeBoard(name), now: () => boardPart() ? boardOf(boardPart()).name : '',
  changed: view => { if (view !== 'code' && isOpen && narrow.matches) closeSettings(); }
});
const gallery = makeGallery({ open: (folder, name) => choose(folder, name), file: async () => openFile((await panels.pick())[0]), now: () => $('#project').dataset.open });
const hasPort = () => { const b = boardOf(boardPart()); port.mode(real.on() && !watching && !noPort(b)); panels.board(b); $('#air').hidden = !hasWifi(b); $('#send-sketch').hidden = !hasRadio(b) && !(b.chip.arch === 'rp2' && hasWifi(b)); $('#program-air').hidden = hasRadio(b) || !hasWifi(b); $('#program-air-end').textContent = b.chip.arch === 'ra4m1' ? '.ota' : '.bin'; $('#program-end').textContent = b.chip.file || '.bin'; };
/** The address of the page says what you see: the project, and the mode. So a bookmark or "reload" brings the same again. */
function address() { history.replaceState(null, '', `?${project.folder === 'projects' ? 'project' : 'example'}=${project.name}${watching ? `&board=${watching}` : real.chosen() ? '&real=1' : ''}`); }

// ---------- faults on purpose, see server/faults.mjs ----------
let broken = {};
const faultWords = { silent: 'no answer', loose: 'loose contact', stuck: 'value is stuck', noisy: 'values jump', low: 'weak battery', drops: 'comes and goes', slow: 'slow internet' };
/** A list of faults for the settings of a part. what: its name, "power" or "wifi". */
const faultList = (what, label, good, ways) => `<label>${label}<select data-fault="${esc(what)}">${['', ...ways].map(w => `<option value="${w}"${w === (broken[what] || '') ? ' selected' : ''}>${w ? faultWords[w] : good}</option>`).join('')}</select></label>`;
/** How this part can break. */
const faultsOf = p => ['silent', 'loose', ...(Object.keys(p.input).length ? ['stuck'] : []), ...(/data-(slide|pad)=/.test(parts[p.type].draw(p)) ? ['noisy'] : [])];
/** Where a sketch keeps its values. */
const memoryOf = b => ['avr', 'ra4m1'].includes(b.chip.arch) ? 'EEPROM' : 'flash';
/** The parts on the board that can break, for example its display. Their short names. */
const onBoard = board => carriedBy(board).filter(p => p.carried.id !== 'rgb').map(p => [p, parts[p.type].label.replace(' of the board', '')]);
function showFaults(now) {
  if (JSON.stringify(now) === JSON.stringify(broken)) return;
  broken = now;
  for (const it of items.values()) refresh(it);
  for (const s of document.querySelectorAll('[data-fault]')) if (s !== document.activeElement) s.value = broken[s.dataset.fault] || '';
  markFaults();
}

/** A point at the tab "Faults" says that something on the board is broken on purpose. */
const markFaults = () => $('[data-box=Faults]')?.classList.toggle('broken', [...document.querySelectorAll('#inspector [data-fault]')].some(s => s.value));

// ---------- code ----------
const editor = makeEditor(value => { project.files[current] = value; saved = false; });
const secretTab = 'arduino_secrets.h', guideTab = 'guide.md', tabNames = { [secretTab]: `${icon('key')}Keys (hidden)`, [guideTab]: 'Guide' };
function showFile(name) {
  current = name;
  $('#guide').hidden = name !== guideTab; $('#editor').hidden = name === guideTab;
  if (name !== guideTab) editor.show(name === secretTab ? project.secrets : project.files[name] ?? '', name === secretTab);
  $('#tabs').innerHTML = [...(project.guide ? [guideTab] : []), ...Object.keys(project.files).sort((a, b) => b.endsWith('.ino') - a.endsWith('.ino')), secretTab]
    .map(f => `<button role="tab" aria-selected="${f === name}" data-file="${esc(f)}">${tabNames[f] || esc(f)}</button>`).join('') + `<button data-new aria-label="New file" title="New file">${icon('plus')}</button>`;
}
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b?.dataset.file) return showFile(b.dataset.file);
  if (!b) return;
  const name = prompt('Name of the new file, for example settings.h');
  if (!name) return;
  if (!/^[\w-]+\.(h|cpp|ino)$/.test(name) || name === secretTab) return hint('A file name needs letters or numbers and the ending .h, .cpp or .ino.');
  project.files[name] ??= ''; saved = false; showFile(name);
});
function problems(list, kind) {
  const box = $('#problems');
  box.hidden = !list.length; box.className = kind;
  $('#editor').classList.toggle('warned', kind === 'warn');
  if (list.length && kind === 'bad') shelf.show('code', false);
  const many = list.length === 1 ? '1 ' : `${list.length} `, title = kind === 'warn' ? `The sketch works, with ${many}${list.length === 1 ? 'warning' : 'warnings'}` : `The sketch has ${many}${list.length === 1 ? 'error' : 'errors'}`;
  box.innerHTML = list.length ? `${icon(kind === 'warn' ? 'info' : 'error')}<div><h2>${title}</h2><ul>${list.slice(0, 6).map((p, i) => `<li><p>${esc(p.text)}</p>${p.library ? `<button class="quiet" data-library="${esc(p.library)}">Install</button>` : p.header ? `<button class="quiet" data-header="${esc(p.header)}">Search</button>` : ''}${p.line ? `<button class="quiet" data-i="${i}">${Object.keys(project.files).length > 1 ? `${esc(p.file)}, line` : 'Go to line'} ${p.line}</button>` : ''}</li>`).join('')}</ul></div>` : '';
  box.onclick = async e => {
    const b = e.target.closest('button'), p = list[b?.dataset.i];
    if (p?.line && project.files[p.file] !== undefined) { showFile(p.file); marks(list); editor.go(p.line); }
    if (b?.dataset.header) panels.search(b.dataset.header);
    if (b?.dataset.library) {
      b.disabled = true; b.textContent = 'Installing…';
      if (await panels.install(b.dataset.library)) { b.textContent = 'Installed'; if ([...box.querySelectorAll('[data-library]')].every(x => x.textContent === 'Installed')) { problems([], ''); hint('The library is installed. Press Start again.'); } } else { b.disabled = false; b.textContent = 'Install'; }
    }
  };
  const first = list.find(p => p.line && project.files[p.file] !== undefined);
  if (first && kind === 'bad') { showFile(first.file); marks(list); editor.go(first.line); } else marks(list);
}
const marks = list => editor.mark(list.filter(p => p.file === current).map(p => p.line));

// ---------- drawing ----------
const titleOf = p => parts[p.type].title?.(p) ?? parts[p.type].label, boardPart = () => [...items.values()].find(i => i.part.type === 'board')?.part;
const pinAt = end => { const [id, ...rest] = end.split('.'), p = items.get(id)?.part, q = p && pinsOf(p)[rest.join('.')]; return q && { x: p.x + q.x, y: p.y + q.y, side: q.side }; };
/** The parts that a hand can use and that send news: those of the circuit, and those that the board carries, for example its display. The page never sends or saves the second kind, because circuit.json does not have them. */
const itemOf = id => items.get(id) || inner.get(id);
/** The parts on the board, as a picture inside of the picture of the board. They keep what they show and what a hand has set. */
function carry(board) {
  const old = inner; inner = new Map();
  return carriedBy(board).filter(p => p.carried.at || p.carried.above).map(p => {
    const was = old.get(p.id)?.part, { at, above } = p.carried, art = `<g data-part="${esc(p.id)}" transform="${at || above}">${parts[p.type].draw(p)}</g>`;
    if (was?.type === p.type) Object.assign(p, { view: was.view, input: was.input });
    inner.set(p.id, { part: p, on: board.id });
    return at ? `<g transform="${boardOf(board).transform}">${art}</g>` : art;
  }).join('');
}
function drawAll(fit = true) {
  $('#layer-parts').innerHTML = [...items.values()].map(({ part: p }) => {
    const [w, h] = sizeOf(p);
    return `<g class="part" data-part="${esc(p.id)}" transform="translate(${p.x} ${p.y})"><rect class="frame" x="-5" y="-5" width="${w + 10}" height="${h + 10}" rx="8"/><g class="art">${parts[p.type].draw(p)}${p.type === 'board' ? carry(p) : ''}</g></g>`;
  }).join('');
  $('#layer-notes').innerHTML = [...items.keys()].map(id => `<g class="warn-tag" data-note="${esc(id)}"></g>`).join('');
  for (const [id, it] of [...inner, ...items]) { it.el = $(`[data-part="${CSS.escape(id)}"]`); it.tag = $(`[data-note="${CSS.escape(id)}"]`); it.warn = undefined; if (it.on) parts[it.part.type].update?.(it.el, it.part); else refresh(it); }
  $('#layer-pins').innerHTML = [...items.values()].flatMap(({ part: p }) => Object.entries(pinsOf(p)).filter(([, q]) => !q.hidden).map(([n, q]) =>
    `<circle class="pin" data-pin="${esc(p.id)}.${esc(n)}" cx="${p.x + q.x}" cy="${p.y + q.y}" r="11"><title>${esc(titleOf(p))}: ${esc(q.label || n)}${q.about ? `. ${esc(q.about)}` : ''}</title></circle>`)).join('');
  drawWires();
  if (fit) fitView();
  const name = boardPart() ? boardOf(boardPart()).name : 'No board'; $('#pick-board .wide').textContent = name.replace(/ \(.*/, ''); $('#pick-board').title = `${name}: settings, or another board`; shelf.mark();
  inspect();
}
function drawWires() {
  $('#layer-wires').innerHTML = wires.map((w, i) => { const a = pinAt(w.from), b = pinAt(w.to); if (!a || !b) return ''; const d = wirePath(a, b, w.via);
    return `<g class="wire-group${selected?.wire === i ? ' selected' : ''}" data-wire="${i}"><path class="wire-edge" d="${d}"/><path class="wire" stroke="${colors[w.color] || colors.green}" d="${d}"/><path class="wire-touch" d="${d}"/></g>`; }).join('');
}
// "whole" shows everything. "eye" is the part of the drawing that somebody chose with the mouse or the keys.
let whole = { x: 0, y: 0, w: 860, h: 560 }, eye = null;
function look(next) {
  eye = next;
  const v = eye || whole;
  svg.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`);
  $('[data-zoom=fit]').textContent = `${Math.round(whole.w / v.w * 100)} %`;
  for (const it of items.values()) note(it);
}
function fitView() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { part: p } of items.values()) { const [w, h] = sizeOf(p); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + w); y1 = Math.max(y1, p.y + h); }
  for (const [x, y] of wires.flatMap(w => w.via || [])) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const w = Math.max(860, x1 - x0 + 70), h = Math.max(560, y1 - y0 + 60);
  whole = { x: (x0 + x1 - w) / 2, y: (y0 + y1 - h) / 2, w, h }; look(null);
}
new ResizeObserver(() => { if (!eye && items.size) fitView(); }).observe(svg);   // the window, or the edge of the lower area
/** Bigger or smaller. The point "at" stays where it is. */
function zoom(factor, at) {
  const v = eye || whole, c = at || { x: v.x + v.w / 2, y: v.y + v.h / 2 }, w = Math.min(whole.w * 2.5, Math.max(whole.w / 6, v.w / factor)), k = w / v.w;
  look({ x: c.x - (c.x - v.x) * k, y: c.y - (c.y - v.y) * k, w, h: v.h * k });
}
const move = (dx, dy) => { const v = eye || whole; look({ ...v, x: v.x + dx, y: v.y + dy }); };
function refresh(it) {
  const { part: p, el } = it;
  if (!el) return;
  parts[p.type].update?.(el, p);
  if (it.on) return refresh(items.get(it.on));   // its note belongs to the board
  el.classList.toggle('off', !!p.view.off && isOn());
  el.classList.toggle('broken', p.id in broken);
  const [hurt, name] = p.type === 'board' && onBoard(p).find(([c]) => c.id in broken) || [];
  it.about = hurt ? inner.get(hurt.id) : p.type === 'board' && !p.view.warn && [...inner.values()].find(i => i.part.view.warn);   // the note is about a part on the board
  const warn = broken[p.id] ? `Fault: ${faultWords[broken[p.id]]}` : hurt ? `Fault: ${name}, ${faultWords[broken[hurt.id]]}` : isOn() ? (it.about?.part || p).view.warn || '' : '';
  if (it.warn === warn) return;
  it.warn = warn;
  it.tag.innerHTML = warn ? `<rect height="29" rx="7"/><text x="12" y="20">${esc(warn)}</text>` : '';
  note(it);
}
/** The place of a yellow note: above its part, over the wires, never outside of the picture. A note about a part on the board lies in the middle of it. In a big circuit the letters do not get smaller. */
function note({ part: p, tag, warn, about }) {
  if (!warn) return;
  const r = about && about.el.getBoundingClientRect(), on = r && new DOMPoint(r.x + r.width / 2, r.y + r.height / 2).matrixTransform(svg.getScreenCTM().inverse());
  const v = svg.viewBox.baseVal, k = Math.max(1, 1 / svg.getScreenCTM().a), long = tag.lastChild.getComputedTextLength() + 24, within = (at, from, size, room) => Math.max(from + 6, Math.min(from + size - room - 6, at));
  tag.firstChild.setAttribute('width', long);
  tag.setAttribute('transform', `translate(${within((on ? on.x : p.x + sizeOf(p)[0] / 2) - long * k / 2, v.x, v.width, long * k)} ${within(on ? on.y - 14.5 * k : p.y - 11 - 29 * k, v.y, v.height, 29 * k)}) scale(${k})`);
}
const circuit = () => ({ title: project.circuit.title, about: project.circuit.about, parts: [...items.values()].map(({ part: p }) => ({ id: p.id, type: p.type, x: Math.round(p.x), y: Math.round(p.y), ...(Object.values(p.props).some(v => v !== undefined) ? { props: p.props } : {}), ...(Object.keys(p.input).length ? { input: p.input } : {}) })), wires });
// Undo: every change of the drawing is one step.
let past = [], undone = [], last = '';
function remember() { const now = JSON.stringify(circuit()); saved = false; if (now === last) return; past.push(last); if (past.length > 80) past.shift(); undone = []; last = now; }
const circuitChanged = () => { remember(); quiet('circuit', { circuit: circuit() }); };
function step(from, to) {
  if (!from.length) return;
  to.push(last); last = from.pop(); saved = false; selected = null; hintAt(told)?.remove();
  const c = JSON.parse(last);
  items = new Map(c.parts.map(p => { const part = create(p), old = items.get(p.id)?.part; if (old) Object.assign(part, { view: old.view, input: old.input }); return [p.id, { part }]; })); wires = c.wires;
  drawAll(false); hasPort(); real.fit(); quiet('circuit', { circuit: circuit() });
}

/** The settings of the selected part, wire or board, beside the circuit. They open with a click and not while a part is moved, because then the circuit gets another size.
 *  open: true opens them, false closes them. Without it they stay as they are. */
let isOpen = false, box = 'Tools';
const boxes = ['Tools', 'About', 'Faults'];
function inspect(open = isOpen) {
  const panel = $('#inspector'), it = selected?.part && items.get(selected.part), wire = wires[selected?.wire], board = it?.part.type === 'board', high = panel.scrollTop;
  for (const e of svg.querySelectorAll('.part')) e.classList.toggle('selected', e.dataset.part === selected?.part);
  isOpen = open && !!(it || wire);
  panel.hidden = !isOpen; $('#pick-board').ariaExpanded = isOpen && board;
  const title = name => `<div class="title"><h2>${esc(name)}</h2><button data-close aria-label="Close the settings" title="Close: Esc">${icon('x')}</button></div>`;
  if (!isOpen) { panel.innerHTML = ''; return; }
  if (board) {
    const b = boardOf(it.part), schemes = Object.keys(schemesOf(b)), numbers = numberingOf(b), usual = usbModeOf(b.usualUsb || b), choice = (key, names, now, label = parts.board.props[key].label) => `<label>${esc(label)}<select data-prop="${key}">${names.map(o => `<option${o === now ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    const inside = {
      // The settings of the menu "Tools" in the Arduino IDE.
      Tools: `${usual ? choice('usb', [usual, ...usbModes.filter(m => m !== usual)], it.part.props.usb) : ''}${numbers ? `${choice('numbering', numberings, it.part.props.numbering)}<p>${esc(numbers)}</p>` : ''}${schemes.length ? choice('scheme', schemes, it.part.props.scheme, schemeWord(b)) : ''}<button class="quiet" data-erase title="Deletes what the sketch saved">Erase ${memoryOf(b)}</button><p>${memoryOf(b) === 'EEPROM' ? 'The EEPROM keeps its values without power, and also after a new sketch.' : 'As in the menu Tools of the Arduino IDE.'}</p>`,
      About: `<ul>${factsOf(b).map(f => `<li>${esc(f)}</li>`).join('')}</ul>`,
      Faults: `${faultList('power', 'Power', 'good', ['low'])}<button class="quiet" data-dip title="The voltage falls for a moment, and the board restarts">Short dip of the power</button>${hasWifi(b) ? faultList('wifi', 'Wi-Fi', 'good', ['drops', 'slow']) : ''}${onBoard(it.part).map(([p, name]) => faultList(p.id, name, 'good', faultsOf(p))).join('')}`
    };
    panel.innerHTML = `${title(b.name)}<button class="quiet" data-boards>${icon('board')}Choose another board</button><div class="boxes" role="tablist" aria-label="Settings of the board">${boxes.map(n => `<button role="tab" id="box-${n}" data-box="${n}" aria-controls="inside-${n}" aria-selected="${n === box}" tabindex="${n === box ? 0 : -1}">${n}</button>`).join('')}</div>${boxes.map(n => `<div class="inside" role="tabpanel" id="inside-${n}" aria-labelledby="box-${n}"${n === box ? '' : ' hidden'}>${inside[n]}</div>`).join('')}`;
    markFaults();
  } else if (it) {
    const p = it.part, kind = parts[p.type], mine = wires.map((w, i) => { const at = [w.from, w.to].findIndex(e => e.split('.')[0] === p.id); return at < 0 ? '' : `<li><button data-wire-of="${i}" title="Settings of this wire"><i style="background: ${colors[w.color] || colors.green}"></i>${esc(pinName([w.from, w.to][at]))}<span>${esc(endName([w.from, w.to][1 - at], p.id))}</span></button></li>`; }).join('');
    panel.innerHTML = `${title(kind.label)}${kind.sends ? `<form data-sends="${kind.sends}"><input autocomplete="off" aria-label="Text to send" placeholder="Text to send"><button class="quiet">Send</button></form>` : ''}${Object.entries(kind.props).map(([k, s]) => `<label>${esc(s.label)}${s.options ? `<select data-prop="${k}">${s.options.map(o => `<option${o === String(p.props[k]) ? ' selected' : ''}>${o}</option>`).join('')}</select>` : `<input data-prop="${k}" value="${esc(p.props[k])}"${typeof s.value === 'number' ? ' inputmode="decimal"' : ''}>`}</label>`).join('')}${faultList(p.id, 'Fault', 'none', faultsOf(p))}<div class="wires"><h3>Wires</h3>${mine ? `<ul>${mine}</ul>` : '<p>No wires yet. Pull one from a pin.</p>'}</div><button class="quiet bad" data-delete>${icon('trash')}Remove part</button>`;
  } else {
    panel.innerHTML = `${title('Wire')}<p>${esc(endName(wire.from))} to ${esc(endName(wire.to))}</p><label>Color<select data-color>${Object.keys(colors).map(c => `<option${c === wire.color ? ' selected' : ''}>${c}</option>`).join('')}</select></label><button class="quiet bad" data-delete>${icon('trash')}Remove wire</button>`;
  }
  panel.scrollTop = high;
}
/** The end of a wire in words: "D18" at the board, "Servo motor, PWM" at a part. */
const pinName = end => { const [id, ...rest] = end.split('.'), p = items.get(id)?.part, name = rest.join('.'); return p && pinsOf(p)[name]?.label || name; };
const endName = (end, own) => { const p = items.get(end.split('.')[0])?.part; return !p || p.type === 'board' && own ? pinName(end) : p.id === own ? pinName(end) : `${titleOf(p)}, ${pinName(end)}`; };
$('#inspector').addEventListener('submit', e => { e.preventDefault(); const field = e.target.querySelector('input'); quiet('input', { part: selected.part, key: e.target.dataset.sends, value: field.value }); field.value = ''; });
/** Another value for a setting. When the part lies in another way after it, its neighbors make room for it, and its wires need other ways. */
function setProp(it, name, value) {
  const { part: p } = it, places = JSON.stringify(pinsOf(p)), [w, h] = sizeOf(p), was = { x: p.x, y: p.y, w, h };
  p.props[name] = value;
  const turned = JSON.stringify(pinsOf(p)) !== places;
  if (turned) {
    if (p.type === 'board') { const [w1, h1] = sizeOf(p); p.x += (w - w1) / 2; p.y += (h - h1) / 2; }   // its middle stays where it is
    const { again, ...c } = makeRoom(circuit(), p.id, was); wires = c.wires; for (const q of c.parts) Object.assign(items.get(q.id).part, { x: q.x, y: q.y });
    layWires(c, [...wires.filter(v => [v.from, v.to].some(end => end.split('.')[0] === p.id) && (v.via?.length || hides(c, v))), ...again]);
  }
  drawAll(turned && !eye);
}
/** The button "Turn" on a board with a display: a quarter to the right, or as the sketch that runs needs it. */
function turnBoard() {
  const it = items.get(boardPart().id), next = (lying[it.part.props.position || usualPosition] + 1) % 4, wanted = isOn() && [...inner.values()].map(i => i.part.view.turn).find(Boolean), way = wanted || Object.keys(lying).find(k => lying[k] === next), there = document.activeElement?.dataset?.action === 'turn';
  setProp(it, 'position', way === usualPosition ? undefined : way); circuitChanged();
  if (there) svg.querySelector('[data-action=turn]').focus();
}
$('#inspector').addEventListener('change', e => {
  const it = items.get(selected?.part);
  if ('fault' in e.target.dataset) { markFaults(); return quiet('fault', { what: e.target.dataset.fault, how: e.target.value }); }
  if (!e.target.dataset.prop && !('color' in e.target.dataset)) return;
  if (e.target.dataset.prop && it) {
    const before = it.part.type === 'board' && boardOf(it.part), name = e.target.dataset.prop;
    setProp(it, name, typeof parts[it.part.type].props[name].value === 'number' ? +e.target.value : e.target.value);
    // All settings are drawn again, because their words can be others. The keyboard stays at the same one.
    $('#inspector').querySelector(`[data-prop=${name}]`)?.focus();
    if (name === 'numbering') { hintAt(told)?.remove(); told = numbersInstead(circuit(), before, boardOf(it.part), Object.values(project.files).join('\n')); if (told) hint(told); }
  }
  if ('color' in e.target.dataset) { wires[selected.wire].color = e.target.value; drawWires(); }
  if (/^(scheme|numbering|usb)$/.test(e.target.dataset.prop) && isOn()) hint(`The next Start uses the new ${e.target.dataset.prop === 'scheme' ? schemeWord(boardOf(boardPart())) : parts.board.props[e.target.dataset.prop].label}.`);
  circuitChanged();
});
$('#inspector').addEventListener('click', e => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if ('delete' in d) removeSelected();
  if ('close' in d) closeSettings();
  if ('boards' in d) { if (narrow.matches) closeSettings(); shelf.show('boards'); }
  if (d.box) { box = d.box; inspect(); $(`#box-${box}`).focus(); }
  if (d.wireOf) { selected = { wire: +d.wireOf }; drawWires(); inspect(); $('#inspector [data-color]').focus(); }
  if ('dip' in d) quiet('fault', { what: 'power', how: 'dip' });
  if ('erase' in d) { quiet('erase'); hint(`The ${memoryOf(boardOf(boardPart())) === 'flash' ? 'flash memory' : 'EEPROM'} is empty now.`); }
});
$('#inspector').addEventListener('keydown', e => { const way = { ArrowRight: 1, ArrowLeft: 2 }[e.key]; if (way && e.target.dataset.box) { box = boxes[(boxes.indexOf(box) + way) % 3]; inspect(); $(`#box-${box}`).focus(); } });
const narrow = matchMedia('(max-width: 1400px)');   // there the settings lie over the code, see style.css
function closeSettings() { const board = $('#pick-board').ariaExpanded === 'true', there = $('#inspector').contains(document.activeElement); selected = null; drawWires(); inspect(); if (there) (board ? $('#pick-board') : svg).focus?.(); }
$('#pick-board').addEventListener('click', () => { if ($('#pick-board').ariaExpanded === 'true') return closeSettings(); if (!boardPart()) return; selected = { part: boardPart().id }; if (narrow.matches) shelf.show('code', false); drawWires(); inspect(true); });
/** Another board. The wires move to the pins that do the same work there, see parts/boards/change.mjs. Who only looks at some boards gets the first circuit back together with the first board. */
let first = null, told = '';   // the circuit before the first change of the board, and what the page said about the last one
const state = () => JSON.stringify([circuit(), project.files]);
function takeBoard(model) {
  if (boardPart() && boardOf(boardPart()).name === model) return;
  const from = first?.then === state() ? first.circuit : circuit(), old = from.parts.find(p => p.type === 'board');
  const r = old && boardOf(old).name === model ? { circuit: from, write: [], lost: [] } : changeBoard(from, model, true);
  for (const p of r.circuit.parts) { const was = items.get(p.id)?.part; items.set(p.id, { part: Object.assign(create(p), was && p.type !== 'board' ? { view: was.view, input: was.input } : {}) }); }
  wires = r.circuit.wires; if (isOpen) selected = { part: boardPart().id }; first = { circuit: from, then: state() };
  drawAll(); $('#hints').replaceChildren(); told = changeInWords(r, Object.values(project.files).join('\n')); if (told) hint(told);   // the older hints were about another board
  hasPort(); real.fit();
  circuitChanged();
}
function removeSelected() {
  if (selected?.wire !== undefined) wires.splice(selected.wire, 1);
  else if (selected?.part && items.get(selected.part)?.part.type !== 'board') { items.delete(selected.part); wires = wires.filter(w => ![w.from, w.to].some(e => e.split('.')[0] === selected.part)); } else return;
  selected = null; drawAll(false); circuitChanged();
}

// ---------- mouse and keyboard ----------
const point = e => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return { x: p.x, y: p.y }; };
// What a hand does goes to the server one after the other. Of a fast movement only the newest value counts.
const waiting = new Map(), touched = new Map();
let sending = false, number = 0;
async function sendInputs() {
  if (sending) return;
  sending = true;
  while (waiting.size) { const [k, m] = waiting.entries().next().value; waiting.delete(k); await quiet('input', m); const name = `${m.part}.${m.key}`; if (!touched.get(name)?.held && !waiting.has(name)) touched.delete(name); }
  sending = false;
}
/** every: no value may get lost, for example a short press. held: the hand is still there, so the server does not change this value. */
function input(id, key, value, { every = false, held = false } = {}) {
  const it = itemOf(id), p = it?.part;
  if (!p || (!every && p.input[key] === value)) { if (p && !held) touched.delete(`${id}.${key}`); return; }
  p.input[key] = value; refresh(it);
  touched.set(`${id}.${key}`, { held }); waiting.set(every ? ++number : `${id}.${key}`, { part: id, key, value }); sendInputs();
}
function slide(g, id, x) { const d = g.dataset, step = +d.step, v = +d.min + Math.min(1, Math.max(0, (x - d.x) / d.w)) * (d.max - d.min); input(id, d.slide, +(Math.round(v / step) * step).toFixed(4), { held: true }); }
/** Joystick: how far the hand is away from the middle, from -100 to 100. */
function lean(g, id, x, y) {
  const d = g.dataset, [kx, ky] = d.pad.split(' '), far = Math.max(1, Math.hypot(x, y) / d.r);
  input(id, kx, Math.round(x / far / d.r * 100), { held: true }); input(id, ky, Math.round(y / far / d.r * 100), { held: true });
}
const letGo = (g, id) => { for (const k of g.dataset.pad.split(' ')) input(id, k, 0, { every: true }); };
const press = (g, id) => input(id, g.dataset.hold, g.dataset.value ?? true, { every: true, held: true }), release = (g, id) => input(id, g.dataset.hold, g.dataset.value === undefined ? false : '', { every: true });
const turn = (g, id) => input(id, g.dataset.add, (+itemOf(id).part.input[g.dataset.add] || 0) + +g.dataset.by, { every: true }), flip = (g, id) => input(id, g.dataset.toggle, !itemOf(id).part.input[g.dataset.toggle], { every: true });
/** Where the hand is, in the units of what it touches. A glass has the points of its picture as units, also when the display lies on its side. */
const spot = (g, e) => { const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(g.getScreenCTM().inverse()); return [q.x, q.y]; };
function feel(g, id, [x, y], down, every = false) {
  const d = g.dataset; d.at = [[x, d.w], [y, d.h]].map(([v, most]) => Math.floor(Math.min(most - 1, Math.max(0, v + 1e-6)))).join(' ');
  if (down) input(id, d.touch, d.at, { every, held: true }); else refresh(itemOf(id));
}
const lift = (g, id) => input(id, g.dataset.touch, '', { every: true });
/** Lets go of a button or of the glass. A tap on a trackpad, or on a key, can be shorter than one round of loop(): then it stays down for 120 milliseconds. */
const takeOff = (g, id, since) => setTimeout(() => (g.dataset.hold ? release : lift)(g, id), Math.max(0, 120 - (Date.now() - since)));
let keyDown = 0;
const act = name => name === 'turn' ? turnBoard() : quiet(name);
const controls = '[data-slide],[data-pad],[data-hold],[data-toggle],[data-add],[data-pulse],[data-touch],[data-action]';
/** The corners of a wire next to a moved part move, too. So the wire keeps its straight lines. */
function straighten(id, dx, dy, old) {
  for (const [i, w] of wires.entries()) {
    if (!w.via?.length) continue;
    const via = old[i].map(p => [...p]), ends = [w.from, w.to].map(e => e.split('.')[0] === id);
    if (ends[0] && ends[1]) { w.via = via.map(([x, y]) => [x + dx, y + dy]); continue; }
    for (const [end, corner] of [[w.from, 0], [w.to, via.length - 1]]) if (ends[end === w.from ? 0 : 1]) { const q = pinAt(end); if (Math.abs(via[corner][1] - (q.y - dy)) < 1) via[corner][1] = q.y; else if (Math.abs(via[corner][0] - (q.x - dx)) < 1) via[corner][0] = q.x; }
    w.via = via;
  }
}
let loose = null;   // a wire that has only its first end
const dropLoose = () => { loose?.el.remove(); loose = null; };
document.addEventListener('keydown', () => svg.classList.add('keys'), true);
document.addEventListener('pointerdown', () => svg.classList.remove('keys'), true);
svg.addEventListener('pointerdown', e => {
  if (e.button) return;
  // While the sketch runs, a button or a glass under a wire can be used. Without a sketch, a click there selects the wire.
  const target = isOn() && e.target.closest('[data-wire]') && document.elementsFromPoint(e.clientX, e.clientY).find(x => x.closest(controls)) || e.target;
  const pin = target.closest('[data-pin]'), part = target.closest('.part'), wire = target.closest('[data-wire]');
  if (pin) {
    if (loose) return finish(pin.dataset.pin);
    loose = { from: pin.dataset.pin, at: point(e), el: document.createElementNS(svg.namespaceURI, 'path') };
    loose.el.setAttribute('class', 'wire'); loose.el.setAttribute('stroke', colors[wireColor(loose.from, '')]); loose.el.style.pointerEvents = 'none';
    $('#layer-wires').append(loose.el);
    return;
  }
  dropLoose();
  if (wire) { selected = { wire: +wire.dataset.wire }; drawWires(); return inspect(true); }
  // A slider or a button is there to be used. Only a click on the body of a part opens its settings.
  const control = target.closest(controls);
  // They open and close when the hand lets go: before that, the circuit must not get another size.
  if (!control) { selected = part ? { part: part.dataset.part } : null; drawWires(); for (const g of svg.querySelectorAll('.part')) g.classList.toggle('selected', g === part); }
  let far = false; const settings = () => { if (!control && !far) inspect(!!part); };
  const start = point(e);
  let move_, up;
  if (!part) {   // the empty area: pull the whole drawing
    const v = { ...(eye || whole) }, size = svg.getScreenCTM().a;
    move_ = (q, ev) => { const dx = (ev.clientX - e.clientX) / size, dy = (ev.clientY - e.clientY) / size; if (far || Math.hypot(dx, dy) * size > 5) { far = true; svg.classList.add('pulled'); look({ ...v, x: v.x - dx, y: v.y - dy }); } };
    up = () => svg.classList.remove('pulled');
  } else {
    const id = (control || part).closest('[data-part]').dataset.part, p = itemOf(id).part, d = control?.dataset;
    if (d?.slide) { move_ = (q, ev) => slide(control, id, spot(control, ev)[0]); up = () => input(id, d.slide, p.input[d.slide], { every: true }); move_(start, e); }
    else if (d?.pad) { move_ = (q, ev) => { const [x, y] = spot(control, ev); lean(control, id, x - d.x, y - d.y); }; up = () => letGo(control, id); move_(start, e); }
    else if (d?.hold || d?.touch) {
      const at = Date.now();
      if (d.hold) press(control, id); else { feel(control, id, spot(control, e), true, true); move_ = (q, ev) => feel(control, id, spot(control, ev), true); }
      up = () => takeOff(control, id, at);
    }
    else if (d?.add) { turn(control, id); let more = setTimeout(function again() { turn(control, id); more = setTimeout(again, 110); }, 400); up = () => clearTimeout(more); }
    else if (d?.toggle) return flip(control, id);
    else if (d?.pulse) return quiet('pulse', { part: id, key: d.pulse });
    else if (d?.action) return act(d.action);
    else {   // the body of a part: move it
      const from = { x: p.x, y: p.y }, old = wires.map(w => w.via?.map(c => [...c])); let moved = false;
      move_ = q => {
        const dx = q.x - start.x, dy = q.y - start.y;
        if (!moved && Math.hypot(dx, dy) < 3) return;
        p.x = from.x + dx; p.y = from.y + dy; moved = far = true; part.setAttribute('transform', `translate(${p.x} ${p.y})`); note(items.get(id));
        for (const [n, a] of Object.entries(pinsOf(p))) { const c = $(`[data-pin="${CSS.escape(`${id}.${n}`)}"]`); if (!c) continue; c.setAttribute('cx', p.x + a.x); c.setAttribute('cy', p.y + a.y); }
        straighten(id, dx, dy, old); drawWires();
      };
      up = () => { if (moved) remember(); if (isOpen) inspect(); };
    }
  }
  svg.setPointerCapture(e.pointerId);
  const onMove = ev => move_?.(point(ev), ev), end = () => { svg.removeEventListener('pointermove', onMove); svg.removeEventListener('pointerup', end); svg.removeEventListener('pointercancel', end); up?.(); settings(); };
  svg.addEventListener('pointermove', onMove); svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
});
svg.addEventListener('pointermove', e => { if (loose) loose.el.setAttribute('d', wirePath(pinAt(loose.from), point(e))); });
svg.addEventListener('pointerup', e => { const pin = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-pin]'); if (loose && pin && pin.dataset.pin !== loose.from) finish(pin.dataset.pin); });
function wireColor(a, b) { const s = `${a} ${b}`; return /GND|gnd|minus|cathode/.test(s) ? 'black' : /VIN|VBUS|5V|3V3|vcc|plus/.test(s) ? 'red' : ['green', 'yellow', 'blue', 'orange', 'purple'][wires.length % 5]; }
function finish(to) {
  const from = loose.from; dropLoose();
  if (from === to || wires.some(w => [w.from, w.to].includes(from) && [w.from, w.to].includes(to))) return;
  wires.push({ from, to, color: wireColor(from, to) }); drawWires(); circuitChanged();
}
svg.addEventListener('wheel', e => {
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.008), point(e));   // two fingers on a trackpad arrive as "Ctrl", too
  else if (eye) { const size = svg.getScreenCTM().a; move(e.deltaX / size, e.deltaY / size); }
}, { passive: false });
$('#zoom').addEventListener('click', e => { const how = e.target.closest('button')?.dataset.zoom; if (how === 'fit') fitView(); else if (how) zoom(how === 'in' ? 1.25 : 0.8); });
svg.addEventListener('keydown', e => {
  const g = e.target.closest(controls), id = e.target.closest('[data-part]')?.dataset.part;
  if (!g) return;
  const d = g.dataset, go = e.key === ' ' || e.key === 'Enter', way = { ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1] }[e.key];
  if (!go && !way) return;
  e.preventDefault(); e.stopPropagation();
  if (d.slide && way) { const v = +itemOf(id).part.input[d.slide] + (way[0] - way[1]) * d.step; input(id, d.slide, +Math.min(+d.max, Math.max(+d.min, v)).toFixed(4)); }
  else if (d.pad && way) d.pad.split(' ').forEach((k, i) => { if (way[i]) input(id, k, way[i] * 100, { every: true, held: true }); });
  else if (d.add && way) input(id, d.add, (+itemOf(id).part.input[d.add] || 0) + Math.sign(way[0] - way[1]), { every: true });
  else if (d.touch && way) {   // the finger goes where the arrow points, whichever way the display lies
    const m = g.getScreenCTM().inverse(), far = (e.shiftKey ? 1 : 8) / Math.hypot(m.a, m.b), [x, y] = d.at.split(' ').map(Number);
    feel(g, id, [x + (m.a * way[0] + m.c * way[1]) * far, y + (m.b * way[0] + m.d * way[1]) * far], !!itemOf(id).part.input[d.touch]);
  }
  else if (d.add && go) turn(g, id);
  else if (go && !e.repeat) { keyDown = Date.now(); if (d.hold) press(g, id); else if (d.touch) feel(g, id, d.at.split(' ').map(Number), true, true); else if (d.toggle) flip(g, id); else if (d.pulse) quiet('pulse', { part: id, key: d.pulse }); else if (d.action) act(d.action); }
});
svg.addEventListener('keyup', e => {
  const g = e.target.closest('[data-hold],[data-pad],[data-touch]'), id = e.target.closest('[data-part]')?.dataset.part;
  if (g?.dataset.pad && e.key.startsWith('Arrow')) letGo(g, id); else if (g && !g.dataset.pad && (e.key === ' ' || e.key === 'Enter')) takeOff(g, id, keyDown);
});
document.addEventListener('keydown', e => {   // the usual keys of every program
  const key = e.key.toLowerCase();
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const typing = e.target.closest('input,textarea,select'), does = { s: () => $('#save').click(), enter: () => { if (!isBusy()) $('#run').click(); }, ...(typing ? {} : { z: () => e.shiftKey ? step(undone, past) : step(past, undone), y: () => step(undone, past), d: twin }) }[key];
  if (does) { e.preventDefault(); does(); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && isOpen && e.target.closest('#inspector')) return closeSettings();
  if (e.target.closest('input,textarea,select,dialog')) return;
  if (e.key === 'Escape') { dropLoose(); if (isOpen) closeSettings(); else { selected = null; drawWires(); inspect(); } }
  if (e.key === 'Delete' || e.key === 'Backspace') removeSelected();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '+' || e.key === '=') zoom(1.25); else if (e.key === '-') zoom(0.8); else if (e.key === '0') fitView();
  const way = { ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1] }[e.key];
  if (way && eye && !e.target.closest('[role=tab],[role=separator],pre')) { e.preventDefault(); move(way[0] * 40, way[1] * 40); }
});

// ---------- parts and boards ----------
/** A button that opens a small window below it. */
function drop(button, box, opened = () => {}) {
  const set = open => { box.hidden = !open; button.setAttribute('aria-expanded', open); if (open) opened(); };
  button.addEventListener('click', () => set(box.hidden));
  document.addEventListener('pointerdown', e => { if (!box.hidden && !box.contains(e.target) && !button.contains(e.target)) set(false); });
  box.parentElement.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) { e.stopPropagation(); set(false); button.focus(); } });
  return set;
}
/** A place in the picture where nothing is. */
function freePlace(w, h) {
  const v = eye || whole, all = [...items.values()].map(({ part: p }) => { const [pw, ph] = sizeOf(p); return [p.x - 16, p.y - 16, p.x + pw + 16, p.y + ph + 16]; });
  const free = (x, y) => all.every(([x0, y0, x1, y1]) => x + w < x0 || x > x1 || y + h < y0 || y > y1);
  for (let y = v.y + 24; y + h < v.y + v.h - 10; y += 26) for (let x = v.x + 24; x + w < v.x + v.w - 10; x += 26) if (free(x, y)) return { x, y, seen: true };
  return { x: Math.min(...all.map(a => a[0])) + 16, y: Math.max(...all.map(a => a[3])) + 10, seen: false };
}
/** like: a part with the same settings. at: where the middle of the new one is. */
function addPart(type, like, at) {
  let n = 1; while (items.has(`${type}${n}`)) n++;
  const part = create({ id: `${type}${n}`, type, props: like?.props }), [w, h] = sizeOf(part), { x, y, seen } = at ? { x: at.x - w / 2, y: at.y - h / 2, seen: true } : freePlace(w, h);
  Object.assign(part, { x, y });
  items.set(part.id, { part }); selected = { part: part.id }; drawAll(!seen); circuitChanged();
}
/** Ctrl+D: one more of the selected part. */
function twin() { const p = items.get(selected?.part)?.part; if (p && p.type !== 'board') addPart(p.type, p); }

// ---------- sound ----------
let audio, tone, loud = true;
function beep(hz) {
  if (!loud) hz = 0;
  if (!hz) { if (tone) { tone.gain.gain.setTargetAtTime(0, audio.currentTime, 0.004); tone.osc.stop(audio.currentTime + 0.05); tone = null; } return; }
  audio ??= new AudioContext();
  if (!tone) { const osc = audio.createOscillator(), gain = audio.createGain(); osc.type = 'square'; gain.gain.value = 0; osc.connect(gain).connect(audio.destination); gain.gain.setTargetAtTime(0.05, audio.currentTime, 0.004); osc.start(); tone = { osc, gain }; }
  tone.osc.frequency.value = hz;
}
/** What the speaker of an I2S amplifier plays. It comes in pieces of about 20 milliseconds, and "at" is the place of a piece in time. Every speaker has an own clock with the speed of its sketch, so the pieces fit together without a noise. */
const speakers = new Map();
function hear({ part, rate, at, data }) {
  if (!loud || !isOn()) return;
  let s = speakers.get(part);
  if (s?.rate !== rate) {
    s?.audio.close();
    const own = new AudioContext(rate >= 8000 && rate <= 96000 ? { sampleRate: rate } : {}), gain = own.createGain();
    gain.gain.value = 0.5; gain.connect(own.destination);
    speakers.set(part, s = { audio: own, gain, rate, zero: -Infinity });
  }
  const numbers = new Int16Array(Uint8Array.from(atob(data), c => c.charCodeAt(0)).buffer), piece = s.audio.createBuffer(1, numbers.length, rate), source = s.audio.createBufferSource(), now = s.audio.currentTime, early = s.zero + at / rate - now;
  if (early < 0 || early > 1) s.zero = now + 0.12 - at / rate;   // a little time in front, because the pieces do not come regularly
  piece.copyToChannel(Float32Array.from(numbers, v => v / 32768), 0);
  source.buffer = piece; source.connect(s.gain); source.start(s.zero + at / rate);
}
function silence() { beep(0); for (const s of speakers.values()) s.audio.close(); speakers.clear(); }
$('#sound').addEventListener('click', () => { loud = !loud; $('#sound').ariaPressed = loud; $('#sound span').textContent = loud ? 'on' : 'off'; silence(); });
drop($('#wifi'), $('#router'));

// ---------- events from the server ----------
const hintAt = text => [...$('#hints').children].find(p => p.firstChild.textContent === text);
function hint(text) {
  if (hintAt(text)) return;
  const p = document.createElement('p'), s = document.createElement('span'), b = document.createElement('button');
  s.textContent = text; b.textContent = '×'; b.ariaLabel = 'Close'; b.onclick = () => p.remove(); p.append(s, b); $('#hints').append(p);
  while ($('#hints').children.length > 3) $('#hints').firstChild.remove();
}
let began = 0, waits = '';   // waits: the build stands still, because another one works
const standing = { build: 'Waiting for another build…', program: 'Waiting for another simulator…' };
setInterval(() => { if (status === 'building' && real.on() && !waits) $('#status span').textContent = `Building… ${Math.round((Date.now() - began) / 1000)} s`; }, 500);   // the real compiler does not say how far it is
const statusText = { stopped: 'Stopped', building: 'Building…', running: 'Running', sleeping: 'Deep sleep', error: 'Not started' }, words = () => status === 'running' && { runs: 'Upload…', waits: 'Waiting' }[port.upload] || statusText[status];
function setStatus(s) {
  status = s;
  $('#status').className = s; $('#status span').textContent = words();
  $('#run').className = isBusy() ? 'stop' : ''; $('#run span').textContent = isBusy() ? 'Stop' : 'Start'; $('#restart').disabled = !isOn(); real.lock(isBusy());
  if (s === 'building') { began = Date.now(); waits = ''; }
  if (!isOn()) silence();
  for (const it of items.values()) refresh(it);
}
/** The two numbers that the Arduino IDE shows, too. Only the real firmware has them. */
const uses = sizes => { const part = ([n, most]) => `${n} bytes (${Math.round(n / most * 100)} %)`; return sizes?.text && sizes.data ? `The sketch uses ${part(sizes.text)} of the place for the program, and ${part(sizes.data)} of the memory.\n` : ''; };
const handle = {
  status: e => setStatus(e.status),
  progress: e => { waits = e.waits || ''; if (status === 'building' && (waits || !real.on())) $('#status span').textContent = standing[waits] || (e.count ? `Building… ${e.count} files` : 'Building…'); },
  build: e => { problems(e.ok ? e.warnings : e.errors, e.ok ? 'warn' : 'bad'); if (e.ok) print(`--- ${e.same ? `Nothing has changed, so the ${real.on() ? 'firmware' : 'program'} is ready` : `${real.on() ? 'The real firmware was built' : 'Built'} in ${e.seconds.toFixed(1)} seconds`} ---\n${uses(e.sizes)}${e.libraries.length ? `Libraries: ${e.libraries.join(', ')}\n` : ''}`); else print('--- The sketch has an error. See below the code. ---\n'); },
  project: e => { if (!saved) return hint('The agent has changed this project. This window still shows your version, because it is not saved.'); events.close(); openProject(e.folder, e.name); },
  serial: e => print(e.text), sound: hear, hint: e => hint(e.text), hintOver: e => hintAt(e.text)?.remove(), library: e => panels.progress(e.text), real: e => real.show(e),
  state: e => {   // only the parts that changed are in it
    for (const [id, s] of Object.entries(e.parts)) {
      const it = itemOf(id);
      if (!it) continue;
      it.part.view = s.view;
      for (const [k, v] of Object.entries(s.input)) if (!touched.has(`${id}.${k}`)) it.part.input[k] = v;
      refresh(it);
    }
    const board = [...items.values()].find(i => i.part.type === 'board');
    if (board) { board.part.levels = isOn() ? e.levels : {}; refresh(board); }
    beep(isOn() ? Math.max(0, ...[...items.values()].map(i => i.part.view.hz || 0)) : 0);
    showNetwork(e); showFaults(e.faults); if (watching) real.follow(e.real); else port.show(e.port);
    if (document.activeElement !== $('#rssi')) $('#rssi').value = e.router.rssi;
    $('#wifi-on').checked = e.router.on; $('#internet-on').checked = e.router.internet; $('#rssi-text').textContent = `−${Math.abs(e.router.rssi)} dBm`;
    if (e.phone) panels.phone(e.phone);
    if (e.computer) panels.computer(e.computer);
  }
};
/** The state of the Wi-Fi at its button, more about it in its window, and a link to every web page of the sketch. */
function showNetwork(e) {
  const doors = isOn() ? e.doors : [], own = isOn() && e.network, uses = isOn() && e.wifi !== 'off', name = e.name && `${e.name}.local`;
  const text = !e.router.on ? 'off' : own && e.wifi !== 'connected' ? 'own network' : uses ? e.wifi : e.router.internet ? 'on' : 'no internet', key = JSON.stringify([doors, text, name, own, isOn()]);
  if (key === $('#doors').last) return;
  $('#doors').last = key; $('#wifi-now').textContent = text; $('#wifi').ariaLabel = `Wi-Fi: ${text}`;
  $('#wifi-state').textContent = [!isOn() ? 'The board is off.' : own || uses ? `The Wi-Fi of the board: ${e.wifi}.` : 'This sketch does not use the Wi-Fi now.', own ? `It has its own network: ${own}` : ''].filter(Boolean).join(' ');
  $('#doors').innerHTML = doors.map(d => `<a class="quiet" href="http://${location.hostname}:${d.address}/" target="_blank" rel="noopener"${name ? ` title="${esc(name)}"` : ''}>${icon('globe')}${doors.length > 1 ? `Port ${d.port}` : name && name.length < 17 ? `Open ${esc(name)}` : 'Open web page'}</a>`).join('');
}
let events;
function listen() {
  events?.close();
  events = new EventSource(`/api/events?session=${encodeURIComponent(session)}`);
  events.onmessage = m => { const e = JSON.parse(m.data); handle[e.type]?.(e); };
  events.onerror = () => { setStatus('stopped'); hint(watching ? 'This board is gone. The agent has stopped it.' : 'The simulator is not running any more. Start it again, then load this page again.'); };
}
if (!watching) listen();   // else after the parts are drawn: the first message brings all their values

// ---------- buttons ----------
$('#run').addEventListener('click', async () => {
  if (isBusy()) return quiet('stop');
  if (!await real.prepare() || isBusy()) return;
  panels.empty(); $('#hints').replaceChildren(); audio ??= new AudioContext();
  selected = null; drawWires(); inspect(); setStatus('building'); quiet('run', { folder: project.folder, files: project.files, circuit: circuit(), real: real.on() });
});
$('#restart').addEventListener('click', () => quiet('restart'));
$('#wifi-on').addEventListener('change', e => quiet('router', { change: { on: e.target.checked } }));
$('#internet-on').addEventListener('change', e => quiet('router', { change: { internet: e.target.checked } }));
$('#rssi').addEventListener('input', e => { $('#rssi-text').textContent = `−${Math.abs(e.target.value)} dBm`; quiet('router', { change: { rssi: +e.target.value } }); });
$('#save').addEventListener('click', async () => {
  const name = prompt('Name of the project', project.folder === 'projects' ? project.name : `my-${project.name.replace(/^\d+-/, '')}`);
  if (!name) return;
  try { const r = await api('save', { name, files: project.files, circuit: { ...circuit(), title: name }, from: { folder: project.folder, name: project.name } }); saved = true; await openProject('projects', r.name); } catch (e) { hint(e.message); }
});
const leave = () => saved || confirm('You changed this project and did not save it. Open the other one anyway?');
const more = drop($('#more'), $('#more-list'), () => { $('#delete-project').hidden = project.folder !== 'projects'; });
$('#download').addEventListener('click', async () => {
  more(false);
  const r = await fetch('/api/export', { method: 'POST', body: JSON.stringify({ name: project.name, folder: project.folder, files: project.files, circuit: circuit() }) }).catch(() => null);
  if (!r?.ok) return hint((await r?.json().catch(() => null))?.error || 'The simulator does not answer.');
  give(await r.blob(), `${project.name}.zip`);
});
function give(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }
/** The program as a file, for an upload over Wi-Fi. The board goes on with its own program. */
$('#program').addEventListener('click', () => saveProgram(false));
/** A board with a chip of another family wants another file for an update over Wi-Fi than for a cable. */
$('#program-air').addEventListener('click', () => saveProgram(true));
async function saveProgram(air) {
  more(false);
  print('--- Building the program for the file… ---\n');
  const real_ = real.on(), r = await fetch('/api/program', { method: 'POST', body: JSON.stringify({ name: project.name, files: project.files, circuit: circuit(), real: real_, air }) }).catch(() => null);
  if (!r?.ok) { const e = await r?.json().catch(() => null); if (e?.errors) problems(e.errors, 'bad'); print('--- There is no file. ---\n'); return hint(e?.error || 'The simulator does not answer.'); }
  const file = `${project.name}${$(air ? '#program-air-end' : '#program-end').textContent}`;
  give(await r.blob(), file);
  print(`--- ${file} is in your downloads. ${real_ ? 'It is the real firmware. Your keys and passwords are in it, so do not give it to anybody.' : 'It works in this simulator on this computer, not on a real board.'} ---\n`);
}
$('#send-sketch').addEventListener('click', () => { more(false); openSend(); });
async function openFile(file) {
  if (!file || !leave()) return;
  const r = await fetch(`/api/import?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file }).catch(() => null), body = await r?.json().catch(() => null);
  if (!r?.ok) return hint(body?.error || 'This file cannot be opened.');
  await openProject('projects', body.name);
}
$('#open-file').addEventListener('click', async () => { more(false); openFile((await panels.pick())[0]); });
document.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
document.addEventListener('drop', e => { if (e.dataTransfer.files.length) { e.preventDefault(); openFile(e.dataTransfer.files[0]); } });
$('#delete-project').addEventListener('click', async () => {
  more(false);
  if (!confirm(`Delete the project "${project.circuit.title || project.name}"? Its files are gone after that.`)) return;
  try { await api('deleteProject', { name: project.name }); saved = true; await openProject('examples', (await gallery.load()).examples[0].name); } catch (e) { hint(e.message); }
});
async function openProject(folder, name) {
  const r = await fetch(`/api/open?folder=${folder}&name=${encodeURIComponent(name)}`);
  if (!r.ok) return hint('This project does not exist.');
  if (isBusy() && !watching) await quiet('stop');
  if (Object.keys(broken).length && !watching) await quiet('fault', { what: 'all' });
  project = await r.json(); selected = null; saved = true;
  items = new Map(project.circuit.parts.map(p => [p.id, { part: create(p) }])); wires = project.circuit.wires;
  $('#project').dataset.open = `${folder}/${name}`; $('#project span').textContent = project.circuit.title || name; $('#project').title = `${project.circuit.title || name}: open another project`; document.title = `${project.circuit.title || name} – Tuts Simulator`;
  address();
  panels.empty(); $('#hints').replaceChildren(); problems([], '');
  $('#about span').textContent = project.circuit.about || ''; if (project.circuit.about) print(`${project.circuit.about}\n`, 'said');
  $('#guide').innerHTML = drawGuide(project.guide || ''); $('#guide').scrollTop = 0;
  showFile(project.guide ? guideTab : Object.keys(project.files).find(f => f.endsWith('.ino'))); drawAll();
  past = []; undone = []; last = JSON.stringify(circuit()); hasPort(); real.fit();
  if (watching) { print('You watch the board of an AI agent. You can use its buttons and sensors, too.\n', 'said'); listen(); } else { quiet('circuit', { circuit: circuit() }); port.project(); }
  panels.project();
}
function choose(folder, name) {
  if (!leave()) return;
  if (watching) location.search = `?${folder === 'projects' ? 'project' : 'example'}=${name}`; else openProject(folder, name);
}
const all = await gallery.load(), query = new URLSearchParams(location.search);
await openProject(query.has('project') ? 'projects' : 'examples', query.get('project') || query.get('example') || all.examples[0].name);
if (query.has('real') && !watching) real.ask();
