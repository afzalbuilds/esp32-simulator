import { create, parts } from '/parts/index.mjs';
import { esc } from '/parts/shared.mjs';
import { makeEditor } from '/web/editor.mjs';

const $ = s => document.querySelector(s), svg = $('#circuit');
const session = `s${crypto.randomUUID().slice(0, 12)}`;
const colors = { green: '#2fae5b', yellow: '#f0b429', blue: '#3c7ff0', orange: '#ee7d22', purple: '#9b5de0', white: '#eef2f0', red: '#e23b32', black: '#2a3237' };
let project = { name: 'sketch', folder: 'examples', files: {}, circuit: { parts: [], wires: [] } }, current = 'sketch.ino', items = new Map(), wires = [], selected = null, status = 'stopped', saved = true;

async function api(action, data = {}) {
  const r = await fetch('/api/do', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session, project: project.name, action, ...data }) }).catch(() => null);
  const body = await r?.json().catch(() => null);
  if (!r?.ok) throw new Error(body?.error || 'The simulator does not answer. Is it still running in the terminal?');
  return body;
}
const quiet = (action, data) => api(action, data).catch(e => hint(e.message));

// ---------- code ----------
const editor = makeEditor(value => { project.files[current] = value; saved = false; });
const secretTab = 'arduino_secrets.h';
function showFile(name) {
  current = name;
  editor.show(name === secretTab ? project.secrets : project.files[name] ?? '', name === secretTab);
  $('#tabs').innerHTML = [...Object.keys(project.files).sort((a, b) => b.endsWith('.ino') - a.endsWith('.ino')), secretTab]
    .map(f => `<button role="tab" aria-selected="${f === name}" data-file="${esc(f)}">${f === secretTab ? 'Keys (hidden)' : esc(f)}</button>`).join('') + '<button data-new aria-label="New file">+</button>';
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
  box.innerHTML = list.slice(0, 6).map((p, i) => `<button data-i="${i}">${p.line ? `<b>${esc(p.file)}, line ${p.line}:</b> ` : ''}${esc(p.text)}</button>`).join('');
  box.onclick = e => { const p = list[e.target.closest('button')?.dataset.i]; if (p?.line && project.files[p.file] !== undefined) { showFile(p.file); marks(list); editor.go(p.line); } };
  const first = list.find(p => p.line && project.files[p.file] !== undefined);
  if (first && kind === 'bad') { showFile(first.file); marks(list); editor.go(first.line); } else marks(list);
}
const marks = list => editor.mark(list.filter(p => p.file === current).map(p => p.line));

