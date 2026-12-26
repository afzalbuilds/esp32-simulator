// The page and its small interface. Listens on this computer only, because it compiles and runs programs.
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { extname, join, posix } from 'node:path';
import { root } from './build.mjs';
import { loadSecrets, prepareSecrets } from './secrets.mjs';
import { Session } from './session.mjs';

const types = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8' };
const sessions = new Map();
const cleanName = n => String(n || '').replace(/[^\w-]/g, '').slice(0, 60);
const notCode = new Set(['circuit.json', 'test.json', 'arduino_secrets.h']);

async function list(folder) {
  const out = [];
  for (const e of (await readdir(join(root, folder), { withFileTypes: true }).catch(() => [])).filter(e => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const c = JSON.parse(await readFile(join(root, folder, e.name, 'circuit.json'), 'utf8').catch(() => 'null'));
    if (c) out.push({ name: e.name, title: c.title || e.name, about: c.about || '' });
  }
  return out;
}
export async function open(folder, name) {
  const dir = join(root, folder === 'projects' ? 'projects' : 'examples', cleanName(name)), files = {};
  if (!existsSync(join(dir, 'circuit.json'))) return null;
  for (const f of await readdir(dir)) if (/\.(ino|h|hpp|cpp|c)$/.test(f) && !notCode.has(f)) files[f] = await readFile(join(dir, f), 'utf8');
  return { name: cleanName(name), folder, files, circuit: JSON.parse(await readFile(join(dir, 'circuit.json'), 'utf8')), secrets: (await loadSecrets(cleanName(name))).page };
}
async function save({ name, files, circuit }) {
  name = cleanName(name);
  if (!name) throw new Error('Give the project a name with letters or numbers.');
  const dir = join(root, 'projects', name);
  await mkdir(dir, { recursive: true });
  for (const [f, text] of Object.entries(files)) if (/^[\w-][\w.-]*\.(ino|h|hpp|cpp|c)$/.test(f) && !notCode.has(f)) await writeFile(join(dir, f), String(text));
  await writeFile(join(dir, 'circuit.json'), `${JSON.stringify(circuit, null, 2)}\n`);
  return { name };
}

function session(id, project) {
  id = String(id || '').replace(/[^\w-]/g, '').slice(0, 40);
  if (!id) throw new Error('No session.');
  let s = sessions.get(id);
  if (!s) { s = new Session(id, cleanName(project)); s.listeners_ = 0; sessions.set(id, s); }
  return s;
}
const actions = {
  circuit: (s, m) => s.setCircuit(m.circuit),
  run: (s, m) => { s.project = cleanName(m.project) || 'sketch'; s.setCircuit(m.circuit); s.run(m.files).catch(e => { s.hint(`The simulator had a problem: ${e.message}`); s.setStatus('error'); }); },
  stop: s => s.stop(), restart: s => s.restart(), erase: s => s.eraseFlash(),
  input: (s, m) => s.setInput(m.part, m.key, m.value), pulse: (s, m) => s.pulse(m.part, m.key),
  router: (s, m) => s.setRouter(m.change || {}), serial: (s, m) => s.serialIn(String(m.text)), baud: (s, m) => s.setBaud(m.baud),
  save: (s, m) => save(m)
};

export async function serve(port) {
  await prepareSecrets();
  const server = createServer(async (req, res) => {
    const reply = (code, body, type = types['.json']) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'" }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
    try {
      const here = [`127.0.0.1:${server.address().port}`, `localhost:${server.address().port}`];
      if (!here.includes(req.headers.host) || (req.headers.origin && !here.some(h => req.headers.origin === `http://${h}`))) return reply(403, { error: 'Only pages of this simulator may do this.' });
      const url = new URL(req.url, `http://${req.headers.host}`), q = url.searchParams;
      if (req.method === 'POST' && url.pathname === '/api/do') {
        if (!String(req.headers['content-type']).startsWith('application/json')) return reply(415, { error: 'JSON only' });
        let body = '';
        for await (const c of req) { body += c; if (body.length > 4e6) return reply(413, { error: 'Too big' }); }
        const m = JSON.parse(body), action = Object.hasOwn(actions, m.action) && actions[m.action];
        if (!action) return reply(400, { error: 'Unknown action' });
        return reply(200, await action(session(m.session, m.project), m) || { ok: true });
      }
      if (req.method !== 'GET') return reply(405, { error: 'Not allowed' });
      if (url.pathname === '/api/list') return reply(200, { examples: await list('examples'), projects: await list('projects') });
      if (url.pathname === '/api/open') { const p = await open(q.get('folder'), q.get('name')); return p ? reply(200, p) : reply(404, { error: 'This project does not exist.' }); }
      if (url.pathname === '/api/events') {
        const s = session(q.get('session'), q.get('project'));
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
        const send = e => res.write(`data: ${JSON.stringify(e)}\n\n`);
        s.on('event', send); s.listeners_++; clearTimeout(s.goodbye);
        send({ type: 'state', ...s.state() });
        req.on('close', () => { s.off('event', send); if (--s.listeners_ === 0) s.goodbye = setTimeout(() => { s.close(); sessions.delete(s.id); }, 8000); });   // the window was closed
        return;
      }
      const path = posix.normalize(url.pathname === '/' ? '/web/index.html' : url.pathname);
      if (!/^\/(web|parts)\/[\w./-]+$/.test(path) || path.includes('..')) return reply(404, { error: 'Not found' });
      reply(200, await readFile(join(root, path)), types[extname(path)] || 'application/octet-stream');
    } catch (e) { if (!res.headersSent) reply(e.code === 'ENOENT' ? 404 : 400, { error: e.code === 'ENOENT' ? 'Not found' : e.message }); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  const quit = () => { for (const s of sessions.values()) s.close(); process.exit(0); };
  process.on('SIGINT', quit); process.on('SIGTERM', quit);
  return server;
}
