// The page and its small interface. Listens on this computer only, because it compiles and runs programs.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join, posix } from 'node:path';
import { boardIn, noPort, onlyReal, sameBoard } from '../parts/boards/index.mjs';
import { cache, home, root } from './build.mjs';
import { deleteFile, getFile, listFiles, putFile, walk } from './files.mjs';
import { install, installed, remove, search } from './libraries.mjs';
import * as ota from './ota.mjs';
import { pictureOf } from './pictures.mjs';
import * as real from './real/install.mjs';
import * as platform from './real/platform.mjs';
import { loadSecrets, prepareSecrets } from './secrets.mjs';
import { Session } from './session.mjs';
import { readZip, writeZip } from './zip.mjs';

const types = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2' };
const sessions = new Map();
export const cleanName = n => String(n || '').replace(/[^\w-]/g, '').slice(0, 60);
const notCode = new Set(['circuit.json', 'test.json', 'arduino_secrets.h']);
export const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
/** In a container the server must listen to the outside of the container. The owner of the computer decides who gets there, see docs/DOCKER.md. */
export const host = process.env.SIMULATOR_HOST || '127.0.0.1';
const alsoAllowed = (process.env.SIMULATOR_NAMES || '').split(/[\s,]+/).filter(Boolean);

export const base = folder => join(folder === 'projects' ? home : root, folder === 'projects' ? 'projects' : 'examples');
/** The topics of the gallery and their examples: { topic: [folder, …] }. */
const topics = async () => JSON.parse(await readFile(join(root, 'examples', 'topics.json'), 'utf8').catch(() => '{}'));
export async function list(folder) {
  const out = [], all = folder === 'examples' ? Object.entries(await topics()) : [];
  for (const e of (await readdir(base(folder), { withFileTypes: true }).catch(() => [])).filter(e => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))) {
    const c = JSON.parse(await readFile(join(base(folder), e.name, 'circuit.json'), 'utf8').catch(() => 'null'));
    const topic = all.find(([, names]) => names.includes(e.name))?.[0], model = c?.parts?.find?.(p => p?.type === 'board')?.props?.model;
    if (c) out.push({ name: e.name, title: c.title || e.name, about: c.about || '', ...(topic ? { topic } : {}), ...(model ? { board: model } : {}), ...(existsSync(join(base(folder), e.name, 'guide.md')) ? { guide: true } : {}) });
  }
  return out;
}
export async function open(folder, name, dir = join(base(folder), cleanName(name))) {
  const files = {};
  if (!existsSync(join(dir, 'circuit.json'))) return null;
  for (const f of await readdir(dir)) if (/\.(ino|h|hpp|cpp|c)$/.test(f) && !notCode.has(f)) files[f] = await readFile(join(dir, f), 'utf8');
  const guide = await readFile(join(dir, 'guide.md'), 'utf8').catch(() => '');   // the explanation of a complete project, for the tab Guide
  return { name: cleanName(name), folder, files, ...(guide ? { guide } : {}), circuit: JSON.parse(await readFile(join(dir, 'circuit.json'), 'utf8')), secrets: (await loadSecrets(cleanName(name))).page };
}
export const isCode = f => /^[\w-][\w.-]*\.(ino|h|hpp|cpp|c)$/.test(f) && !notCode.has(f);
export async function save({ name, files, circuit, from }) {
  name = cleanName(name);
  if (!name) throw new Error('Give the project a name with letters or numbers.');
  const dir = join(base('projects'), name), old = from && join(base(from.folder), cleanName(from.name));
  await mkdir(dir, { recursive: true });
  for (const [f, text] of Object.entries(files)) if (isCode(f)) await writeFile(join(dir, f), String(text));
  await writeFile(join(dir, 'circuit.json'), `${JSON.stringify(circuit, null, 2)}\n`);
  if (old && old !== dir) for (const f of ['data', 'sd', 'guide.md']) if (existsSync(join(old, f))) await cp(join(old, f), join(dir, f), { recursive: true });   // files for the memory of the board
  return { name };
}
/** The project as a ZIP file. The Arduino IDE can open it, too: there the sketch must have the name of its folder. */
async function pack({ name, files, circuit, folder }) {
  name = cleanName(name) || 'sketch';
  const out = {}, main = Object.keys(files).find(f => f.endsWith('.ino')), dir = join(base(folder), name);
  for (const [f, text] of Object.entries(files)) if (isCode(f)) out[`${name}/${f === main ? `${name}.ino` : f}`] = String(text);
  if (/\bSECRET_\w/.test(Object.values(files).join())) out[`${name}/arduino_secrets.h`] = await readFile(join(root, 'secrets.example.h'));   // the empty form, never the keys
  out[`${name}/circuit.json`] = `${JSON.stringify(circuit, null, 2)}\n`;
  if (existsSync(join(dir, 'guide.md'))) out[`${name}/guide.md`] = await readFile(join(dir, 'guide.md'));
  for (const f of ['data', 'sd']) for (const x of await walk(join(dir, f))) out[`${name}/${f}${x.path}`] = await readFile(join(dir, f, ...x.path.split('/')));
  return writeZip(out);
}
/** Builds a sketch and returns it as a .bin file, for an upload over Wi-Fi. The boards of the windows do not notice it. { image } or { errors }
 *  signal: nobody waits for it any more.
 *  air: for an update over Wi-Fi, see image() in session.mjs. One after the other: each one has its folder for itself, and the folder goes away at the end. */