// ---------- drawing ----------
const sizeOf = p => parts[p.type].size;
const pinAt = end => { const [id, ...rest] = end.split('.'), p = items.get(id)?.part, q = p && parts[p.type].pins[rest.join('.')]; return q && { x: p.x + q.x, y: p.y + q.y, side: q.side }; };
const out = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };
/** A wire with corner points ("via" in circuit.json) has straight lines and round corners. Other wires are curves. */
function wirePath(a, b, via) {
  if (via?.length) {
    const all = [a, ...via.map(([x, y]) => ({ x, y })), b]; let d = `M${a.x} ${a.y}`;
    for (let i = 1; i < all.length - 1; i++) {
      const p = all[i - 1], q = all[i], r = all[i + 1], l1 = Math.hypot(q.x - p.x, q.y - p.y) || 1, l2 = Math.hypot(r.x - q.x, r.y - q.y) || 1, c = Math.min(14, l1 / 2, l2 / 2);
      d += `L${q.x - (q.x - p.x) / l1 * c} ${q.y - (q.y - p.y) / l1 * c}Q${q.x} ${q.y} ${q.x + (r.x - q.x) / l2 * c} ${q.y + (r.y - q.y) / l2 * c}`;
    }
    return `${d}L${b.x} ${b.y}`;
  }
  const far = Math.hypot(a.x - b.x, a.y - b.y), k = Math.min(150, 26 + far * 0.38), [ax, ay] = out[a.side], [bx, by] = b.side ? out[b.side] : [0, 0];
  return `M${a.x} ${a.y}C${a.x + ax * k} ${a.y + ay * k} ${b.x + bx * k} ${b.y + by * k} ${b.x} ${b.y}`;
}
function drawAll(fit = true) {
  $('#layer-parts').innerHTML = [...items.values()].map(({ part: p }) => {
    const [w, h] = sizeOf(p);
    return `<g class="part" data-part="${esc(p.id)}" transform="translate(${p.x} ${p.y})"><rect class="frame" x="-5" y="-5" width="${w + 10}" height="${h + 10}" rx="8"/><g class="art">${parts[p.type].draw(p)}</g><g class="warn-tag"></g></g>`;
  }).join('');
  for (const it of items.values()) { it.el = $(`[data-part="${CSS.escape(it.part.id)}"]`); refresh(it); }
  $('#layer-pins').innerHTML = [...items.values()].flatMap(({ part: p }) => Object.entries(parts[p.type].pins).map(([n, q]) =>
    `<circle class="pin" data-pin="${esc(p.id)}.${esc(n)}" cx="${p.x + q.x}" cy="${p.y + q.y}" r="11"><title>${esc(parts[p.type].label)}: ${esc(q.label || n)}</title></circle>`)).join('');
  drawWires();
  if (fit) fitView();
  inspect();
}
function drawWires() {
  $('#layer-wires').innerHTML = wires.map((w, i) => { const a = pinAt(w.from), b = pinAt(w.to); if (!a || !b) return ''; const d = wirePath(a, b, w.via);
    return `<g class="wire-group${selected?.wire === i ? ' selected' : ''}" data-wire="${i}"><path class="wire-edge" d="${d}"/><path class="wire" stroke="${colors[w.color] || colors.green}" d="${d}"/><path class="wire-touch" d="${d}"/></g>`; }).join('');
}
function fitView() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { part: p } of items.values()) { const [w, h] = sizeOf(p); x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x + w); y1 = Math.max(y1, p.y + h); }
  for (const [x, y] of wires.flatMap(w => w.via || [])) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const w = Math.max(860, x1 - x0 + 70), h = Math.max(560, y1 - y0 + 60);
  svg.setAttribute('viewBox', `${(x0 + x1 - w) / 2} ${(y0 + y1 - h) / 2} ${w} ${h}`);
}
function refresh(it) {
  const { part: p, el } = it;
  if (!el) return;
  parts[p.type].update?.(el, p);
  el.classList.toggle('off', !!p.view.off && status === 'running');
  const warn = status === 'running' ? p.view.warn || '' : '';
  if (it.warn !== warn) {
    it.warn = warn;
    const tag = el.querySelector('.warn-tag');
    tag.innerHTML = warn ? `<rect y="-40" height="29" rx="7"/><text y="-20">${esc(warn)}</text>` : '';
    if (warn) {   // above the part, but never outside of the picture
      const [w] = sizeOf(p), v = svg.viewBox.baseVal, text = tag.lastChild, long = text.getComputedTextLength() + 24;
      const x = Math.max(v.x + 6, Math.min(v.x + v.width - long - 6, p.x + w / 2 - long / 2)) - p.x;
      tag.firstChild.setAttribute('x', x); tag.firstChild.setAttribute('width', long); text.setAttribute('x', x + 12);
    }
  }
}
const circuit = () => ({ title: project.circuit.title, about: project.circuit.about, parts: [...items.values()].map(({ part: p }) => ({ id: p.id, type: p.type, x: Math.round(p.x), y: Math.round(p.y), ...(Object.keys(p.props).length ? { props: p.props } : {}), ...(Object.keys(p.input).length ? { input: p.input } : {}) })), wires });
const circuitChanged = () => { saved = false; quiet('circuit', { circuit: circuit() }); };

