// The page in a real Chrome, with a real mouse. Skipped where Chrome is not installed.
// Chrome is in another place? Put the full path of the program into the environment variable CHROME.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { serve } from '../server/http.mjs';

const program = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'].find(p => p && existsSync(p));
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Starts the simulator and an empty Chrome, and returns the few things that the tests need. */
async function browser(t) {
  const server = await serve(0), profile = mkdtempSync(join(tmpdir(), 'simulator-'));
  const chrome = spawn(program, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
  const over = new Promise(r => chrome.once('exit', r));
  t.after(async () => { chrome.kill(); await over; server.close(); server.closeAllConnections(); rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  const port = await new Promise((ok, no) => {
    let text = '';
    chrome.once('error', no); over.then(() => no(new Error(`Chrome did not start: ${text.slice(-400)}`)));
    chrome.stderr.on('data', d => { text += d; const m = /127\.0\.0\.1:(\d+)/.exec(text); if (m) ok(m[1]); });
  });
  const tab = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json(), socket = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise(r => { socket.onopen = r; });
  const waiting = new Map(), errors = [];
  socket.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) { waiting.get(d.id)(d.result); waiting.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  };
  let id = 0;
  const send = (method, params = {}) => new Promise(ok => { waiting.set(++id, ok); socket.send(JSON.stringify({ id, method, params })); });
  const js = async expression => { const r = await send('Runtime.evaluate', { expression, returnByValue: true }); assert.ok(!r.exceptionDetails, r.exceptionDetails?.exception?.description); return r.result.value; };
  const until = async (expression, ms = 10000) => { for (const end = Date.now() + ms; !(await js(expression)); await sleep(50)) assert.ok(Date.now() < end, `waited too long for ${expression}`); };
  const at = async where => (typeof where === 'string' ? js(`(() => { const r = document.querySelector(${JSON.stringify(where)}).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`) : where);
  const mouse = (type, p, clickCount = 1) => send('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount });
  await send('Runtime.enable'); await send('Page.enable');
  return {
    js, at, until, errors,
    width: (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false }),
    async open(example) { await send('Page.navigate', { url: `http://127.0.0.1:${server.address().port}/?example=${example}` }); await until(`location.search.includes('${example}') && !!document.querySelector('[data-part]:not([data-part=board])')`); },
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
}

test('the page in Chrome', { skip: program ? false : 'Chrome was not found', timeout: 180000 }, async t => {
  const page = await browser(t);

  await t.test('the row above the circuit fits into every window from 1280 to 1920', async () => {
    await page.open('09-watering');
    const inside = async what => { const r = await page.js(`(() => { const last = Math.max(...[...document.querySelectorAll('#tools *')].map(e => e.getBoundingClientRect().right)); return { last, page: document.documentElement.scrollWidth, window: innerWidth }; })()`); assert.ok(r.last <= r.window && r.page <= r.window, `${what}: ${JSON.stringify(r)}`); };
    for (const width of [1280, 1366, 1440, 1512, 1600, 1728, 1920]) {
      await page.width(width, 787);
      await page.js(`document.querySelector('#wifi-now').textContent = 'network not found'`); await inside(`long Wi-Fi state, ${width}`);
      await page.click('[data-part^=soil] text'); await page.until(`document.querySelector('#inspector').textContent.includes('Volts when dry')`); await inside(`settings of the soil sensor, ${width}`);
      await page.click({ x: width - 20, y: 560 });
    }
  });

  await t.test('pulling a wire or a part works, and marks no text', async () => {
    await page.width(1512, 787); await page.open('01-blink');
    const wires = () => page.js(`document.querySelectorAll('#layer-wires [data-wire]').length`), before = await wires();
    assert.equal(await page.pull('[data-pin="board.D4"]', '[data-pin="r1.a"]'), '', 'a wire marks text');
    assert.ok(await wires() > before, 'the wire is there');
    await page.click('#add'); await page.click('[data-type=led]');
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

  assert.deepEqual(page.errors, []);
});
