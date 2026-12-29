// What can take the place of the code: the list of parts with pictures, and the list of boards. The circuit stays visible beside them.
import { boards, chipInWords, makers } from '/parts/boards/index.mjs';
import { parts } from '/parts/index.mjs';
import { esc } from '/parts/shared.mjs';

const $ = s => document.querySelector(s), icon = name => `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const short = group => group.replace(/^Sensors: (.)/, (_, c) => c.toUpperCase()), sizes = [...new Set([...boards.values()].map(b => b.chip.name))].sort();
const picture = (what, name) => `<img class="picture" alt="" loading="lazy" draggable="false" src="/api/picture?${what}=${encodeURIComponent(name)}">`;

/** add(type, place): puts a part into the circuit. place: where the mouse let it go, or nothing. board(name): takes another board. now(): the name of the board. changed(): another view is open. */
export function makeShelf({ add, board, now, changed }) {
  const views = { code: $('#code'), parts: $('#parts'), boards: $('#boards') }, find = $('#find-part'), all = Object.values(parts).filter(p => p.group);
  // The sensors come first, because there are the most of them.
  const groups = [...new Set(all.map(p => p.group))].sort((a, b) => b.startsWith('Sensors') - a.startsWith('Sensors'));
  let view = 'code', group = groups[0], chip = 'All';

  const boardCard = name => { const b = boards.get(name); return `<button class="board" data-model="${esc(name)}" aria-pressed="${name === now()}">${picture('board', name)}<span><b>${esc(name)}</b><small>${esc(chipInWords(b))}</small><small>${esc(b.inShort || '')}</small></span><em>${icon('check')}In use</em></button>`; };
  function drawParts() {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean), fits = text => words.every(w => text.toLowerCase().includes(w));
    $('#part-groups').innerHTML = groups.map(g => `<button data-group="${esc(g)}" aria-pressed="${!words.length && g === group}">${esc(short(g))}</button>`).join('') + `<button class="more" data-boards>${icon('board')}Boards</button>`;
    const list = all.filter(p => words.length ? fits(`${p.label} ${p.type} ${p.group}`) : p.group === group), also = words.length ? [...boards.values()].filter(b => fits(`${b.name} ${b.maker} board`)) : [];
    $('#part-list').innerHTML = list.map(p => `<button class="card" data-type="${p.type}">${picture('part', p.type)}<span>${esc(p.label)}</span></button>`).join('') + also.map(b => `<button class="card" data-model="${esc(b.name)}">${picture('board', b.name)}<span>${esc(b.name)}</span></button>`).join('');
    $('#no-part').hidden = list.length + also.length > 0;
  }
  function drawBoards() {
    $('#board-chips').innerHTML = ['All', ...sizes].map(c => `<button data-chip="${esc(c)}" aria-pressed="${c === chip}">${esc(c)}</button>`).join('');
    $('#board-list').innerHTML = [...makers].map(([maker, names]) => [maker, names.filter(n => chip === 'All' || boards.get(n).chip.name === chip)]).filter(([, names]) => names.length)
      .map(([maker, names]) => `<h3>${esc(maker[0].toUpperCase() + maker.slice(1))}</h3>${names.map(boardCard).join('')}`).join('');
  }
  /** The board in the circuit is another one now, perhaps after Ctrl+Z. */
  function mark() { for (const b of $('#board-list').querySelectorAll('[data-model]')) b.ariaPressed = b.dataset.model === now(); }
  function show(name, focus = true) {
    if (name === view) return;
    const was = view; view = name;
    for (const [n, e] of Object.entries(views)) e.hidden = n !== name;
    $('#add').ariaExpanded = name === 'parts';
    if (name === 'parts') { find.value = ''; $('#part-note').textContent = 'Click a part, or pull it into the circuit.'; drawParts(); if (focus) find.focus(); }
    if (name === 'boards') { drawBoards(); if (focus) ($('#board-list [aria-pressed=true]') || $('#board-chips button')).focus({ preventScroll: true }); $('#board-list [aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }); }
    if (name === 'code' && focus) (was === 'parts' ? $('#add') : $('#pick-board')).focus();
    changed(name);
  }
  function put(type, place) { add(type, place); $('#part-note').textContent = `${parts[type].label}: it is in your circuit now. Pull a wire from its pins.`; }

  $('#add').addEventListener('click', () => show(view === 'parts' ? 'code' : 'parts'));
  find.addEventListener('input', () => { drawParts(); $('#part-box').scrollTop = 0; });
  find.addEventListener('keydown', e => { if (e.key === 'Enter' && find.value.trim()) { e.preventDefault(); $('#part-list button')?.click(); } });
  $('#part-groups').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if ('boards' in b.dataset) return show('boards'); group = b.dataset.group; find.value = ''; drawParts(); $('#part-box').scrollTop = 0; $('#part-groups [aria-pressed=true]').focus(); });
  $('#board-chips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; chip = b.dataset.chip; drawBoards(); $('#board-chips [aria-pressed=true]').focus(); });
  for (const e of document.querySelectorAll('[data-back]')) e.addEventListener('click', () => show('code'));
  for (const e of [views.parts, views.boards]) e.addEventListener('keydown', k => { if (k.key === 'Escape' && !(k.target === find && find.value)) { k.stopPropagation(); show('code'); } });
  let pulled = false;   // the click after pulling a part is no click on it
  for (const e of [$('#part-list'), $('#board-list')]) e.addEventListener('click', c => { const b = c.target.closest('button'); if (!b || pulled) return; if (b.dataset.type) put(b.dataset.type); else if (b.dataset.model) { board(b.dataset.model); mark(); } });
  $('#part-list').addEventListener('pointerdown', e => {
    pulled = false;
    const b = e.target.closest('[data-type]');
    if (!b || e.button || e.pointerType === 'touch') return;   // a finger moves the list
    let ghost = null;
    const move = m => {
      if (!ghost && Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 7) return;
      if (!ghost) { ghost = b.querySelector('img').cloneNode(); ghost.id = 'ghost'; document.body.append(ghost); }
      ghost.style.left = `${m.clientX}px`; ghost.style.top = `${m.clientY}px`;
    };
    const end = u => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      if (!ghost) return;
      ghost.remove(); pulled = true; setTimeout(() => { pulled = false; });
      if (u.type === 'pointerup' && document.elementFromPoint(u.clientX, u.clientY)?.closest('#circuit')) put(b.dataset.type, u);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
  return { show, mark, get view() { return view; } };
}