function inspect() {
  const box = $('#inspector'), it = selected?.part && items.get(selected.part);
  for (const e of svg.querySelectorAll('.part')) e.classList.toggle('selected', e.dataset.part === selected?.part);
  if (it?.part.type === 'board') {
    box.innerHTML = '<h3>ESP32 board</h3><button class="quiet" data-erase>Erase flash</button><span>Deletes what the sketch saved</span>';
  } else if (it) {
    const kind = parts[it.part.type];
    box.innerHTML = `<h3>${esc(kind.label)}</h3>${Object.entries(kind.props).map(([k, s]) => `<label>${esc(s.label)}${s.options ? `<select data-prop="${k}">${s.options.map(o => `<option${o === String(it.part.props[k]) ? ' selected' : ''}>${o}</option>`).join('')}</select>` : `<input data-prop="${k}" value="${esc(it.part.props[k])}"${typeof s.value === 'number' ? ' inputmode="decimal"' : ''}>`}</label>`).join('')}<button class="quiet bad" data-delete>Remove part</button>`;
  } else if (selected?.wire !== undefined && wires[selected.wire]) {
    const w = wires[selected.wire];
    box.innerHTML = `<h3>Wire</h3><span>${esc(w.from)} to ${esc(w.to)}</span><label>Color<select data-color>${Object.keys(colors).map(c => `<option${c === w.color ? ' selected' : ''}>${c}</option>`).join('')}</select></label><button class="quiet bad" data-delete>Remove wire</button>`;
  } else { box.hidden = true; $('#router').hidden = $('.sound').hidden = false; return; }
  box.hidden = false; $('#router').hidden = $('.sound').hidden = true;   // the settings use the place of the router, so they never cover the circuit
}
$('#inspector').addEventListener('change', e => {
  const it = items.get(selected?.part);
  if (e.target.dataset.prop && it) { it.part.props[e.target.dataset.prop] = typeof parts[it.part.type].props[e.target.dataset.prop].value === 'number' ? +e.target.value : e.target.value; drawAll(false); }
  if ('color' in e.target.dataset) { wires[selected.wire].color = e.target.value; drawWires(); }
  circuitChanged();
});
$('#inspector').addEventListener('click', e => { if ('delete' in e.target.dataset) removeSelected(); if ('erase' in e.target.dataset) { quiet('erase'); hint('The flash memory is empty now.'); } });
function removeSelected() {
  if (selected?.wire !== undefined) wires.splice(selected.wire, 1);
  else if (selected?.part && items.get(selected.part)?.part.type !== 'board') { items.delete(selected.part); wires = wires.filter(w => ![w.from, w.to].some(e => e.split('.')[0] === selected.part)); } else return;
  selected = null; drawAll(false); circuitChanged();
}

