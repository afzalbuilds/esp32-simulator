// The page in a real Chrome, with a real mouse. Skipped where Chrome is not installed.
// Chrome is in another place? Put the full path of the program into the environment variable CHROME.
// Another simulator, for example in a container? Put its address into SIMULATOR_ADDRESS: http://localhost:8032
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

// Projects, files and libraries of the tests go into a folder of their own. What was compiled before is used again.
const folder = mkdtempSync(join(tmpdir(), 'simulator-data-'));
process.env.SIMULATOR_DATA = folder;
// For real hardware mode, this is a computer without the Arduino IDE. The downloads come from a server that sends a wrong file, as big as the first one.
const { size } = JSON.parse(readFileSync(new URL('../server/real/downloads.json', import.meta.url)))['chip-4'].files.all, wrongFiles = createServer((req, res) => res.end(Buffer.alloc(size, 'x'))).listen(0, '127.0.0.1');
await new Promise(r => wrongFiles.once('listening', r));
Object.assign(process.env, { SIMULATOR_ENGINE: join(folder, 'engine'), ARDUINO_DIRECTORIES_DATA: join(folder, 'nothing'), ARDUINO_CLI: join(folder, 'nothing'), SIMULATOR_DOWNLOADS: `http://127.0.0.1:${wrongFiles.address().port}/` });
after(() => { wrongFiles.closeAllConnections(); wrongFiles.close(); });
const { closeBoards, serve } = await import('../server/http.mjs');

const program = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find(p => p && existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Starts the simulator and an empty Chrome, and returns the few things that the tests need. */
async function browser(t) {
  const server = process.env.SIMULATOR_ADDRESS ? null : await serve(0), address = process.env.SIMULATOR_ADDRESS || `http://127.0.0.1:${server.address().port}`, profile = mkdtempSync(join(tmpdir(), 'simulator-'));
  const chrome = spawn(program, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const over = new Promise(r => chrome.once('exit', r));
  t.after(async () => { chrome.kill(); await over; chrome.stderr.destroy(); server?.close(); server?.closeAllConnections(); await closeBoards();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a helper of Chrome still writes there. The system empties this folder */ }
  });
  const port = await new Promise((ok, no) => {
    let text = '';
    chrome.once('error', no); over.then(() => no(new Error(`Chrome did not start: ${text.slice(-400)}`)));
    chrome.stderr.on('data', d => { text += d; const m = /127\.0\.0\.1:(\d+)/.exec(text); if (m) ok(m[1]); });
  });
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => { socket.onopen = r; });
  const waiting = new Map(), errors = [], answers = [];
  socket.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) { waiting.get(d.id)(d.result); waiting.delete(d.id); } else if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true, promptText: answers.shift() ?? d.params.defaultPrompt });
    else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  };
  let id = 0;
  const send = (method, params = {}) => new Promise(ok => { waiting.set(++id, ok); socket.send(JSON.stringify({ id, method, params })); });
  const js = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }); assert.ok(!r.exceptionDetails, r.exceptionDetails?.exception?.description); return r.result.value; };
  const until = async (expression, ms = 10000) => { for (const end = Date.now() + ms; !(await js(expression)); await sleep(50)) assert.ok(Date.now() < end, `waited too long for ${expression}`); };
  const at = async where => (typeof where === 'string' ? js(`(async () => { document.body.offsetWidth; await document.fonts.ready; const r = document.querySelector(${JSON.stringify(where)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`) : where);   // letters that arrive late move a button away from the mouse
  const mouse = (type, p, clickCount = 1) => send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount });
  const key = async (name, modifiers = 0) => { const code = { Enter: 13, Escape: 27, Delete: 46, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39 }[name] || name.toUpperCase().charCodeAt(0); for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, windowsVirtualKeyCode: code, modifiers, ...(type === 'keyDown' && { Enter: 1, ' ': 1 }[name] ? { text: name === 'Enter' ? '\r' : name } : {}) }); };
  await send('Runtime.enable'); await send('Page.enable');
  const page = {
    js, at, until, errors, answers, key, press: async where => mouse('mousePressed', await at(where)), move: async where => mouse('mouseMoved', await at(where)), release: async where => mouse('mouseReleased', await at(where)),
    type: text => send('Input.insertText', { text }),
    wheel: async (where, deltaY, modifiers = 0) => { const p = await at(where); await send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: p.x, y: p.y, deltaX: 0, deltaY, modifiers }); },
    text: where => js(`document.querySelector(${JSON.stringify(where)}).textContent`),
    width: (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }),
    go: url => send('Page.navigate', { url }),
    /** Presses Start and waits for this text of the sketch. False without the library for it: then the rest of this test is skipped. */
    async starts(t, text) {
      const no = `document.body.innerText.includes('is missing. Install it in the tab')`;
      await page.click('#run'); await until(`document.querySelector('#log').textContent.includes(${JSON.stringify(text)}) || ${no}`, 90000);
      if (!await js(no)) return true;
      t.skip('library missing'); return false;
    },
    /** Code that runs before the page, every time that one opens. Call the answer to end that. */
    async early(source) { const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source }); return () => send('Page.removeScriptToEvaluateOnNewDocument', { identifier }); },
    async open(example) { await send('Page.navigate', { url: `${address}/?example=${example}` }); await until(`location.search.includes('${example}') && !!document.querySelector('[data-part=board]')`); },
    async click(where, times = 1) { const p = await at(where); for (let n = 1; n <= times; n++) { await mouse('mousePressed', p, n); await mouse('mouseReleased', p, n); } },
    /** Pulls like a hand, in small steps. Returns the text that was marked on the way or at the end. */
    async pull(from, to) {
      const a = await at(from), b = await at(to), marked = new Set(), look = async () => marked.add(await js('getSelection().toString()'));
      await mouse('mousePressed', a);
      for (let i = 1; i <= 10; i++) { await mouse('mouseMoved', { x: a.x + (b.x - a.x) * i / 10, y: a.y + (b.y - a.y) * i / 10 }); await look(); }
      await mouse('mouseReleased', b); await look();
      return [...marked].join('');
    }
  };
  return page;
}

