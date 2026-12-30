// The lower right area: Serial Monitor, plotter, phone, files of the board, and libraries.
import { hasRadio } from '/parts/boards/index.mjs';
import { esc } from '/parts/shared.mjs';
import { makeComputer } from '/web/computer.mjs';
import { makePlotter } from '/web/plotter.mjs';

const $ = s => document.querySelector(s), size = n => n < 1000 ? `${n} bytes` : n < 1e6 ? `${(n / 1000).toFixed(1)} KB` : `${(n / 1e6).toFixed(1)} MB`;

/** sim: { api, quiet, hint, project(), cards(), running() } */
export function makePanels(sim) {
  const plotter = makePlotter({ canvas: $('#plot canvas'), legend: $('#legend'), tip: $('#tip') }), tabs = [...$('#views').children];
  let view = 'serial', mine = null;   // mine: the board of the project
  function show(name, focus = false) {
    view = name;
    for (const t of tabs) { const on = t.dataset.view === name; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; if (on) { delete t.dataset.news; if (focus) t.focus(); } }
    for (const [id, panel] of [['serial', $('#log')], ...['plotter', 'phone', 'computer', 'files', 'libraries'].map(n => [n, $(`#view-${n}`)])]) panel.hidden = id !== name;
    for (const t of document.querySelectorAll('#serial [data-for]')) t.hidden = t.dataset.for !== name;
    plotter.show(name === 'plotter');
    if (name === 'serial') log.scrollTop = log.scrollHeight;
    if (name === 'files') files(true);
    if (name === 'libraries' && !shelf.innerHTML) libraries();
  }
  $('#views').addEventListener('click', e => { const t = e.target.closest('button'); if (t) show(t.dataset.view); });
  $('#views').addEventListener('keydown', e => { const way = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (way) { e.preventDefault(); const all = tabs.filter(t => !t.hidden); show(all[(all.findIndex(t => t.dataset.view === view) + way + all.length) % all.length].dataset.view, true); } });

  // ---------- height of the area ----------
  const edge = $('#edge'), room = () => edge.closest('main').clientHeight;
  function height(share) { share = Math.min(0.75, Math.max(0.15, share)); edge.closest('main').style.setProperty('--lower', `${share * 100}%`); edge.setAttribute('aria-valuenow', Math.round(share * 100)); }
  edge.addEventListener('pointerdown', e => {
    e.preventDefault(); edge.setPointerCapture(e.pointerId);
    const move = m => height((edge.closest('main').getBoundingClientRect().bottom - m.clientY) / room()), end = () => { edge.removeEventListener('pointermove', move); edge.removeEventListener('pointerup', end); edge.removeEventListener('pointercancel', end); };
    edge.addEventListener('pointermove', move); edge.addEventListener('pointerup', end); edge.addEventListener('pointercancel', end);
  });
  edge.addEventListener('dblclick', () => { edge.closest('main').style.removeProperty('--lower'); });
  edge.addEventListener('keydown', e => { const way = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (way) { e.preventDefault(); height($('#serial').clientHeight / room() + way * 0.05); } });

  // ---------- Serial Monitor ----------
  const log = $('#log');
  function print(text, kind = '') {
    const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 60;
    if (kind) { const s = document.createElement('span'); s.className = kind; s.textContent = text; log.append(s); } else log.append(text);
    if (log.childNodes.length > 1500) log.firstChild.remove();
    if (stick) log.scrollTop = log.scrollHeight;
    if (!kind) plotter.add(text);
  }
  $('#clear').addEventListener('click', () => log.replaceChildren());
  $('#send').addEventListener('submit', e => { e.preventDefault(); sim.quiet('serial', { text: `${$('#line').value}\n` }); $('#line').value = ''; });
  $('#baud').addEventListener('change', e => sim.quiet('baud', { baud: +e.target.value }));
  /** Sketches for the Uno and its family have many speeds, mostly 9600. A beginner should not see broken text at the first start, so the Serial Monitor takes the speed of the sketch when a project opens. After it, the usual speed comes back for an ESP32. */
  let taken = false;
  function speed() {
    const found = mine?.chip.core && /\bSerial\s*\.\s*begin\s*\(\s*(\d+)/.exec(Object.values(sim.project().files).join('\n'))?.[1], list = $('#baud'), next = found || (taken ? '115200' : '');
    taken = !!found;
    if (next && list.value !== next && [...list.options].some(o => o.value === next)) { list.value = next; sim.quiet('baud', { baud: +next }); }
  }
  let paused = false;
  $('#hold').addEventListener('click', () => { paused = !paused; $('#hold').textContent = paused ? 'Go on' : 'Pause'; plotter.pause(paused); });
  $('#wipe').addEventListener('click', () => plotter.clear());

  // ---------- computer ----------
  const computer = makeComputer(m => sim.quiet('computer', m));

  // ---------- phone ----------
  const phone = $('#view-phone');
  let now = null, shape = '';
  const ask = m => sim.quiet('phone', m), can = { read: 'read', write: 'write', quickWrite: 'write', notify: 'notify', indicate: 'notify' };
  function drawPhone() {
    if (!now) return;
    const { finds, link, code, note, services, web = {} } = now, { page, ...net } = web, next = JSON.stringify([net, finds, link, code, note, services.map(s => [s.uuid, s.characteristics.map(c => [c.handle, c.can, c.on])])]);
    if (next !== shape) {
      shape = next;
      const typed = new Map([...phone.querySelectorAll('input[name]')].map(i => [i.name, i.value])), focus = document.activeElement?.name;
      phone.innerHTML = `${code ? `<p class="big">Code of the board: <b>${esc(code)}</b></p>` : ''}${note ? `<p class="note">${esc(note)}</p>` : ''}${!link && !finds.length && !web.own && !web.at ? `<p class="note">This phone finds a board that uses Bluetooth or Wi-Fi. ${mine && !hasRadio(mine) ? `The ${esc(mine.name)} has none of them.` : 'The sketch does not use them now.'}</p>` : ''}
        ${web.own ? `<form class="find" data-join><b>${esc(web.own.name)}</b><span>Wi-Fi of the board${web.own.locked ? ', with password' : ''}${web.joined ? ', the phone is in it' : ''}</span><button class="quiet">${web.joined ? 'Join again' : 'Join'}</button></form>` : ''}
        ${web.at ? `<form class="find" data-open><label for="web-address">Browser</label><input id="web-address" name="address" autocomplete="off" spellcheck="false" value="${esc(web.address)}"><button class="quiet">Open</button></form>` : ''}
        ${web.note ? `<p class="note" role="status">${esc(web.note)}</p>` : ''}
        ${link ? '' : finds.map((f, i) => `<form class="find" data-connect="${f.kind}"><b>${esc(f.name || '(no name)')}</b><span>${f.kind === 'ble' ? 'Bluetooth Low Energy' : 'Bluetooth Serial'}</span>${f.pin ? `<input name="pin${i}" data-pin-code aria-label="PIN" placeholder="PIN" autocomplete="off">` : ''}${f.kind === 'ble' && !f.connectable ? '<span>only sends, no connection</span>' : '<button class="quiet">Connect</button>'}</form>`).join('')}
        ${link ? `<form class="find" data-say><b>${esc(link.name || '(no name)')}</b><span>${link.open ? 'connected' : 'connecting…'}</span><button type="button" class="quiet" data-leave>Disconnect</button>${link.kind === 'serial' ? '<input name="say" autocomplete="off" aria-label="Message for the board" placeholder="Message for the board"><button class="quiet">Send</button>' : ''}</form>` : ''}
        ${link?.kind === 'serial' ? '<pre class="chat" tabindex="0" aria-label="Messages"></pre>' : ''}
        ${services.map(s => `<h3>${esc(s.name || 'Service')} <small>${esc(s.uuid)}</small></h3>${s.characteristics.map(c => { const w = new Set(c.can.map(x => can[x])); return `<div class="value" data-handle="${c.handle}"><span><b>${esc(c.name || 'Value')}</b> <small>${esc(c.uuid)}</small></span><output></output>${w.has('read') ? '<button class="quiet" data-do="read">Read</button>' : ''}${w.has('notify') ? `<button class="quiet" data-do="listen" aria-pressed="${!!c.on}">Turn notify ${c.on ? 'off' : 'on'}</button>` : ''}${w.has('write') ? `<form data-write><input name="w${c.handle}" autocomplete="off" aria-label="New value" placeholder="New value"><label><input type="checkbox" data-hex name="h${c.handle}"> hex</label><button class="quiet">Write</button></form>` : ''}</div>`; }).join('')}`).join('')}`;
      phone.classList.toggle('talk', link?.kind === 'serial');
      if (web.address !== home) { home = web.address; typed.delete('address'); }   // the board has a new name
      for (const [name, value] of typed) { const i = phone.querySelector(`[name="${name}"]`); if (i && i.type !== 'checkbox') i.value = value; }
      if (focus) phone.querySelector(`[name="${CSS.escape(focus)}"]`)?.focus();
    }
    showPage(page);
    const chat = phone.querySelector('.chat');
    if (chat && chat.textContent !== now.chat) { chat.textContent = now.chat; chat.scrollTop = chat.scrollHeight; }
    for (const c of services.flatMap(s => s.characteristics)) {
      const o = phone.querySelector(`[data-handle="${c.handle}"] output`), v = c.value;
      const text = !v ? '' : v.text ? `“${v.text}”` : v.number !== null ? `${v.number}  (hex ${v.hex})` : v.hex ? `hex ${v.hex}` : 'empty';
      if (o && o.textContent !== text) o.textContent = text;
    }
    if ($('#near') !== document.activeElement) $('#near').value = now.near;
    $('#near-text').textContent = `−${Math.abs(now.near)} dBm`; $('#visible').checked = now.visible;
  }
  /** The screen of the phone. The page of the board stands in a frame: it has another address than the simulator, so it cannot touch the simulator. */
  const screen = $('#phone-screen');
  let shownPage = '', home = '';
  function showPage(page) {
    const key = page ? JSON.stringify(page) : '';
    if (key === shownPage) return;
    shownPage = key;
    if (!page) { if (screen.open) { screen.close(); $('#phone-page').src = 'about:blank'; } return; }
    $('#phone-address').value = page.text; $('#phone-page').src = `http://${location.hostname}:${page.address}${page.path}`;
    if (!screen.open) screen.show();
  }
  $('#phone-go').addEventListener('submit', e => { e.preventDefault(); ask({ what: 'open', value: $('#phone-address').value }); });
  $('#phone-close').addEventListener('click', () => { ask({ what: 'close' }); $('#tab-phone').focus(); });
  screen.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); $('#phone-close').click(); } });
  phone.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, d = f.dataset;
    if ('join' in d) ask({ what: 'join' });
    else if ('open' in d) ask({ what: 'open', value: f.elements.address.value });
    else if (d.connect) ask({ what: 'connect', kind: d.connect, pin: f.querySelector('[data-pin-code]')?.value || '' });
    else if ('say' in d && f.elements.say) { ask({ what: 'say', value: `${f.elements.say.value}\n` }); f.elements.say.value = ''; }
    else if ('write' in d) ask({ what: 'write', handle: +f.closest('[data-handle]').dataset.handle, value: f.querySelector('input').value, hex: f.querySelector('[data-hex]').checked });
  });
  phone.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if ('leave' in b.dataset) ask({ what: 'disconnect' }); if (b.dataset.do) ask({ what: b.dataset.do, handle: +b.closest('[data-handle]').dataset.handle }); });
  $('#near').addEventListener('input', e => { $('#near-text').textContent = `−${Math.abs(e.target.value)} dBm`; ask({ what: 'near', value: +e.target.value }); });
  $('#visible').addEventListener('change', e => ask({ what: 'visible', value: e.target.checked }));

  // ---------- files of the board ----------
  const place = $('#view-files');
  let shown = '', open = null;
  const board = () => `project=${encodeURIComponent(sim.project().name)}&session=${sim.session}`, address = (p, path) => `/api/file?${board()}&place=${p}&path=${encodeURIComponent(path)}`;
  async function files(force = false) {
    if (view !== 'files') return;
    const code = Object.values(sim.project().files).join('\n'), list = await fetch(`/api/files?${board()}`).then(r => r.json()).catch(() => []);
    const places = [...list.filter(p => p.place.startsWith('sd-') ? sim.cards().includes(p.place.slice(3)) : code.includes(p.label) || p.files.length && !/SPIFFS|LittleFS|FFat/.test(code))];
    for (const [id, label] of [['littlefs', 'LittleFS'], ['spiffs', 'SPIFFS'], ['ffat', 'FFat'], ...sim.cards().map(c => [`sd-${c}`, 'Memory card'])]) if (!places.some(p => p.place === id) && (id.startsWith('sd-') || code.includes(label))) places.push({ place: id, label, files: [] });
    const text = JSON.stringify([places, open]);
    if (!force && text === shown) return;
    shown = text;
    place.innerHTML = places.length ? `<div class="places">${places.map(p => `<section data-place="${p.place}"><h3>${esc(p.label)} <small>${esc(p.place.startsWith('sd-board-') ? 'on the board' : p.place.startsWith('sd-') ? p.place.slice(3) : 'in the flash of the board')}</small><button class="quiet" data-up>Add a file…</button></h3>${p.files.map(f => `<p data-path="${esc(f.path)}"${open?.place === p.place && open.path === f.path ? ' class="open"' : ''}><button data-look>${esc(f.path)}</button><small>${size(f.size)}</small><a class="quiet" href="${address(p.place, f.path)}" download>Download</a><button class="quiet" data-gone aria-label="Delete ${esc(f.path)}">Delete</button></p>`).join('') || '<p class="note">No files yet.</p>'}</section>`).join('')}</div><pre id="paper" tabindex="0" aria-label="Text of the file"${open ? '' : ' hidden'}></pre>`
      : `<p class="note">${mine?.chip.core ? `The files of a memory card are here. ${mine.chip.arch === 'rp2' ? `This tab does not show the files that a sketch keeps in the flash of the ${esc(mine.name)}.` : `The ${esc(mine.name)} itself has no place for files.`}` : 'The files of the board are here when a sketch uses LittleFS, SPIFFS, FFat, or a memory card. This sketch uses none of them.'}</p>`;
    if (open) {
      const r = await fetch(address(open.place, open.path)).catch(() => null), bytes = r?.ok ? new Uint8Array(await r.arrayBuffer()) : null, paper = $('#paper');
      if (!bytes) { open = null; if (paper) paper.hidden = true; return; }
      if (paper && /\.(wav|mp3)$/i.test(open.path) && bytes.length) return player(paper, bytes, open.path);
      if (paper) paper.textContent = bytes.slice(0, 2000).includes(0) ? 'This file is not a text.' : new TextDecoder().decode(bytes.slice(0, 40000)) || '(empty)';
    }
  }
  /** A sound file gets a player. The first 44 bytes of a WAV file say what is in it. A sketch often writes them itself, so a mistake in them must be easy to find. */
  let heard = '';
  function player(paper, bytes, path) {
    const about = new DataView(bytes.buffer), word = at => String.fromCharCode(...bytes.slice(at, at + 4)), wav = /wav$/i.test(path), good = bytes.length >= 44 && word(0) === 'RIFF' && word(8) === 'WAVE', sound = document.createElement('audio');
    paper.textContent = !wav ? '' : !good ? 'This is no WAV file: it does not begin with RIFF and WAVE.' : (([sides, rate, bits]) => `${((bytes.length - 44) / (rate * sides * bits / 8)).toFixed(1)} s, ${rate} Hz, ${bits} bit, ${sides === 1 ? 'mono' : 'stereo'}`)([about.getUint16(22, true), about.getUint32(24, true), about.getUint16(34, true)]);
    URL.revokeObjectURL(heard);
    if (wav && !good) return;
    sound.controls = true; sound.src = heard = URL.createObjectURL(new Blob([bytes], { type: wav ? 'audio/wav' : 'audio/mpeg' })); sound.setAttribute('aria-label', `Play ${path}`);
    paper.prepend(sound);
  }
  place.addEventListener('click', async e => {
    const b = e.target.closest('button'), p = e.target.closest('[data-place]')?.dataset.place, path = e.target.closest('[data-path]')?.dataset.path;
    if (!b) return;
    if ('look' in b.dataset) { open = open?.path === path && open.place === p ? null : { place: p, path }; files(true); }
    if ('gone' in b.dataset && confirm(`Delete the file ${path}?`)) { if (open?.path === path) open = null; await sim.quiet('deleteFile', { place: p, path }); files(true); }
    if ('up' in b.dataset) {
      const [file] = await pick('', false);
      const r = file && await fetch(address(p, `/${file.name}`), { method: 'POST', body: file }).catch(() => null);
      if (r && !r.ok) sim.hint((await r.json()).error);
      files(true);
    }
  });
  setInterval(() => { if (sim.running() && !document.hidden) files(); }, 1500);

  // ---------- libraries ----------
  const shelf = $('#view-libraries');
  let working = '';
  const line = l => `<p data-library="${esc(l.name)}"><span><b>${esc(l.name)}</b> <small>${esc(l.installed ?? l.version)}</small><i>${esc(l.about || '')}</i></span>${l.installed === '' ? `<button class="quiet" data-get>Install ${esc(l.version)}</button>` : `${l.installed && l.installed !== l.version ? `<button class="quiet" data-get>Change to ${esc(l.version)}</button>` : ''}${l.own ? '<button class="quiet" data-out>Remove</button>' : '<small>from the Arduino IDE</small>'}`}</p>`;
  async function libraries(words = '') {
    shelf.innerHTML = `<p class="note">${words ? 'Searching…' : 'Loading…'}</p>`;
    const r = await fetch(`/api/libraries${words ? `?search=${encodeURIComponent(words)}` : ''}`).catch(() => null), list = await r?.json().catch(() => null);
    if (!r?.ok) { shelf.innerHTML = `<p class="note">${esc(list?.error || 'The simulator does not answer.')}</p>`; return; }
    shelf.innerHTML = `<p class="note" id="work" role="status">${esc(working || (words ? `${list.length ? `${list.length === 40 ? 'The best 40' : list.length} for “${words}”` : `Nothing was found for “${words}”`}. Empty the search field and press Search to see what is installed.` : `${list.length} libraries are installed. Search the official list of Arduino to add more. A sketch finds its libraries by itself.`))}</p>${list.map(line).join('')}`;
  }
  $('#find').addEventListener('submit', e => { e.preventDefault(); libraries($('#wanted').value.trim()); });
  async function install(name) {
    if (working) return false;
    say(`Installing ${name}…`);
    try { const { done } = await sim.api('install', { name }); working = ''; if (shelf.innerHTML) await libraries($('#wanted').value.trim()); say(done.length ? `Installed: ${done.join(', ')}` : `${name} is there already.`, true); return true; }
    catch (e) { say(e.message, true); sim.hint(e.message); return false; }
  }
  function say(text, over = false) { working = over ? '' : text; const p = $('#work'); if (p) p.textContent = text; for (const b of shelf.querySelectorAll('button')) b.disabled = !over; }
  shelf.addEventListener('click', async e => {
    const b = e.target.closest('button'), name = e.target.closest('[data-library]')?.dataset.library;
    if (!b || working) return;
    if ('get' in b.dataset) install(name);
    if ('out' in b.dataset && confirm(`Remove the library ${name}?`)) { await sim.quiet('remove', { name }); libraries($('#wanted').value.trim()); }
  });

  /** Lets the person choose a file. */
  function pick(accept = '.zip,.ino') {
    const f = $('#file'); f.accept = accept; f.value = '';
    return new Promise(ok => { f.onchange = () => ok([...f.files]); f.oncancel = () => ok([]); f.click(); });
  }
  return {
    show, print, pick, install, progress: text => { if (working) say(text); },
    search(words) { $('#wanted').value = words; show('libraries'); libraries(words); },
    phone(state) { const isNews = s => !!(s?.finds.length || s?.code || s?.web?.own), news = isNews(state), before = now; now = state; if (news && view !== 'phone' && !isNews(before)) $('#tab-phone').dataset.news = ''; if (!news && !state.link) delete $('#tab-phone').dataset.news; drawPhone(); },
    computer(state) { computer.state(state, () => { if (view !== 'computer') $('#tab-computer').dataset.news = ''; }); },
    /** The tab is only there for a board that can be a keyboard. */
    board(board) { if (mine !== board) { mine = board; shape = ''; drawPhone(); if (view === 'files') files(true); } if (!computer.board(!!board.chip.otg) && view === 'computer') show('serial'); },
    /** A new sketch, or a new start: nothing of the last one stays. */
    empty() { log.replaceChildren(); plotter.clear(); if (paused) $('#hold').click(); },
    project() { open = null; shown = ''; files(true); speed(); }
  };
}