// ---------- mouse and keyboard ----------
const point = e => { const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM().inverse()); return { x: p.x, y: p.y }; };
const input = (id, key, value) => { const p = items.get(id).part; if (p.input[key] === value) return; p.input[key] = value; refresh(items.get(id)); quiet('input', { part: id, key, value }); };
function slide(g, id, x) { const d = g.dataset, step = +d.step, v = +d.min + Math.min(1, Math.max(0, (x - d.x) / d.w)) * (d.max - d.min); input(id, d.slide, Math.round(v / step) * step); }
let loose = null;   // a wire that has only its first end
const dropLoose = () => { loose?.el.remove(); loose = null; };
document.addEventListener('keydown', () => svg.classList.add('keys'), true);
document.addEventListener('pointerdown', () => svg.classList.remove('keys'), true);
svg.addEventListener('pointerdown', e => {
  if (e.button) return;
  const pin = e.target.closest('[data-pin]'), part = e.target.closest('[data-part]'), wire = e.target.closest('[data-wire]');
  if (pin) {
    if (loose) return finish(pin.dataset.pin);
    loose = { from: pin.dataset.pin, at: point(e), el: document.createElementNS(svg.namespaceURI, 'path') };
    loose.el.setAttribute('class', 'wire'); loose.el.setAttribute('stroke', colors[wireColor(loose.from, '')]); loose.el.style.pointerEvents = 'none';
    $('#layer-wires').append(loose.el);
    return;
  }
  dropLoose();
  if (wire) { selected = { wire: +wire.dataset.wire }; drawWires(); return inspect(); }
  // A slider or a button is there to be used. Only a click on the body of a part opens its settings.
  const control = e.target.closest('[data-slide],[data-hold],[data-pulse],[data-action]');
  selected = part && !control ? { part: part.dataset.part } : null;
  drawWires(); inspect();
  if (!part) return;
  const id = part.dataset.part, p = items.get(id).part, start = point(e);
  const slider = e.target.closest('[data-slide]'), hold = e.target.closest('[data-hold]'), pulse = e.target.closest('[data-pulse]'), action = e.target.closest('[data-action]');
  let move, up;
  if (slider) { move = q => slide(slider, id, q.x - p.x); move(start); }
  else if (hold) { const at = Date.now(); input(id, hold.dataset.hold, true); up = () => setTimeout(() => input(id, hold.dataset.hold, false), Math.max(0, 120 - (Date.now() - at))); }   // a tap on a trackpad is shorter than a real press
  else if (pulse) return quiet('pulse', { part: id, key: pulse.dataset.pulse });
  else if (action) return quiet(action.dataset.action);
  else {
    const from = { x: p.x, y: p.y }; let moved = false;
    move = q => { p.x = from.x + q.x - start.x; p.y = from.y + q.y - start.y; moved = true; part.setAttribute('transform', `translate(${p.x} ${p.y})`); for (const [n, a] of Object.entries(parts[p.type].pins)) { const c = $(`[data-pin="${CSS.escape(`${id}.${n}`)}"]`); c.setAttribute('cx', p.x + a.x); c.setAttribute('cy', p.y + a.y); } drawWires(); };
    up = () => { if (moved) saved = false; };
  }
  svg.setPointerCapture(e.pointerId);
  const onMove = ev => move?.(point(ev)), end = () => { svg.removeEventListener('pointermove', onMove); svg.removeEventListener('pointerup', end); svg.removeEventListener('pointercancel', end); up?.(); };
  svg.addEventListener('pointermove', onMove); svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
});
svg.addEventListener('pointermove', e => { if (loose) loose.el.setAttribute('d', wirePath(pinAt(loose.from), point(e))); });
svg.addEventListener('pointerup', e => { const pin = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('[data-pin]'); if (loose && pin && pin.dataset.pin !== loose.from) finish(pin.dataset.pin); });
function wireColor(a, b) { const s = `${a} ${b}`; return /GND|gnd|minus|cathode/.test(s) ? 'black' : /VIN|3V3|vcc|plus/.test(s) ? 'red' : ['green', 'yellow', 'blue', 'orange', 'purple'][wires.length % 5]; }
function finish(to) {
  const from = loose.from; dropLoose();
  if (from === to || wires.some(w => [w.from, w.to].includes(from) && [w.from, w.to].includes(to))) return;
  wires.push({ from, to, color: wireColor(from, to) }); drawWires(); circuitChanged();
}
svg.addEventListener('keydown', e => {
  const g = e.target.closest('[data-slide],[data-hold],[data-pulse],[data-action]'), id = e.target.closest('[data-part]')?.dataset.part;
  if (!g) return;
  const press = e.key === ' ' || e.key === 'Enter', way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
  if (!press && !way) return;
  e.preventDefault();
  if (g.dataset.slide && way) { const d = g.dataset, v = +items.get(id).part.input[d.slide] + way * d.step; input(id, d.slide, Math.min(+d.max, Math.max(+d.min, v))); }
  else if (press && !e.repeat) { if (g.dataset.hold) input(id, g.dataset.hold, true); else if (g.dataset.pulse) quiet('pulse', { part: id, key: g.dataset.pulse }); else if (g.dataset.action) quiet(g.dataset.action); }
});
svg.addEventListener('keyup', e => { const g = e.target.closest('[data-hold]'); if (g) input(e.target.closest('[data-part]').dataset.part, g.dataset.hold, false); });
document.addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select')) return;
  if (e.key === 'Escape') { dropLoose(); selected = null; drawWires(); inspect(); }
  if (e.key === 'Delete' || e.key === 'Backspace') removeSelected();
});