test('the page in Chrome', { skip: program ? false : 'Chrome was not found', timeout: 480000 }, async t => {
  const page = await browser(t);
  if (!process.env.SIMULATOR_ADDRESS) for (const place of ['projects', 'libraries', 'secrets']) assert.ok(existsSync(join(folder, place)), `the folder ${place} is there from the start`);

  // Some Linux computers have only a font with very wide letters. Then a row may need a second line, but nothing may stick out of the window.
  const fonts = { 'own font': '', 'wide font': 'Verdana, "DejaVu Sans"' }, write = font => page.js(`document.documentElement.style.fontFamily = ${JSON.stringify(fonts[font])}`);

  /** The settings of the board. In a small window the list of boards closes them. */
  const settings = async () => { await page.js(`document.querySelector('#pick-board').ariaExpanded === 'true' || document.querySelector('#pick-board').click()`); await page.until(`!!document.querySelector('#inspector [data-boards]')`); };
  const takeBoard = async name => { if (await page.js(`document.querySelector('#boards').hidden`)) { await settings(); await page.js(`document.querySelector('#inspector [data-boards]').click()`); } await page.js(`document.querySelector('#board-list [data-model="${name}"]').click()`); };
  const box = async name => { await settings(); await page.click(`#box-${name}`); await page.until(`document.querySelector('#box-${name}').ariaSelected === 'true' && !document.querySelector('#inside-${name}').hidden`); };
  for (const font of Object.keys(fonts)) await t.test(`the row above the circuit fits into every window from 1280 to 1920, ${font}`, async () => {
    await page.open('09-watering'); await write(font);
    const inside = async what => { const r = await page.js(`(() => { const last = Math.max(...[...document.querySelectorAll('#tools *')].map(e => e.getBoundingClientRect().right)); return { last, page: document.documentElement.scrollWidth, window: innerWidth }; })()`); assert.ok(r.last <= r.window && r.page <= r.window, `${what}: ${JSON.stringify(r)}`); };
    const corner = () => page.js(`(() => { const r = document.querySelector('#circuit').getBoundingClientRect(); return { x: r.right - 12, y: r.top + 12 }; })()`), high = () => page.js(`document.querySelector('#tools').getBoundingClientRect().height`);   // an empty corner, not the buttons for the size
    for (const width of [1280, 1366, 1440, 1512, 1600, 1728, 1920]) {
      await page.width(width, 787);
      await page.js(`document.querySelector('#wifi-now').textContent = 'network not found'`); await inside(`long Wi-Fi state, ${width}`);
      await page.click('[data-part^=soil] text'); await page.until(`document.querySelector('#inspector').textContent.includes('Volts when dry')`); await inside(`settings of the soil sensor, ${width}`);
      await page.click('[data-part=board] .board-name'); await page.until(`document.querySelector('#inspector').textContent.includes('Short dip')`); await inside(`settings of the board, ${width}`);
      assert.ok(await page.js(`(() => { const a = document.querySelector('#inspector').getBoundingClientRect(), b = document.querySelector('#circuit').getBoundingClientRect(); return a.right <= b.left + 1 || a.left >= b.right - 1; })()`), `the settings cover the circuit, ${width}`);
      await page.click(await corner()); await page.until(`document.querySelector('#inspector').hidden`);
    }
    const boxes = async names => { for (const name of names) { await box(name); await inside(`the box ${name}`); } };
    await page.width(1280, 787); await page.click('[data-part=board] .board-name'); await takeBoard('XIAO ESP32S3 Sense'); await inside('settings of the board with the longest name');
    await boxes(['About', 'Faults']); await takeBoard('Arduino Nano ESP32'); await inside('settings of a board with numbers of its own'); await boxes(['About', 'Tools', 'Faults']);
    // Real hardware mode. Only the switch is on here: this computer may not have the files for this mode.
    for (const width of [1280, 1512, 1920]) {
      await page.width(width, 787); await page.click(await corner()); await page.until(`document.querySelector('#inspector').hidden`); await page.js(`document.querySelector('#real').checked = true`);
      const before = await high(); await page.click('[data-part=board] .board-name'); await page.until(`!!document.querySelector('#inspector [data-prop=scheme]')`); await inside(`settings of the board in real hardware mode, ${width}`);
      if (!font.startsWith('wide') && process.platform !== 'linux') assert.equal(await high(), before, `the circuit does not jump when the board is clicked, ${width}`);
      await boxes(['Tools', 'Faults']);
    }
  });

  await t.test('another board: the wires go with it, the page says what to write, and Ctrl+Z brings the old one back', async () => {
    await page.width(1512, 787); await page.open('02-button');
    const wires = () => page.js(`[...document.querySelectorAll('#layer-wires [data-wire]')].map(w => w.outerHTML).join()`), shown = name => page.until(`document.querySelector('[data-part=board] .board-name').textContent === '${name}'`), says = text => page.until(`document.querySelector('#hints').textContent.includes('${text}')`), before = await wires();
    await page.click('#add'); await page.type('esp32c3'); await page.click('[data-model="XIAO ESP32C3"]'); await shown('XIAO'); await says('In the sketch, write D3 instead of 18.');
    await page.key('z', 2); await shown('ESP32'); assert.equal(await wires(), before); assert.equal(await page.text('#hints'), '');
    await page.click('[data-part=board] .board-name'); await takeBoard('XIAO ESP32C6'); await shown('XIAO'); await says('write D3 instead of 4.');
    await takeBoard('XIAO ESP32S3'); await says('write D0 instead of 18.'); await takeBoard('ESP32 DevKit V1'); await shown('ESP32'); assert.equal(await wires(), before, 'the first board has its old wires again');
    await page.click('#run'); await page.until(`document.querySelector('#status').textContent === 'Running'`, 90000);
    await takeBoard('XIAO ESP32C3'); await page.until(`document.querySelector('#status').textContent === 'Stopped'`); await says('Press Start to build the sketch for it.');
    await page.open('54-xiao-esp32s3-sense'); await page.click('#tab-files'); await page.until(`document.querySelector('[data-place="sd-board-card"] h3')?.textContent.includes('on the board')`); await page.click('#tab-serial');
  });

  await t.test('a board with a touch display: the mouse and the keys are a finger, and the button Turn turns it', async t => {
    await page.width(1512, 787); await page.open('67-yellow-display');
    const glass = '[data-part=board-display] [data-touch]', wide = () => page.js(`(() => { const r = document.querySelector('${glass}').getBoundingClientRect(); return r.width > r.height; })()`), log = text => page.until(`document.querySelector('#log').textContent.includes(${JSON.stringify(text)})`, 90000);
    const lies = () => page.js(`(() => { const m = document.querySelector('${glass}').getScreenCTM(); return [m.a, m.b, m.c, m.d].map(v => Math.sign(Math.round(v * 100))).join(' '); })()`), first = await lies(), ways = [];
    for (let i = 0; i < 4; i++) { ways.push(`${await lies()} ${await wide()}`); await page.click('[data-action=turn]'); }
    assert.equal(new Set(ways).size, 4, 'four positions'); assert.deepEqual(ways.map(w => w.endsWith('true')), [true, false, true, false]); assert.equal(await lies(), first, 'after four times it lies as before');
    await page.click('[data-action=turn]'); if (!await page.starts(t, 'Bright')) return;
    await page.until(`document.querySelector('#layer-notes').textContent.includes('setRotation(1)')`);
    await page.click('[data-action=turn]'); assert.equal(await lies(), first, 'one click, and it lies as the sketch wants it'); await page.until(`!document.querySelector('#layer-notes').textContent.includes('setRotation')`);
    const away = async () => { await page.until(`!document.querySelector('${glass} .finger.on')`); await sleep(300); };   // the sketch looks every 20 ms. Without a moment between two touches it does not see that the finger was gone
    await page.click(glass); await log('Green on'); await away();
    await page.js(`document.querySelector('${glass}').focus()`); await page.key(' '); await log('Green off'); await away();   // the shortest press that there is
    for (let i = 0; i < 12; i++) await page.key('ArrowLeft');
    await page.key('Enter'); await log('Red on');
    await page.click('[data-part=board] [aria-label*="RST"], [data-part=board] [data-action=restart]'); await page.until(`document.querySelector('#log').textContent.split('Bright').length === 3`, 20000);
    await page.click(await page.js(`(() => { const r = [...document.querySelectorAll('[data-part=board] text')].find(e => e.textContent === 'simulated').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`));
    const choose = how => page.js(`(() => { const s = document.querySelector('[data-fault="board-display"]'); s.value = '${how}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await choose('silent'); await page.until(`document.querySelector('#layer-notes').textContent === 'Fault: Display, no answer'`); await choose(''); await page.until(`!document.querySelector('#layer-notes').textContent.includes('Fault')`);
    await page.click('#run'); await page.until(`document.querySelector('#status').textContent === 'Stopped'`);
  });

  await t.test('Arduino Nano ESP32: the box Tools says what a number in the sketch means, and stays open', async () => {
    await page.width(1512, 787); await page.open('59-arduino-nano-esp32'); await page.click('[data-part=board] .board-name');
    await box('About'); await box('Tools');
    const says = text => page.until(`(() => { const p = document.querySelector('#inside-Tools p'); return !!p?.getClientRects().length && p.textContent.includes('${text}'); })()`);
    await says('5 is D5');
    await page.js(`(() => { const s = document.querySelector('[data-prop=numbering]'); s.focus(); s.value = 'By GPIO number (legacy)'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await says('5 is D2, and D5 is 8.'); assert.equal(await page.js('document.activeElement.dataset.prop'), 'numbering', 'the keyboard stays at the setting');
    await page.click('#run'); await page.until(`document.querySelector('#log').textContent.includes('Mix a color')`, 90000); await page.click('#run'); await page.until(`document.querySelector('#status').textContent === 'Stopped'`);
    await page.click('[data-part=board] .board-name'); await takeBoard('ESP32 DevKit V1'); await page.until(`document.querySelector('[data-part=board] .board-name').textContent === 'ESP32' && !document.querySelector('[data-prop=numbering]')`);
    await page.open('02-button'); await page.click('[data-part=board] .board-name'); await takeBoard('Arduino Nano ESP32'); await page.until(`document.querySelector('[data-part=board] .board-name').textContent === 'Nano'`);
    const choose = words => page.js(`(() => { const s = document.querySelector('[data-prop=numbering]'); s.value = '${words}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await choose('By GPIO number (legacy)'); await page.until(`document.querySelector('#hints').textContent.includes('Where a number is a pin, write its name: A1 instead of 18 and D4 instead of 4.')`);
    await choose('By Arduino pin (default)'); await page.until(`!document.querySelector('#hints').textContent.includes('instead of 4')`);
  });

  await t.test('the lists of parts and boards, and the facts of every board, fit into the smallest window', async () => {
    await page.width(1280, 720); await page.open('02-button');
    const fits = async (box, what) => { const r = await page.js(`(() => { const r = document.querySelector('${box}').getBoundingClientRect(); return { left: r.left, right: innerWidth - r.right, bottom: innerHeight - r.bottom, high: r.height }; })()`); assert.ok(r.left >= 0 && r.right >= 0 && r.bottom >= 0 && r.high > 50, `${what}: ${JSON.stringify(r)}`); };
    await page.click('#add'); await fits('#parts', 'the list of parts');
    assert.equal(await page.js('document.activeElement.id'), 'find-part', 'the search is ready');
    // The last part of the list can be reached with the wheel of the mouse.
    await page.wheel('#part-box', 3000); await page.until(`(() => { const b = [...document.querySelectorAll('#part-list button')].map(e => [e, e.getBoundingClientRect()]).sort((x, y) => y[1].bottom - x[1].bottom)[0], r = b[1]; return document.elementFromPoint(r.x + 10, r.y + r.height / 2)?.closest('button') === b[0]; })()`);
    await page.type('s3-devkit'); await page.key('Enter'); await page.until(`document.querySelector('[data-part=board]').textContent.includes('S3 DevKitC-1')`);
    await page.key('Escape'); await page.key('Escape'); await page.until(`!document.querySelector('#code').hidden`);
    await takeBoard('ESP32 DevKit V1'); await fits('#boards', 'the list of boards');
    assert.deepEqual(await page.js(`[...document.querySelectorAll('#board-list h3')].map(h => h.textContent)`), ['Many makers', 'Arduino', 'Raspberry Pi', 'Espressif', 'Seeed Studio']);
    const names = await page.js(`[...document.querySelectorAll('#board-list [data-model]')].map(o => o.dataset.model)`); assert.ok(names.length > 10);
    for (const name of names) { await takeBoard(name); assert.equal(await page.js(`document.querySelector('#board-list [aria-pressed=true]').dataset.model`), name); await box('About'); await page.until(`document.querySelector('#inspector h2')?.textContent === '${name}' && document.querySelectorAll('#inside-About li').length > 2`); await fits('#inspector', name); assert.ok(await page.js(`document.querySelector('#inspector').scrollWidth <= document.querySelector('#inspector').clientWidth`), name); }
  });

  await t.test('the gallery: topics, search, pictures, the mouse and the keys', async () => {
    await page.width(1512, 787); await page.open('01-blink'); const cards = () => page.js(`[...document.querySelectorAll('#project-list [data-open]')].map(e => e.dataset.open)`), now = () => page.js(`document.querySelector('#project').dataset.open`);
    const list = await page.js(`fetch('/api/list').then(r => r.json())`); assert.ok(list.examples.every(e => list.topics.includes(e.topic)), 'every example has a topic');
    // It asks for the list again when it opens. When nothing is new, the buttons stay, so that a quick click is not lost.
    assert.equal(await page.js(`(async () => { document.querySelector('#project').click(); const b = document.querySelector('[data-topic="Complete projects"]'); await fetch('/api/list'); await new Promise(r => setTimeout(r, 300)); document.querySelector('#gallery-close').click(); return b.isConnected; })()`), true, 'the buttons stay');
    await page.click('#project'); await page.until(`document.querySelector('#gallery').open`); assert.equal(await page.js('document.activeElement.id'), 'find-project'); assert.equal((await cards()).filter(c => c.startsWith('examples/')).length, list.examples.length);
    await page.click('[data-topic="Complete projects"]'); assert.deepEqual(await cards(), list.examples.filter(e => e.topic === 'Complete projects').map(e => `examples/${e.name}`));
    await page.until(`[...document.querySelectorAll('#project-list img')].slice(0, 4).every(i => i.complete && i.naturalWidth > 0)`);
    await page.click('#find-project'); await page.type('sense'); assert.ok((await cards()).includes('examples/54-xiao-esp32s3-sense'), 'the name of a board finds its examples');
    await page.js(`document.querySelector('#find-project').value = ''`); await page.type('door lock'); await page.key('Enter'); await page.until(`document.querySelector('#project').dataset.open === 'examples/23-door-lock' && !document.querySelector('#gallery').open`);
    assert.equal(await page.text('#project span'), 'Door lock with a code');
    await page.click('#project'); await page.key('Escape'); await page.until(`!document.querySelector('#gallery').open`); assert.equal(await now(), 'examples/23-door-lock');
    await page.click('#project'); await page.click('#gallery-close'); await page.until(`!document.querySelector('#gallery').open`);
    const broken = await page.js(`(async () => { const { parts } = await import('/parts/index.mjs'), { boards } = await import('/parts/boards/index.mjs'), l = await (await fetch('/api/list')).json(), all = [...Object.values(parts).filter(p => p.group).map(p => 'part=' + p.type), ...[...boards.keys()].map(b => 'board=' + encodeURIComponent(b)), ...l.examples.map(e => 'folder=examples&name=' + e.name)];
      return (await Promise.all(all.map(q => new Promise(ok => { const i = new Image(); i.onload = () => ok(i.naturalWidth > 0 ? '' : q); i.onerror = () => ok(q); i.src = '/api/picture?' + q; })))).filter(Boolean); })()`);
    assert.deepEqual(broken, [], 'every part, board and example has a picture');
  });

  await t.test('a part from the list goes where the mouse lets it go, and its settings stay beside the circuit', async () => {
    await page.open('06-temperature'); await page.click('#add'); await page.click('#find-part'); await page.type('servo'); const c = await page.at('#circuit'), to = { x: c.x + 260, y: c.y + 130 }, count = () => page.js(`document.querySelectorAll('#circuit .part').length`), before = await count();
    await page.pull('#part-list [data-type=servo]', to); assert.equal(await count(), before + 1); assert.equal(await page.js(`!!document.querySelector('#ghost')`), false);
    const r = await page.js(`(() => { const r = [...document.querySelectorAll('[data-part^=servo] .frame')].at(-1).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); assert.ok(Math.hypot(r.x - to.x, r.y - to.y) < 12, JSON.stringify([r, to]));
    await page.pull('#part-list [data-type=servo]', '#log'); assert.equal(await count(), before + 1, 'beside the circuit it is not added');
    await page.click('#parts [data-back]'); assert.equal(await page.js('document.activeElement.id'), 'add'); assert.equal(await page.js(`document.querySelector('#inspector').hidden`), true, 'nothing opens by itself');
    const dht = await page.js(`document.querySelector('[data-part^=dht]').dataset.part`); await page.click(`[data-part="${dht}"] text`); await page.until(`!document.querySelector('#inspector').hidden && document.querySelectorAll('#inspector .wires li').length === 3`);
    await sleep(200);   // the circuit gets its new size
    const place = () => page.js(`document.querySelector('#circuit').getAttribute('viewBox')`), view = await place(), slider = await page.at(`[data-part="${dht}"] [role=slider]`); await page.pull(slider, { x: slider.x + 20, y: slider.y }); assert.equal(await place(), view, 'a slider moves nothing else'); assert.equal(await page.js(`document.querySelector('#inspector').hidden`), false);
    await page.click('#inspector .wires button'); await page.until(`document.querySelector('#inspector h2').textContent === 'Wire'`); await page.key('Escape'); assert.equal(await page.js(`document.querySelector('#inspector').hidden`), true);
  });

  await t.test('an error: its line is marked, and a button goes there', async () => {
    await page.open('01-blink'); const line = await page.js(`(() => { const t = document.querySelector('#text'), l = t.value.split('\\n'), i = l.findIndex(x => /pinMode\\(/.test(x)); l[i] = l[i].replace(';', ''); t.value = l.join('\\n'); t.dispatchEvent(new Event('input')); return i + 1; })()`);
    await page.click('#add'); await page.click('#run'); await page.until(`!document.querySelector('#problems').hidden`, 60000); assert.equal(await page.js(`document.querySelector('#code').hidden`), false, 'the code is there again');
    assert.equal(await page.text('#problems h2'), 'The sketch has 1 error'); assert.equal(await page.text('#problems [data-i]'), `Go to line ${line}`);
    assert.ok(Math.abs(await page.js(`document.querySelector('#marks b').getBoundingClientRect().top - document.querySelector('#lines b').getBoundingClientRect().top`)) < 6, 'the mark is behind its line');
    await page.click('#problems [data-i]'); assert.equal(await page.js(`(() => { const t = document.querySelector('#text'); return document.activeElement === t && t.value.slice(0, t.selectionStart).split('\\n').length; })()`), line);
  });

  await t.test('small and large windows: nothing sticks out, and no text is too small', async () => {
    for (const [w, h] of [[1024, 700], [1280, 720], [1400, 800], [1401, 800], [1920, 1080]]) {
      await page.width(w, h); await page.open('76-weather-with-web-page');
      const look = async what => { const r = await page.js(`(() => { const all = [...document.querySelectorAll('body *')].filter(e => !e.closest('svg, .hidden, #modes input') && e.getClientRects().length), e = document.documentElement; return { page: [e.scrollWidth - innerWidth, e.scrollHeight - innerHeight], out: all.filter(e => e.matches('button, a, select, input, h1, h2') && !e.closest('#tabs, .box, #topics')).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1; }).map(e => e.id || e.textContent), small: [...new Set(all.filter(e => [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14).map(e => e.id || e.textContent))] }; })()`); assert.ok(r.page.every(x => x <= 0), `${what}, ${w}: ${JSON.stringify(r)}`); assert.deepEqual([r.out, r.small], [[], []], `${what}, ${w}`); };
      await look('the page'); await settings(); await look('the settings'); await page.js(`document.querySelector('#inspector [data-boards]').click()`); await look('the boards'); await page.click('#add'); await look('the parts'); await page.click('#wifi'); await look('the Wi-Fi'); await page.click('#wifi'); await page.click('#project'); await page.until(`document.querySelector('#gallery').open`); await look('the gallery'); await page.key('Escape');
    }
    // Geist is the font of the page, Barlow the one of the drawing. document.fonts.check() also says yes for a font that nobody declared, so look at what is loaded.
    assert.deepEqual(await page.js(`document.fonts.ready.then(() => [...new Set([...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replace(/"/g, '')))].sort())`), ['Barlow', 'Geist', 'JetBrains Mono'], 'the fonts are there'); await page.width(1512, 787);
  });

  await t.test('pulling a wire or a part works, and marks no text', async () => {
    await page.width(1512, 787); await page.open('01-blink');
    const wires = () => page.js(`document.querySelectorAll('#layer-wires [data-wire]').length`), before = await wires();
    assert.equal(await page.pull('[data-pin="board.D4"]', '[data-pin="r1.a"]'), '', 'a wire marks text');
    assert.ok(await wires() > before, 'the wire is there');
    await page.click('#add'); await page.click('[data-group="Lights and sound"]'); await page.click('[data-type=led]'); assert.match(await page.text('#part-note'), /is in your circuit now/); await page.click('#parts [data-back]');
    const led = `[...document.querySelectorAll('[data-part^=led]')].at(-1)`, name = await page.js(`${led}.dataset.part`), place = () => page.js(`${led}.getAttribute('transform')`), old = await place();
    const from = await page.at(`[data-part="${name}"] .frame`);
    assert.equal(await page.pull(from, { x: from.x - 260, y: from.y + 90 }), '', 'a part marks text');
    assert.notEqual(await place(), old, 'the part has moved');
    await page.click('[data-part=board] text', 2);
    assert.equal(await page.js('getSelection().toString()'), '', 'a double click marks text');
  });

  await t.test('selected code can still be read', async () => {
    const color = await page.js(`getComputedStyle(document.querySelector('#text'), '::selection').backgroundColor`), alpha = +(/rgba\(.*, *([\d.]+)\)/.exec(color)?.[1] ?? 1);
    assert.ok(alpha > 0.1 && alpha < 0.5, `the selection covers the text: ${color}`);
  });

  await t.test('Start runs the sketch, and the LED blinks', async () => {
    await page.open('01-blink'); await page.click('#run');
    await page.until(`document.querySelector('#status').textContent === 'Running'`, 90000);
    const light = `+document.querySelector('[data-part^=led] [data-id=glow]').style.opacity`;
    await page.until(`${light} > 0.2`); await page.until(`${light} === 0`); await page.until(`${light} > 0.2`);
    await page.click('#run'); await page.until(`document.querySelector('#status').textContent === 'Stopped'`);
  });

  for (const font of Object.keys(fonts)) await t.test(`the lower area fits into every window, and every tab opens, ${font}`, async () => {
    await page.open('44-bluetooth-le'); await write(font);
    for (const width of [1280, 1366, 1440, 1512, 1600, 1728, 1920]) {
      await page.width(width, 787);
      for (const tab of ['plotter', 'phone', 'files', 'libraries', 'serial']) {
        await page.click(`#tab-${tab}`);
        const r = await page.js(`(() => { const bar = [...document.querySelectorAll('#serial .bar *')].filter(e => e.getClientRects().length).map(e => e.getBoundingClientRect()); return { last: Math.max(...bar.map(b => b.right)), high: Math.max(...bar.map(b => b.bottom)) - Math.min(...bar.map(b => b.top)), page: document.documentElement.scrollWidth, window: innerWidth, open: document.querySelector('#tab-${tab}').getAttribute('aria-selected') }; })()`);
        assert.ok(r.last <= r.window && r.page <= r.window && r.high < (fonts[font] ? 100 : 60), `${tab}, ${width}: ${JSON.stringify(r)}`); assert.equal(r.open, 'true');
      }
    }
    await page.width(1512, 787);
  });

  await t.test('joystick, keypad, switch and knob move with the mouse and with the keys', async () => {
    await page.open('18-color-display');
    const lean = () => page.js(`document.querySelector('[data-pad]').getAttribute('aria-valuetext')`), middle = await page.at('[data-pad] [data-id=stick]');
    await page.press(middle); await page.move({ x: middle.x + 200, y: middle.y }); assert.equal(await lean(), 'x 100, y 0');
    await page.release({ x: middle.x + 200, y: middle.y }); assert.equal(await lean(), 'x 0, y 0', 'the stick goes back to the middle');
    await page.js(`document.querySelector('[data-pad]').focus()`); await page.key('ArrowUp'); await page.until(`document.querySelector('[data-pad]').getAttribute('aria-valuetext') === 'x 0, y 0'`);
    await page.open('23-door-lock');
    const lit = `document.querySelector('[data-key="5"]').style.filter`;
    await page.press('[data-key="5"]'); assert.match(await page.js(lit), /brightness/); await page.release('[data-key="5"]'); await page.until(`${lit} === ''`);
    await page.open('32-more-inputs');
    const knob = () => page.js(`document.querySelector('[data-part=switch0] [data-id=knob]').getAttribute('x')`), old = await knob();
    await page.click('[data-part=switch0] [data-toggle]'); assert.notEqual(await knob(), old, 'the switch moves');
    await page.open('19-led-strip');
    const turned = () => page.js(`document.querySelector('[data-part=knob1] [data-id=knob]').style.transform`), before = await turned();
    await page.click('[data-part=knob1] [data-by="1"]'); assert.notEqual(await turned(), before, 'the knob turns');
  });

  await t.test('the drawing: bigger, moved, one step back, one more of a part, and the search for parts', async () => {
    await page.open('01-blink');
    const view = () => page.js(`document.querySelector('#circuit').getAttribute('viewBox')`), first = await view(), size = () => page.text('[data-zoom=fit]'), count = () => page.js(`document.querySelectorAll('[data-part]').length`);
    await page.wheel('#circuit', -100, 2); await page.until(`document.querySelector('[data-zoom=fit]').textContent !== '100 %'`);
    const zoomed = await view(), box = await page.at('#circuit');
    await page.pull({ x: box.x + 300, y: box.y - 200 }, { x: box.x + 250, y: box.y - 160 }); assert.notEqual(await view(), zoomed, 'the drawing moved');
    await page.click('[data-zoom=fit]'); assert.equal(await view(), first); assert.equal(await size(), '100 %');
    await page.key('+'); assert.equal(await size(), '125 %'); await page.key('0'); assert.equal(await view(), first);
    const parts = await count();
    await page.click('[data-part^=led] .bulb'); await page.key('d', 2); assert.equal(await count(), parts + 1, 'Ctrl+D');
    await page.key('Delete'); assert.equal(await count(), parts); await page.key('z', 2); assert.equal(await count(), parts + 1, 'Ctrl+Z');
    await page.click('#add'); await page.type('oled'); await page.key('Enter'); assert.ok(await page.js(`!!document.querySelector('[data-part^=oled]')`));
    const oled = await page.js(`(() => { const r = [...document.querySelectorAll('[data-part] .frame')].map(e => e.getBoundingClientRect()), a = r.at(-1); return r.slice(0, -1).some(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom); })()`);
    assert.equal(oled, false, 'a new part covers nothing');
  });

  await t.test('no part and no wire is behind the buttons for the size', async () => {
    const behind = () => page.js(`(() => {
      const z = document.querySelector('#zoom').getBoundingClientRect(), inside = (x, y) => x > z.left && x < z.right && y > z.top && y < z.bottom;
      const parts = [...document.querySelectorAll('#circuit .part')].filter(p => { const r = p.getBoundingClientRect(); return r.right > z.left && r.left < z.right && r.bottom > z.top && r.top < z.bottom; }).map(p => p.dataset.part);
      const wires = [...document.querySelectorAll('#circuit path.wire')].filter(p => { const m = p.getScreenCTM(); for (let i = 0; i <= p.getTotalLength(); i += 4) { const q = p.getPointAtLength(i).matrixTransform(m); if (inside(q.x, q.y)) return true; } }).length;
      return parts.join(' ') + (wires ? ' and ' + wires + ' wires' : ''); })()`);
    for (const [width, height] of [[1280, 720], [1512, 787]]) {
      await page.width(width, height);
      for (const example of ['19-led-strip', '23-door-lock', '26-tilt', '35-remote-control']) { await page.open(example); await page.until(`document.querySelectorAll('#circuit path.wire').length > 3`); await sleep(100); assert.equal(await behind(), '', `${example}, ${width}`); }
    }
    await page.open('23-door-lock'); const edge = await page.at('#edge');
    await page.pull('#edge', { x: edge.x, y: edge.y - 120 }); await sleep(100);
    assert.ok((await page.at('#edge')).y < edge.y - 60, 'the lower area is higher now'); assert.equal(await behind(), '', 'with a higher lower area');
    await page.pull('#edge', edge); await page.width(1512, 787);
  });

  await t.test('the plotter draws, and a terminal gets text', async () => {
    await page.open('50-plotter'); await page.click('#run'); await page.click('#tab-plotter');
    await page.until(`document.querySelector('#status').textContent === 'Running'`, 90000);
    await page.until(`document.querySelectorAll('#legend button').length === 2 && document.querySelector('#legend').textContent.includes('0.85')`);
    const drawn = `(() => { const c = document.querySelector('#plot canvas'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 2] > 220 && d[i] < 70) n++; return n; })()`;
    await page.until(`${drawn} > 300`);
    await page.move({ x: (await page.at('#plot')).x + 330, y: (await page.at('#plot')).y }); await page.until(`!document.querySelector('#tip').hidden && document.querySelector('#tip').textContent.includes('slider')`);
    await page.open('38-second-serial'); await page.click('#run'); await page.until(`document.querySelector('#status').textContent === 'Running'`, 90000); await page.until(`document.querySelector('[data-part=device1]').textContent.trim().length > 8`);
    await page.click('[data-part=device1] [data-id=line7]').catch(() => {}); await page.click('[data-part=device1] text'); await page.click('[data-sends] input'); await page.type('hello from the page'); await page.key('Enter');
    await page.until(`document.querySelector('#log').textContent.includes('hello from the page')`);
  });

  await t.test('the phone connects with the board and switches the lamp', async () => {
    await page.open('43-bluetooth-serial'); await page.click('#run'); await page.until(`'news' in document.querySelector('#tab-phone').dataset`, 90000);
    await page.click('#tab-phone'); await page.click('[data-connect] button'); await page.until(`document.querySelector('#view-phone').textContent.includes('connected')`);
    await page.click('[name=say]'); await page.type('on'); await page.key('Enter');
    await page.until(`document.querySelector('.chat').textContent.includes('The lamp is on')`); await page.until(`+document.querySelector('[data-part^=led] [data-id=glow]').style.opacity > 0.2`);
  });

  await t.test('the web page of the board opens in the browser and switches the lamp', async () => {
    await page.open('40-web-server'); await page.click('#run'); await page.until(`document.querySelector('#doors a')`, 90000);
    const address = await page.js(`document.querySelector('#doors a').href`), visit = async path => (await fetch(new URL(path, address), { signal: AbortSignal.timeout(8000) })).text();
    assert.match(await visit('/'), /The lamp is off/); assert.match(await visit('/on'), /The lamp is on/);
    await page.until(`+document.querySelector('[data-part^=led] [data-id=glow]').style.opacity > 0.2`);
    // This computer cannot reach the address that the board prints, for example 192.168.4.20. A page of the board may use it all the same.
    const own = await page.js(`document.querySelector('#log').textContent.match(/http:\\/\\/192\\.168\\.4\\.\\d+/)[0]`);
    await page.go(address); await page.until(`document.body?.textContent.includes('The lamp is')`);
    assert.match(await page.js(`fetch('${own}/off').then(r => r.text())`), /The lamp is off/);
  });

  await t.test('the phone joins the Wi-Fi of the board, and the page of the board opens by itself', async t => {
    await page.open('72-message-board'); if (!await page.starts(t, 'Join the network')) return;
    await page.click('#tab-phone'); await page.until(`document.querySelector('[data-join] button')`); await page.click('[data-join] button');
    await page.until(`document.querySelector('#phone-screen').open`, 30000);
    assert.equal(await page.js(`document.querySelector('#phone-address').value`), 'http://192.168.4.1/');
    assert.match(await page.js(`document.querySelector('#phone-page').src`), /^http:\/\/[\w.]+:80[89]\d\/$/);
    await page.js(`document.querySelector('#phone-address').value = 'http://nobody.local'`); await page.click('#phone-go button');
    await page.until(`!document.querySelector('#phone-screen').open && document.querySelector('#view-phone').textContent.includes('Nobody here has the name nobody.local')`);
    await page.js(`document.querySelector('#view-phone [name=address]').value = 'http://192.168.4.1'`); await page.click('[data-open] button'); await page.until(`document.querySelector('#phone-screen').open`);
    await page.click('#phone-close'); await page.until(`!document.querySelector('#phone-screen').open`);
    assert.equal(await page.js(`document.activeElement.id`), 'tab-phone');
  });

  await t.test('files: look, add, download and delete', async () => {
    await page.open('47-files'); await page.click('#run'); await page.until(`document.querySelector('#log').textContent.includes('are used')`, 90000);
    await page.click('#tab-files'); await page.until(`document.querySelector('[data-path="/greeting.txt"]')`);
    await page.click('[data-path="/greeting.txt"] [data-look]'); await page.until(`document.querySelector('#paper')?.textContent.includes('I am a file')`);
    assert.equal(await page.js(`fetch(document.querySelector('[data-path="/greeting.txt"] a').href).then(r => r.text())`), await page.text('#paper'));
    await page.js(`fetch('/api/file?project=47-files&place=littlefs&path=/new.txt', { method: 'POST', body: 'new' }).then(r => r.status)`); await page.until(`document.querySelector('[data-path="/new.txt"]')`);
    await page.click('[data-path="/new.txt"] [data-gone]'); await page.until(`!document.querySelector('[data-path="/new.txt"]')`);
    await page.open('36-data-logger'); await page.click('#tab-files'); await page.until(`document.querySelector('[data-place="sd-card1"] h3')?.textContent.includes('Memory card')`);
  });

  await t.test('save, download, open again, and delete a project', async () => {
    await page.open('47-files'); page.answers.push('my-files'); await page.click('#save');
    await page.until(`document.querySelector('#project').dataset.open === 'projects/my-files'`);
    await page.click('#run'); await page.until(`document.querySelector('#log').textContent.includes('I am a file from the folder')`, 90000);
    const zip = await page.js(`(async () => { const p = await (await fetch('/api/open?folder=projects&name=my-files')).json(), r = await fetch('/api/export', { method: 'POST', body: JSON.stringify({ ...p }) }), b = new Uint8Array(await r.arrayBuffer()); const i = await fetch('/api/import?name=again.zip', { method: 'POST', body: b }); return { size: b.length, start: String.fromCharCode(b[0], b[1]), name: (await i.json()).name }; })()`);
    assert.equal(zip.start, 'PK'); assert.equal(zip.name, 'my-files-2');
    await page.click('#more'); await page.click('#delete-project'); await page.until(`document.querySelector('#project').dataset.open === 'examples/01-blink'`);
    await page.click('#project'); await page.until(`document.querySelector('#gallery').open && !!document.querySelector('[data-open^="examples/"]')`); await page.click('[data-topic="My projects"]'); assert.equal(await page.js(`!!document.querySelector('[data-open="projects/my-files"]')`), false); await page.key('Escape');
  });

  await t.test('a complete project has its own group and opens with its guide, a copy has the guide too, and a guide cannot bring code into the page', async () => {
    await page.open('02-button'); assert.equal(await page.js(`document.querySelector('#guide').hidden`), true); assert.equal(await page.js(`document.querySelectorAll('[data-file="guide.md"]').length`), 0);
    const topics = await page.js(`fetch('/api/list').then(r => r.json()).then(l => l.topics)`); assert.equal(topics[0], 'Complete projects');
    await page.open('76-weather-with-web-page'); assert.match(await page.text('#guide h2'), /Weather station/); assert.equal(await page.js(`document.querySelector('#editor').hidden`), true);
    for (const [w, h] of [[1280, 720], [1920, 1080]]) { await page.width(w, h); assert.ok(await page.js(`document.querySelector('#guide').scrollWidth <= document.querySelector('#guide').clientWidth`), `the guide fits, ${w}`); }
    assert.ok(await page.js(`Math.min(...[...document.querySelectorAll('#guide *')].map(e => parseFloat(getComputedStyle(e).fontSize)))`) >= 14);
    await page.click('[data-file="sketch.ino"]'); assert.equal(await page.js(`document.querySelector('#guide').hidden && !document.querySelector('#editor').hidden && document.querySelector('#text').value.includes('Adafruit_BME280')`), true);
    page.answers.push('my-weather'); await page.click('#save'); await page.until(`document.querySelector('#project').dataset.open === 'projects/my-weather'`); assert.match(await page.text('#guide h2'), /Weather station/);
    await page.click('#more'); await page.click('#delete-project'); await page.until(`document.querySelector('#project').dataset.open.startsWith('examples/')`);
    const html = await page.js(`import('/web/guide.mjs').then(m => m.draw('# A <img src=x onerror=alert(1)>\\n\\n- one <b>\\n- \`<i>\` **two**\\n\\n| a | b |\\n|---|---|\\n| <u> | 2 |'))`);
    assert.equal(html, '<h2>A &#60;img src=x onerror=alert(1)&#62;</h2><ul><li>one &#60;b&#62;</li><li><code>&#60;i&#62;</code> <b>two</b></li></ul><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>&#60;u&#62;</td><td>2</td></tr></tbody></table>');
  });

  await t.test('a sketch over Wi-Fi: the window finds the board, sends the changed sketch, and the field for the Serial Monitor still works', async t => {
    assert.deepEqual(await page.js(`[...document.querySelectorAll('[id]')].map(e => e.id).filter((id, i, all) => all.indexOf(id) !== i)`), [], 'no name twice');
    await page.open('04-serial'); await page.click('#run'); await page.until(`document.querySelector('#log').textContent.includes('Type on or off')`, 90000);
    await page.js(`document.querySelector('#line').value = 'on'; document.querySelector('#line').form.requestSubmit()`); await page.until(`document.querySelector('#line').value === '' && document.querySelector('#log').textContent.includes('The light is on')`);
    await page.open('75-sketch-over-wifi'); await page.click('#more'); await page.click('#send-sketch'); await page.until(`document.querySelector('#send-text').textContent.includes('Start a sketch with ArduinoOTA first')`);
    assert.equal(await page.js(`document.querySelector('#send-go').disabled`), true); await page.click('#send-close'); if (!await page.starts(t, 'Version 1 waits')) return;
    await page.js(`(() => { const t = document.querySelector('#text'); t.value = t.value.replace('VERSION = 1', 'VERSION = 2'); t.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await page.click('#more'); await page.click('#send-sketch'); await page.until(`!document.querySelector('#send-go').disabled`); assert.match(await page.text('#send-to'), /^my-board \(192\.168\.4\.\d+\), this window/);
    await page.click('#send-go'); await page.until(`document.querySelector('#send-text').textContent.includes('has the new sketch')`, 90000); await page.until(`document.querySelector('#log').textContent.includes('Version 2 waits')`, 20000);
    await page.click('#send-close');
  });

  await t.test('real hardware mode: the page says what is missing, and does not use a wrong file', { skip: process.env.SIMULATOR_ADDRESS ? 'only with a simulator of its own' : false }, async () => {
    await page.open('01-blink');
    await page.click('.real');
    await page.until(`document.querySelector('#real-window').open && document.querySelectorAll('#real-list li').length === 4`);
    assert.equal(await page.js(`document.querySelector('#real').checked`), false);
    assert.match(await page.text('#real-get'), /^Download \d+ MB$/);
    for (const [width, height] of [[1280, 720], [1920, 1080]]) {
      await page.width(width, height);
      assert.ok(await page.js(`(() => { const r = document.querySelector('#real-window').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth; })()`), `the window does not fit into ${width}x${height}`);
    }
    await page.click('#real-get');
    await page.until(`document.querySelector('#real-text').textContent.includes('not the one that its makers published')`);
    assert.equal(await page.text('#real-get'), 'Try again');
    await page.click('#real-close');
    assert.deepEqual(await page.js(`[document.querySelector('#real-window').open, document.querySelector('#real').checked, location.search.includes('real')]`), [false, false, false]);
    await page.click('#run');   // the usual way still works
    await page.until(`document.querySelector('#status').textContent.includes('Running')`, 60000);
    assert.equal(await page.js(`document.querySelector('#real').matches(':disabled')`), true);
    await page.click('#run');
    await page.until(`!document.querySelector('#real').matches(':disabled')`);
  });

  await t.test('Arduino Uno: no switch and no Wi-Fi, and Start says which programs are missing', { skip: process.env.SIMULATOR_ADDRESS ? 'only with a simulator of its own' : false }, async () => {
    const there = selector => page.js(`!!document.querySelector('${selector}').getClientRects().length`), all = () => Promise.all(['#real-only', '.real', '#wifi'].map(there));
    await page.width(1280, 720); await page.open('103-arduino-uno'); await page.until(`!!document.querySelector('#real-only').getClientRects().length`);
    assert.deepEqual(await all(), [true, false, false]); assert.ok(await page.js('document.documentElement.scrollWidth <= innerWidth'));
    await page.click('#run'); await page.until(`document.querySelector('#real-window').open`);
    assert.equal(await page.text('#real-title'), 'Programs for the Arduino Uno R3');
    assert.match(await page.text('#real-list'), /Arduino AVR package 1\.8\.7/); assert.doesNotMatch(await page.text('#real-list'), /ESP32/);
    const [, size] = /^Download ([\d.]+) MB$/.exec(await page.text('#real-get')); assert.ok(size > 60 && size < 85, size);
    await page.click('#real-close'); assert.doesNotMatch(await page.text('#status'), /Running/);
    await takeBoard('ESP32 DevKit V1'); await page.until(`!!document.querySelector('.real').getClientRects().length`); assert.deepEqual(await all(), [false, true, true]);
    await page.open('10-wifi'); await takeBoard('Arduino Uno R3'); await page.until(`document.querySelector('#hints').textContent.includes('The Arduino Uno R3 has no Wi-Fi, and this sketch needs it.')`);
  });

  await t.test('the port of the board: its window with the mouse and the keys. The server is pretended here, port.test.mjs has the real one', async () => {
    const end = await page.early(`(() => {
      let port = null, there = false, last, hand; const get = window.fetch, answer = x => new Response(JSON.stringify(x)), Events = window.EventSource; window.asked = [];
      window.fetch = async (url, options) => {
        const m = url === '/api/do' ? JSON.parse(options.body) : {};
        if (m.action === 'real') return answer({ ready: true, version: '3', tested: '3', pieces: [] });
        if (m.action === 'port') { asked.push(m.on + ' ' + m.folder + '/' + m.project); port = m.on ? { address: 'rfc2217://127.0.0.1:8090', used: false, upload: '' } : null; return answer(port || { ok: true }); }
        if (m.action === 'ide') { if (m.do) there = m.do === 'add'; return answer({ there, folder: '~/Documents/Arduino/hardware/tuts-esp32-simulator', trouble: '' }); }
        return get(url, options);
      };
      window.EventSource = class extends Events { set onmessage(f) { hand = f; super.onmessage = m => { const e = JSON.parse(m.data); if (e.type === 'state') { last = e; e.port = port; } f({ data: JSON.stringify(e) }); }; } };
      window.tell = (more, status = 'running') => { port = { ...port, ...more }; hand({ data: JSON.stringify({ type: 'status', status }) }); hand({ data: JSON.stringify({ ...last, port }) }); };
    })()`);
    const now = () => page.text('#port-now'), top = () => page.js(`document.querySelector('#port-ide').getBoundingClientRect().top`), focus = () => page.js('document.activeElement.id'), broken = `[...document.querySelectorAll('#hints p')].some(p => p.textContent.includes('did not come to its end'))`;
    await page.width(1280, 720); await page.open('01-blink');
    assert.equal(await page.js(`document.querySelector('#port').hidden`), true, 'the usual way has no port');
    await page.click('.real'); await page.until(`!document.querySelector('#port').hidden`); assert.equal(await page.js(`document.querySelector('#port').ariaLabel`), 'Port of the board: off'); assert.deepEqual(await page.js('asked'), [], 'it is off at first');
    for (const font of Object.keys(fonts)) for (const width of [1024, 1279, 1280, 1366, 1512, 1920]) {
      await write(font); await page.width(width, 720);
      const r = await page.js(`(() => {
        const word = document.querySelector('#status span'), all = {}, save = new Set(), tall = new Set(), at = e => e.getBoundingClientRect(), before = word.textContent;
        for (const t of ['Stopped', 'Building… 100 s', 'Upload…', 'Deep sleep']) { word.textContent = t; all[t] = Math.max(document.documentElement.scrollWidth, ...[...document.querySelectorAll('header > *, header .run > *')].filter(e => e.getClientRects().length).map(e => at(e).right)); save.add(Math.round(at(document.querySelector('#save')).left)); for (const b of ['#save', '#more', '#port']) tall.add(Math.round(at(document.querySelector(b)).height)); }
        word.textContent = before; return { all, save: save.size, tall: [...tall], high: document.querySelector('header').scrollHeight, bar: document.querySelector('header').clientHeight };
      })()`);
      assert.ok(Object.values(r.all).every(x => x <= width) && r.high <= r.bar && r.tall.every(h => h < 45) && (font === 'wide font' || r.save === 1), `the header does not fit, a button has two lines, or something moves, ${font}, ${width}: ${JSON.stringify(r)}`);
      await page.click('#port'); await page.until(`document.querySelector('#port-window').open && !!document.querySelector('#port-ide').textContent`);
      assert.ok(await page.js(`(() => { const r = document.querySelector('#port-window').getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()`), `the window does not fit, ${font}, ${width}`);
      await page.key('Escape'); await page.until(`!document.querySelector('#port-window').open`);
    }
    await write('own font'); await page.width(1512, 787);
    await page.click('#port'); await page.until(`document.querySelector('#port-window').open`); assert.equal(await focus(), 'port-on'); assert.match(await now(), /^Off\./);
    await page.key(' '); await page.until(`document.querySelector('#port-on').checked && document.querySelector('#port-address').value === 'rfc2217://127.0.0.1:8090'`); assert.deepEqual(await page.js('asked'), ['true examples/01-blink']); assert.equal(await focus(), 'port-on', 'the keyboard keeps its place');
    const place = await top(); await page.click('#port-ide'); await page.until(`!document.querySelector('#port-steps').hidden && document.querySelector('#port-ide').textContent.startsWith('Remove')`); assert.ok(Math.abs(await top() - place) < 2, 'the button stays where it is');
    await page.key('Escape'); await page.until(`!document.querySelector('#port-window').open`); assert.equal(await page.js(`document.querySelector('#port').ariaLabel`), 'Port of the board: on');
    const status = () => page.text('#status');
    await page.js(`tell({ used: true, upload: 'runs' })`); assert.equal(await status(), 'Upload…'); assert.match(await now(), /uploads a sketch/);
    await page.js(`tell({ used: false, upload: 'waits' })`); assert.equal(await status(), 'Waiting'); assert.equal(await page.js(broken), true); assert.match(await now(), /EN on the board/);
    await page.js(`tell({ used: true, upload: 'waits' })`); assert.equal(await status(), 'Waiting', 'a Serial Monitor is no upload'); await page.js(`tell({ upload: '' })`); assert.equal(await status(), 'Running'); assert.equal(await page.js(broken), false, 'the hint goes away'); await page.js(`tell({ used: false }, 'stopped')`);
    await page.click('#project'); await page.click('[data-open="examples/02-button"]'); await page.until(`asked.at(-1) === 'true examples/02-button'`);
    await page.open('01-blink'); await page.click('.real'); await page.until(`asked.at(-1) === 'true examples/01-blink'`);   // the window was loaded again: its port goes on by itself
    await page.click('.quick'); await page.until(`document.querySelector('#port').hidden && asked.at(-1) === 'false examples/01-blink' && sessionStorage.getItem('port') === null`);
    await end(); await page.open('01-blink');
  });

  await t.test('a page watches the board of an AI agent, uses it, and sees when the agent changes the project', async () => {
    const tool = (name, args) => page.js(`fetch('/mcp', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: ${JSON.stringify(name)}, arguments: ${JSON.stringify(args)} } }) }).then(r => r.json()).then(r => r.result.structuredContent)`);
    await tool('write_project', { project: 'of-an-agent', copy_from: 'examples/02-button' });
    const started = await tool('start_board', { project: 'of-an-agent' }), query = new URL(started.watch).search, lines = JSON.stringify(started.serial.trim().split('\n').pop());
    await page.go((await page.js('location.origin')) + '/' + query); await page.until(`document.querySelector('#status')?.className === 'running' && document.querySelector('#log').textContent.includes(${lines})`);
    await page.press('[data-part=button1] [data-hold]'); await page.until(`+document.querySelector('[data-part=led1] [data-id=glow]').style.opacity > 0.2`);
    assert.equal((await tool('read_board', {})).parts.button1.pressed, true); await page.release('[data-part=button1] [data-hold]');
    await tool('run_steps', { steps: [{ set: 'button1.pressed', to: true }, { part: 'led1.light', above: 0.5 }] }); await page.until(`+document.querySelector('[data-part=led1] [data-id=glow]').style.opacity > 0.2`);
    await tool('write_project', { project: 'of-an-agent', files: [{ name: 'sketch.ino', text: 'void setup() { Serial.begin(115200); Serial.println("New version"); }\nvoid loop() { delay(10); }\n' }], circuit: { parts: [{ id: 'relay1', type: 'relay' }], wires: [] } });
    await tool('start_board', { project: 'of-an-agent' }); await page.until(`document.querySelector('#log').textContent.includes('New version') && !!document.querySelector('[data-part=relay1]') && document.querySelector('#text').value.includes('New version')`);
    await tool('stop_board', {}); await page.until(`document.querySelector('#status').className === 'stopped'`);
  });

  await t.test('a part and the power can break on purpose, and another project starts without faults', async () => {
    const choose = (what, how) => page.js(`(() => { const s = document.querySelector('[data-fault="${what}"]'); s.value = '${how}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`), says = text => page.until(`document.querySelector('#log').textContent.includes('${text}')`, 20000);
    await page.open('29-gas-alarm'); await page.click('#run'); await says('The light is on');
    await page.click('[data-part=light1] .frame, [data-part=light1] text'); await choose('light1', 'silent'); await page.until(`document.querySelector('[data-part=light1]').classList.contains('broken') && document.querySelector('[data-note=light1]').textContent.includes('no answer')`);
    await choose('light1', ''); await page.until(`!document.querySelector('.broken') && !document.querySelector('[data-note=light1]').textContent`);
    await page.click('[data-part=board] .board-name'); await box('Faults'); await page.click('[data-dip]'); await says('the voltage was too low');
    await choose('power', 'low'); assert.ok(await page.js(`document.querySelector('#box-Faults').classList.contains('broken')`), 'a point at the box'); await choose('wifi', 'slow'); await page.until(`document.querySelector('[data-fault=power]').value === 'low' && document.querySelector('[data-part=board]').isConnected`);
    await page.open('29-gas-alarm'); await page.click('[data-part=board] .board-name'); assert.equal(await page.js(`document.querySelector('[data-fault=power]').value`), '');
  });

  await t.test('a missing library: its button is there, and an unknown header can be searched', async () => {
    await page.open('01-blink'); await page.js(`(() => { const t = document.querySelector('#text'); t.value = '#include <U8g2lib.h>\\n#include <Nobody_has_this.h>\\nvoid setup() {}\\nvoid loop() {}\\n'; t.dispatchEvent(new Event('input')); })()`);
    await page.click('#run'); await page.until(`document.querySelector('#problems [data-header="Nobody_has_this.h"]')`, 60000);
    assert.ok(await page.js(`!!document.querySelector('#problems [data-library="U8g2"]')`));
  });

  assert.deepEqual(page.errors, []);
});
after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