let lastProgram = Promise.resolve();
export const programOf = (what, signal) => lastProgram = lastProgram.catch(() => {}).then(() => makeProgram(what, signal));
async function makeProgram({ name, files, circuit, real: chip, air }, signal) {
  if (signal?.aborted) return { errors: [] };   // the window was closed in the meantime
  const s = new Session(`program-${name}`, `program-${name}`);
  s.keys = name; s.real = !!chip; s.setCircuit(circuit);
  signal?.addEventListener('abort', () => s.stop(), { once: true });
  try { const r = await s.run(files, { start: false }); return r.ok ? { image: await s.image(air) } : { errors: r.errors || [] }; } finally { await s.close(); }
}
/** Opens a ZIP file of this program, a ZIP file of an Arduino sketch, or a single .ino file. */
async function unpack(file, data) {
  let all = /\.ino$/i.test(file) ? [{ name: 'sketch.ino', data: () => data }] : readZip(data, { most: 2000, size: 40e6 });
  const main = all.filter(f => f.name.endsWith('.ino') && !f.name.startsWith('__MACOSX')).sort((a, b) => a.name.split('/').length - b.name.split('/').length)[0];
  if (!main) throw new Error('There is no .ino file in this ZIP file.');
  const top = main.name.slice(0, main.name.lastIndexOf('/') + 1), files = {}, extra = {};
  let circuit = null;
  all = all.filter(f => f.name.startsWith(top)).map(f => ({ ...f, name: f.name.slice(top.length) }));
  for (const f of all) {
    if (f.name === 'circuit.json') circuit = JSON.parse(f.data().toString('utf8'));
    else if (isCode(f.name)) files[top + f.name === main.name ? 'sketch.ino' : f.name] = f.data().toString('utf8').replace(/^\uFEFF/, '');
    else if (f.name === 'guide.md') extra[f.name] = f.data();
    else if (/^(data|sd)\/./.test(f.name) && f.name.split('/').every(p => /^[^\\:*?"<>|]+$/.test(p) && !/^\.+$/.test(p))) extra[f.name] = f.data();
  }
  const wanted = cleanName((top ? basename(top) : basename(file, extname(file))).replace(/\s+/g, '-')) || 'project';
  let name = wanted;
  for (let n = 2; existsSync(join(base('projects'), name)); n++) name = `${wanted}-${n}`;
  if (!Array.isArray(circuit?.parts) || !Array.isArray(circuit?.wires)) circuit = { parts: [{ id: 'board', type: 'board', x: 0, y: 0 }], wires: [] };
  await save({ name, files, circuit: { ...circuit, title: name } });
  for (const [f, content] of Object.entries(extra)) { const target = join(base('projects'), name, ...f.split('/')); await mkdir(dirname(target), { recursive: true }); await writeFile(target, content); }
  return { name };
}

function session(id, project) {
  id = String(id || '').replace(/[^\w-]/g, '').slice(0, 40);
  if (!id) throw new Error('No session.');
  let s = sessions.get(id);
  if (!s && id.startsWith('agent-')) throw new Error('This board is not running any more.');
  if (!s) { s = new Session(id, cleanName(project)); s.listeners_ = 0; sessions.set(id, s); }
  return s;
}
/** The board of an AI agent, see agent.mjs. A page can look at it, and it goes on when the page is closed. */
export function share(s, on = true) { if (!on) sessions.delete(s.id); else { s.listeners_ = 0; s.agent = true; sessions.set(s.id, s); } }
/** Stops all boards. The result comes when their programs are gone: Windows deletes no folder that a program still uses. */
export function closeBoards() {
  const all = [...sessions.values()];
  sessions.clear();
  return Promise.all(all.map(s => { clearTimeout(s.goodbye); s.close(); return s.ended; }));
}
const actions = {
  circuit: (s, m) => s.setCircuit(m.circuit),
  run: (s, m) => { s.project = cleanName(m.project) || 'sketch'; s.source = join(base(m.folder), s.project); s.setCircuit(m.circuit); s.real = !!m.real; s.run(m.files).catch(e => { s.hint(`The simulator had a problem: ${e.message}`); s.setStatus('error'); }); },
  stop: s => s.stop(), restart: s => s.restart(), erase: s => s.eraseFlash(),
  input: (s, m) => s.setInput(m.part, m.key, m.value), pulse: (s, m) => s.pulse(m.part, m.key),
  router: (s, m) => s.setRouter(m.change || {}), fault: async (s, m) => { if (m.how) await s.faults.break(m.what, m.how); else if (m.what === 'all') s.faults.repair(); else s.faults.end(m.what); }, serial: (s, m) => s.serialIn(String(m.text)), baud: (s, m) => s.setBaud(m.baud),
  phone: (s, m) => s.phone.do(m), computer: (s, m) => s.computer.do(m), save: (s, m) => save(m),
  deleteProject: async (s, m) => { const name = cleanName(m.name); if (!name) throw new Error('Which project?'); s.stop(); await rm(join(base('projects'), name), { recursive: true, force: true }); },
  deleteFile: async (s, m) => { await settled(m.session); await deleteFile(memory(m.session, cleanName(m.project) || 'sketch'), m.place, m.path); told(m.session, m.place); },
  install: async (s, m) => ({ done: await install(m.name, text => s.say('library', { text })) }), remove: (s, m) => remove(m.name),
  /** Boards whose sketch waits for a new one over Wi-Fi (ArduinoOTA), in all windows. own: the board of this window. */
  waiting: s => ({ boards: ota.waiting().map(({ board, ...o }) => ({ ...o, own: board === s })) }),
  async sendSketch(s, m) {
    const to = ota.waiting().find(o => o.ip === m.ip);
    if (!to) throw new Error('This board does not wait for a sketch any more.');
    const wanted = boardIn(m.circuit), has = to.board.circuit.model;
    if (!sameBoard(wanted, has)) throw new Error(`This sketch is for the ${wanted.name}, but ${to.host}.local is the ${has.name}. Choose the same board here, then the sketch fits.`);
    const r = await programOf({ name: m.name, files: m.files, circuit: m.circuit, real: !!to.board.job, air: true });
    if (!r.image) return { errors: r.errors };
    await ota.send(to, r.image, m.password);
    return { ok: true };
  },
  /** Real hardware mode: the port of the board, for upload programs. */
  port: async (s, m) => {
    if (!m.on) return s.closePort();
    if (host !== '127.0.0.1') throw new Error('The simulator runs in a container, and there the board has no port: other programs on your computer could not reach it.');
    if (noPort(s.circuit.model)) throw new Error(noPort(s.circuit.model));
    s.real = true;
    await platform.refresh();
    if (!s.child && s.status !== 'building') { const name = cleanName(m.project) || s.project; s.open(name, join(base(m.folder), name)); }
    return (await s.openPort()).state;
  },
  /** The small board package for the Arduino IDE. It gets into the folder of the user only here, after a click. */
  ide: (s, m) => (m.do === 'add' ? platform.add : m.do === 'remove' ? platform.remove : platform.state)(s.circuit.model),
  /** Real hardware mode: what is there for this chip, and what is missing. The download starts only here, after a click. */
  real: async (s, m) => { const chip = real.known.includes(m.chip) ? m.chip : undefined; if (m.do === 'install') real.install(chip).catch(() => {}); if (m.do === 'stop') real.stop(); return real.state(chip); }
};
real.installer.on('news', async chip => { const now = await real.state(chip); for (const s of sessions.values()) s.say('real', now); });

const project = q => cleanName(q.get('project')) || 'sketch';
/** The folder with the files of the board in this window. */
const memory = (id, name) => { const s = sessions.get(String(id)); return s?.store && s.project === name ? s.store : name; };
/** A moment after Stop, the files that the sketch wrote last are in the folder, too. Before that, nobody should change them. */
const settled = id => { const s = sessions.get(String(id)); return s && !s.child ? s.ended : null; };
/** Somebody changed a file in the tab Files. In real hardware mode the files are in the flash memory of the chip, so a board that runs does not see it yet. */
function told(id, place) {
  const s = sessions.get(String(id));
  if (s?.job && s.child && !onlyReal(s.circuit.model)) s.hint(place === 'ffat' ? 'In real hardware mode, the tab Files cannot change the files in FFat. With LittleFS it works.' : 'The board runs, so it gets the change in the tab Files at its next start. Press EN on the board.');
}
/**
 * Every window has a folder for its program. The folders of windows that did not end in the usual way are deleted after some days. So are the answers of the compiler about the headers, when no
 * build needed them in that time: after every change of a library there are new ones. And what a compiler left behind that was ended in the middle.
 */
export async function tidy(now = Date.now()) {
  for (const [folder, which] of [['sketches', /./], ['headers', /./], ['obj', /\.part$/]]) for (const name of await readdir(join(cache, folder)).catch(() => [])) {
    if (!which.test(name)) continue;
    const at = join(cache, folder, name), about = await stat(at).catch(() => null);
    if (about && now - about.mtimeMs > 7 * 86400000) await rm(at, { recursive: true, force: true }).catch(() => {});
  }
}
/** Other web pages must not reach this program. A browser says in "Origin" which page asks, and in "Host" which address it uses. In a container the port outside can be another one. */
export function allowed(req, port, inside = host !== '127.0.0.1') {
  const name = String(req.headers.host || ''), [, only, , at] = /^(\[[\da-f:.]+\]|[^:]+)(:(\d+))?$/i.exec(name) || [];
  if (!only || !(['127.0.0.1', 'localhost', '[::1]'].includes(only) ? inside || +(at || 80) === port : alsoAllowed.includes(only))) return false;
  return !req.headers.origin || req.headers.origin === `http://${name}` || (alsoAllowed.includes(only) && req.headers.origin === `https://${name}`);
}

export async function serve(port) {
  await prepareSecrets();
  for (const place of ['projects', 'libraries']) await mkdir(join(home, place), { recursive: true });   // so that people find them, see docs/DOCKER.md
  const server = createServer(async (req, res) => {
    const pages = `frame-src http://${String(req.headers.host || 'localhost').replace(/:\d+$/, '').replace(/[^\w.-]/g, '') || 'localhost'}:*`;   // the browser of the phone shows pages of the board
    const reply = (code, body, type = types['.json'], more = {}) => { res.writeHead(code, { ...more, 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; " + pages }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
    try {
      if (!allowed(req, server.address().port)) return reply(403, { error: 'Only pages of this simulator may do this. Open it with the address http://localhost, and see docs/DOCKER.md.' });
      const url = new URL(req.url, `http://${req.headers.host}`), q = url.searchParams;
      if (url.pathname === '/mcp') return await (await import('./mcp.mjs')).overHttp(req, res);   // for AI agents, see docs/MCP.md
      if (req.method === 'POST' && url.pathname === '/api/do') {
        if (!String(req.headers['content-type']).startsWith('application/json')) return reply(415, { error: 'JSON only' });
        let body = '';
        for await (const c of req) { body += c; if (body.length > 4e6) return reply(413, { error: 'Too big' }); }
        const m = JSON.parse(body), action = Object.hasOwn(actions, m.action) && actions[m.action];
        if (!action) return reply(400, { error: 'Unknown action' });
        return reply(200, await action(session(m.session, m.project), m) || { ok: true });
      }
      if (req.method === 'POST' && ['/api/file', '/api/import', '/api/export', '/api/program'].includes(url.pathname)) {
        const parts = [];
        let size = 0;
        for await (const c of req) { parts.push(c); size += c.length; if (size > 30e6) return reply(413, { error: 'This file is too big.' }); }
        const data = Buffer.concat(parts);
        if (url.pathname === '/api/import') return reply(200, await unpack(q.get('name') || 'project.zip', data));
        if (url.pathname === '/api/export') return reply(200, await pack(JSON.parse(data)), 'application/zip');
        if (url.pathname === '/api/program') { const gone = new AbortController(); res.on('close', () => gone.abort()); const r = await programOf(JSON.parse(data), gone.signal); return r.image ? reply(200, r.image, 'application/octet-stream') : reply(400, { error: 'The sketch has an error.', errors: r.errors }); }
        await settled(q.get('session'));
        await putFile(memory(q.get('session'), project(q)), q.get('place'), q.get('path'), data);
        told(q.get('session'), q.get('place'));
        return reply(200, { ok: true });
      }
      if (req.method !== 'GET') return reply(405, { error: 'Not allowed' });
      if (url.pathname === '/api/health') return reply(200, { ok: true, version });
      if (url.pathname === '/api/libraries') return reply(200, q.get('search') ? await search(q.get('search')) : await installed());
      if (['/api/files', '/api/file'].includes(url.pathname)) await settled(q.get('session'));
      if (url.pathname === '/api/files') return reply(200, await listFiles(memory(q.get('session'), project(q))));
      if (url.pathname === '/api/file') {   // the keys are not in it, also when the sketch wrote them into a file
        const data = (await loadSecrets(project(q))).cover(await getFile(memory(q.get('session'), project(q)), q.get('place'), q.get('path')));
        return reply(200, data, 'application/octet-stream', { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(basename(q.get('path')))}` });
      }
      if (url.pathname === '/api/list') return reply(200, { topics: Object.keys(await topics()), examples: await list('examples'), projects: await list('projects') });
      if (url.pathname === '/api/picture') { const name = cleanName(q.get('name')); return reply(200, pictureOf(q.has('part') ? { part: q.get('part') } : q.has('board') ? { board: q.get('board') } : JSON.parse(await readFile(join(base(q.get('folder')), name, 'circuit.json'), 'utf8'))), types['.svg']); }
      if (url.pathname === '/api/open') { const p = await open(q.get('folder'), q.get('name')); return p ? reply(200, p) : reply(404, { error: 'This project does not exist.' }); }
      if (url.pathname === '/api/events') {
        const s = session(q.get('session'), q.get('project'));
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        const send = e => res.write(`data: ${JSON.stringify(e)}\n\n`);
        s.on('event', send); s.listeners_++; clearTimeout(s.goodbye);
        send({ type: 'state', ...s.state() });
        if (s.agent) { send({ type: 'status', status: s.status }); if (s.log) send({ type: 'serial', text: s.log }); for (const text of s.hints) send({ type: 'hint', text }); }   // this board may run for a while already
        req.on('close', () => { s.off('event', send); if (--s.listeners_ === 0 && !s.agent && sessions.has(s.id)) s.goodbye = setTimeout(() => { s.close(); sessions.delete(s.id); }, 8000); });   // the window was closed
        return;
      }
      const path = posix.normalize(url.pathname === '/' ? '/web/index.html' : url.pathname);
      if (!/^\/(web|parts)\/[\w./-]+$/.test(path) || path.includes('..')) return reply(404, { error: 'Not found' });
      reply(200, await readFile(join(root, path)), types[extname(path)] || 'application/octet-stream');
    } catch (e) { if (!res.headersSent) reply(e.code === 'ENOENT' ? 404 : 400, { error: e.code === 'ENOENT' ? 'Not found' : e.message }); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, host, ok); });
  tidy();
  const quit = () => { if (quit.once) process.exit(0); quit.once = true; setTimeout(() => process.exit(0), 1500); closeBoards().finally(() => process.exit(0)); };
  process.on('SIGINT', quit); process.on('SIGTERM', quit);
  return server;
}