// ---------- parts menu ----------
const groups = Map.groupBy(Object.values(parts).filter(p => p.group), p => p.group);
$('#parts').innerHTML = [...groups].map(([g, list]) => `<div><h3>${esc(g)}</h3>${list.map(p => `<button data-type="${p.type}">${esc(p.label)}</button>`).join('')}</div>`).join('');
const menu = open => { $('#parts').hidden = !open; $('#add').setAttribute('aria-expanded', open); };
$('#add').addEventListener('click', () => menu($('#parts').hidden));
document.addEventListener('pointerdown', e => { if (!e.target.closest('.menu')) menu(false); });
$('#parts').addEventListener('click', e => {
  const type = e.target.dataset.type;
  if (!type) return;
  let n = 1; while (items.has(`${type}${n}`)) n++;
  const v = svg.viewBox.baseVal, part = create({ id: `${type}${n}`, type, x: v.x + 24 + (n % 3) * 30, y: v.y + 60 + (n % 4) * 34 });
  items.set(part.id, { part }); selected = { part: part.id }; menu(false); drawAll(false); circuitChanged();
});

// ---------- sound ----------
let audio, tone;
function beep(hz) {
  if (!$('#sound').checked) hz = 0;
  if (!hz) { if (tone) { tone.gain.gain.setTargetAtTime(0, audio.currentTime, 0.004); tone.osc.stop(audio.currentTime + 0.05); tone = null; } return; }
  audio ??= new AudioContext();
  if (!tone) { const osc = audio.createOscillator(), gain = audio.createGain(); osc.type = 'square'; gain.gain.value = 0; osc.connect(gain).connect(audio.destination); gain.gain.setTargetAtTime(0.05, audio.currentTime, 0.004); osc.start(); tone = { osc, gain }; }
  tone.osc.frequency.value = hz;
}
$('#sound').addEventListener('change', () => beep(0));

// ---------- events from the server ----------
const log = $('#log');
function print(text) { const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 60; log.append(text); if (log.childNodes.length > 1500) log.firstChild.remove(); if (stick) log.scrollTop = log.scrollHeight; }
const hintAt = text => [...$('#hints').children].find(p => p.firstChild.textContent === text);
function hint(text) {
  if (hintAt(text)) return;
  const p = document.createElement('p'), s = document.createElement('span'), b = document.createElement('button');
  s.textContent = text; b.textContent = '×'; b.ariaLabel = 'Close'; b.onclick = () => p.remove(); p.append(s, b); $('#hints').append(p);
  while ($('#hints').children.length > 3) $('#hints').firstChild.remove();
}
const statusText = { stopped: 'Stopped', building: 'Building…', running: 'Running', error: 'Not started' };
function setStatus(s) {
  status = s;
  $('#status').className = s; $('#status span').textContent = statusText[s];
  const busy = s === 'running' || s === 'building';
  $('#run').className = busy ? 'stop' : ''; $('#run span').textContent = busy ? 'Stop' : 'Start'; $('#restart').disabled = s !== 'running';
  if (s !== 'running') beep(0);
  for (const it of items.values()) refresh(it);
}
const handle = {
  status: e => setStatus(e.status),
  progress: e => { if (status === 'building') $('#status span').textContent = e.count ? `Building… ${e.count} files` : 'Building…'; },
  build: e => { problems(e.ok ? e.warnings : e.errors, e.ok ? 'warn' : 'bad'); if (e.ok) print(`--- Built in ${e.seconds.toFixed(1)} seconds ---\n${e.libraries.length ? `Libraries: ${e.libraries.join(', ')}\n` : ''}`); else print('--- The sketch has an error. See below the code. ---\n'); },
  serial: e => print(e.text), hint: e => hint(e.text), hintOver: e => hintAt(e.text)?.remove(),
  state: e => {
    for (const [id, s] of Object.entries(e.parts)) { const it = items.get(id); if (!it) continue; it.part.view = s.view; for (const [k, v] of Object.entries(s.input)) if (!svg.querySelector(':active') || typeof v === 'boolean') it.part.input[k] = v; }
    const board = [...items.values()].find(i => i.part.type === 'board'); if (board) board.part.levels = status === 'running' ? e.levels : {};
    for (const it of items.values()) refresh(it);
    beep(status === 'running' ? Math.max(0, ...[...items.values()].map(i => i.part.view.hz || 0)) : 0);
    $('#wifi-now').textContent = status === 'running' ? e.wifi : 'off';
    if (document.activeElement !== $('#rssi')) $('#rssi').value = e.router.rssi;
    $('#wifi-on').checked = e.router.on; $('#internet-on').checked = e.router.internet; $('#rssi-text').textContent = `−${Math.abs(e.router.rssi)} dBm`;
  }
};
const events = new EventSource(`/api/events?session=${session}`);
events.onmessage = m => { const e = JSON.parse(m.data); handle[e.type]?.(e); };
events.onerror = () => { setStatus('stopped'); hint('The simulator is not running any more. Start it again in the terminal.'); };

// ---------- buttons ----------
$('#run').addEventListener('click', () => {
  if (status === 'running' || status === 'building') return quiet('stop');
  log.replaceChildren(); $('#hints').replaceChildren(); audio ??= new AudioContext();
  selected = null; drawWires(); inspect(); setStatus('building'); quiet('run', { files: project.files, circuit: circuit() });
});
$('#restart').addEventListener('click', () => quiet('restart'));
$('#clear').addEventListener('click', () => log.replaceChildren());
$('#send').addEventListener('submit', e => { e.preventDefault(); quiet('serial', { text: `${$('#line').value}\n` }); $('#line').value = ''; });
$('#baud').addEventListener('change', e => quiet('baud', { baud: +e.target.value }));
$('#wifi-on').addEventListener('change', e => quiet('router', { change: { on: e.target.checked } }));
$('#internet-on').addEventListener('change', e => quiet('router', { change: { internet: e.target.checked } }));
$('#rssi').addEventListener('input', e => { $('#rssi-text').textContent = `−${Math.abs(e.target.value)} dBm`; quiet('router', { change: { rssi: +e.target.value } }); });
$('#save').addEventListener('click', async () => {
  const name = prompt('Name of the project', project.folder === 'projects' ? project.name : `my-${project.name.replace(/^\d+-/, '')}`);
  if (!name) return;
  try { const r = await api('save', { name, files: project.files, circuit: { ...circuit(), title: name } }); saved = true; await fillPicker(); await openProject('projects', r.name); } catch (e) { hint(e.message); }
});
async function fillPicker() {
  const l = await (await fetch('/api/list')).json(), group = (label, folder, list) => list.length ? `<optgroup label="${label}">${list.map(p => `<option value="${folder}/${esc(p.name)}">${esc(p.title)}</option>`).join('')}</optgroup>` : '';
  $('#project').innerHTML = group('Examples', 'examples', l.examples) + group('My projects', 'projects', l.projects);
  return l;
}
async function openProject(folder, name) {
  const r = await fetch(`/api/open?folder=${folder}&name=${encodeURIComponent(name)}`);
  if (!r.ok) return hint('This project does not exist.');
  if (status === 'running' || status === 'building') await quiet('stop');
  project = await r.json(); selected = null; saved = true;
  items = new Map(project.circuit.parts.map(p => [p.id, { part: create(p) }])); wires = project.circuit.wires;
  $('#project').value = `${folder}/${name}`; document.title = `${project.circuit.title || name} – Tuts ESP32 Simulator`;
  history.replaceState(null, '', `?${folder === 'projects' ? 'project' : 'example'}=${name}`);
  log.replaceChildren(); $('#hints').replaceChildren(); problems([], '');
  showFile(Object.keys(project.files).find(f => f.endsWith('.ino'))); drawAll();
  quiet('circuit', { circuit: circuit() });
}
$('#project').addEventListener('change', e => { const [folder, name] = e.target.value.split('/'); if (!saved && !confirm('You changed this project and did not save it. Open the other one anyway?')) { $('#project').value = `${project.folder}/${project.name}`; return; } openProject(folder, name); });
const all = await fillPicker(), query = new URLSearchParams(location.search);
await openProject(query.has('project') ? 'projects' : 'examples', query.get('project') || query.get('example') || all.examples[0].name);
