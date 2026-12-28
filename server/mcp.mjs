// MCP, the Model Context Protocol: it lets AI agents use the tools of agent.mjs. See docs/MCP.md.
// Written from the specification at https://modelcontextprotocol.io. It speaks the version of 2026-07-28, where every request stands alone,
// and the older ones, which begin with "initialize". Two ways lead here: the input and output of a program (stdio), and POST /mcp of the running simulator.
import { StringDecoder } from 'node:string_decoder';
import { Agent, instructions, tools } from './agent.mjs';
import { host, serve, version } from './http.mjs';

const modern = ['2026-07-28'], legacy = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'], P = 'io.modelcontextprotocol/', most = 8e6;
const serverInfo = { name: 'tuts-esp32-simulator', title: 'Tuts ESP32 Simulator', version };
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const oops = (code, message, { status = 200, data } = {}) => Object.assign(new Error(message), { code, status, data });
const failure = (id, e) => ({ jsonrpc: '2.0', ...(id === undefined ? {} : { id }), error: { code: e.code || -32603, message: e.code ? e.message : 'The simulator had a problem.', ...(e.data ? { data: e.data } : {}) } });
const list = Object.entries(tools).map(([name, t]) => ({ name, title: t.title, description: t.about, inputSchema: t.input,
  annotations: { title: t.title, readOnlyHint: !!t.readOnly, ...(t.readOnly ? {} : { destructiveHint: !!t.destructive, idempotentHint: !!t.idempotent }), openWorldHint: !!t.open } }));

/** The result of one request. old: the client began with "initialize". send(message): something on the way to the result. */
async function resultOf({ id, method, params = {} }, agent, { old, signal, send, page }) {
  if (!isObject(params)) throw oops(-32602, '"params" must be an object.');
  const meta = isObject(params._meta) ? params._meta : {}, wanted = meta[`${P}protocolVersion`], token = meta.progressToken;
  if (wanted === undefined) {
    if (method === 'initialize') return { protocolVersion: legacy.includes(params.protocolVersion) ? params.protocolVersion : legacy[0], capabilities: { tools: {} }, serverInfo, instructions };
    if (method === 'ping') return {};
    if (!old) throw oops(-32602, `A request needs "${P}protocolVersion" in "_meta" (${modern}), or the connection must begin with "initialize" (${legacy.join(', ')}).`, { status: 400 });
  } else {
    if (!modern.includes(wanted)) throw oops(-32022, 'Unsupported protocol version', { status: 400, data: { supported: modern, requested: String(wanted) } });
    if (!isObject(meta[`${P}clientCapabilities`])) throw oops(-32602, `"_meta" needs "${P}clientCapabilities".`, { status: 400 });
  }
  const done = (result, more) => wanted === undefined ? result : { resultType: 'complete', ...result, ...more, _meta: { [`${P}serverInfo`]: serverInfo } }, fresh = { ttlMs: 3600000, cacheScope: 'public' };
  if (method === 'server/discover' && wanted) return done({ supportedVersions: modern, capabilities: { tools: {} }, instructions }, fresh);
  if (method === 'tools/list') return done({ tools: list }, fresh);
  if (method === 'tools/call') {
    if (!Object.hasOwn(tools, params.name ?? '')) throw oops(-32602, `Unknown tool: ${params.name}`);
    if (params.arguments !== undefined && !isObject(params.arguments)) throw oops(-32602, '"arguments" must be an object.');
    let n = 0, last = '';
    const say = token === undefined ? undefined : message => { if (message !== last) send({ jsonrpc: '2.0', method: 'notifications/progress', params: { progressToken: token, progress: ++n, message: last = message } }); };
    return done(await agent.call(params.name, params.arguments, { signal, say, page }));
  }
  if (method === 'subscriptions/listen' && wanted) {   // the tools never change, so there is nothing to send. The client may wait all the same
    const mine = { _meta: { [`${P}subscriptionId`]: id } };
    send({ jsonrpc: '2.0', method: 'notifications/subscriptions/acknowledged', params: { ...mine, notifications: {} } });
    if (!signal.aborted) await new Promise(ok => signal.addEventListener('abort', ok, { once: true }));
    return { resultType: 'complete', ...mine };
  }
  throw oops(-32601, `Method not found: ${method}`, { status: wanted === undefined ? 200 : 404 });
}

/** One message. Returns the answer, or null when it needs none. status: of the answer in HTTP. */
async function answer(m, agent, way) {
  if (!isObject(m) || m.jsonrpc !== '2.0') return { status: 400, body: failure(null, oops(-32600, 'This is not a JSON-RPC 2.0 message.')) };
  if (typeof m.method !== 'string') return null;   // an answer to a question that this server never asks
  if (!('id' in m)) { if (m.method === 'notifications/cancelled') way.cancel?.(m.params?.requestId); return null; }
  if (!(typeof m.id === 'string' || Number.isInteger(m.id))) return { status: 400, body: failure(null, oops(-32600, 'The "id" must be a text or a whole number.')) };
  try { return { status: 200, body: { jsonrpc: '2.0', id: m.id, result: await resultOf(m, agent, way) } }; } catch (e) {
    if (!e.code) console.error(e.message);
    return { status: e.status || 500, body: failure(m.id, e) };
  }
}

/** The client started this program and talks with it over its input and output: one JSON message in every line. */
export async function overStdio({ page: wanted = true } = {}) {
  console.log = console.info = console.debug = console.error;   // the output belongs to the protocol
  const agent = new Agent(), running = new Map(), decoder = new StringDecoder('utf8');
  let old = false, web = null, rest = '', skip = false, over = false;
  const send = m => { if (!over) process.stdout.write(`${JSON.stringify(m)}\n`); };
  // The user can look at a board in the browser. In a container this program has no address outside.
  const page = wanted && host === '127.0.0.1' ? () => web ||= serve(0).then(s => `http://127.0.0.1:${s.address().port}`, () => '') : undefined;
  const one = async m => {
    const key = JSON.stringify(m?.id), stop = new AbortController();
    if (m?.method && 'id' in m) running.set(key, stop);
    if (m?.method === 'initialize') old = true;
    const a = await answer(m, agent, { old, signal: stop.signal, send: x => { if (!stop.signal.aborted) send(x); }, page, cancel: id => running.get(JSON.stringify(id))?.abort() });
    if (running.get(key) === stop) running.delete(key);
    return stop.signal.aborted ? null : a?.body;
  };
  const line = async text => {
    if (!text.trim()) return;
    let m;
    try { m = JSON.parse(text); } catch { return send(failure(null, oops(-32700, 'This line is not JSON.'))); }
    if (!Array.isArray(m)) { const a = await one(m); if (a) send(a); return; }
    if (!old || !m.length) return send(failure(null, oops(-32600, 'One message in every line, please.')));
    const all = (await Promise.all(m.map(one))).filter(Boolean);   // versions until 2025-03-26 allow a list
    if (all.length) send(all);
  };
  const quit = async () => {
    if (over) return;
    over = true;
    for (const stop of running.values()) stop.abort();
    await Promise.race([agent.close(), new Promise(r => setTimeout(r, 1500))]);
    process.exit(0);
  };
  process.on('exit', () => agent.close());   // also when something else ends this program
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, quit);
  process.stdout.on('error', quit);
  process.stdin.on('data', d => {
    const lines = (rest + decoder.write(d)).split('\n');
    rest = lines.pop();
    for (const l of lines) { if (skip) skip = false; else line(l); }
    if (rest.length > most) { rest = ''; if (!skip) send(failure(null, oops(-32600, 'This message is too long.'))); skip = true; }
  });
  process.stdin.on('end', quit); process.stdin.on('error', quit);
  return new Promise(() => {});
}

let shared = null;   // all clients that come over HTTP use one agent: the protocol does not say who asks
const unpack = v => { const [, code] = /^=\?base64\?(.*)\?=$/.exec(v ?? '') || []; return code === undefined ? v : Buffer.from(code, 'base64').toString('utf8'); };
/** POST /mcp of the running simulator. http.mjs has looked at "Host" and "Origin" already, so no other web page gets here. */
export async function overHttp(req, res) {
  const stop = new AbortController(), say = (status, body, more = {}) => { if (!res.headersSent) res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...more }); res.end(body ? JSON.stringify(body) : undefined); };
  const refuse = (status, code, message, id = null, data) => say(status, failure(id, oops(code, message, { data })));
  if (req.method !== 'POST') return say(405, failure(null, oops(-32600, 'This address is for MCP clients. It takes only POST. See docs/MCP.md.')), { allow: 'POST' });
  if (!/^application\/json\b/i.test(String(req.headers['content-type']))) return refuse(415, -32600, 'JSON only');
  const parts = [];
  let size = 0, m;
  for await (const c of req) { parts.push(c); size += c.length; if (size > most) return refuse(413, -32600, 'This message is too long.'); }
  try { m = JSON.parse(Buffer.concat(parts)); } catch { return refuse(400, -32700, 'This is not JSON.'); }

  shared ||= new Agent();
  const header = req.headers['mcp-protocol-version'], page = async () => `http://${req.headers.host}`, way = { old: true, signal: stop.signal, send() {}, page };
  res.on('close', () => { if (!res.writableFinished) stop.abort(); });   // the client has gone
  if (Array.isArray(m)) {
    if (!m.length || (header && !['2025-03-26', '2024-11-05'].includes(header))) return refuse(400, -32600, 'One message in every request, please.');
    const all = (await Promise.all(m.map(x => answer(x, shared, way)))).filter(Boolean).map(a => a.body);
    return all.length ? say(200, all) : say(202);
  }
  if (isObject(m) && m.method && 'id' in m) {
    const wanted = m.params?._meta?.[`${P}protocolVersion`], id = typeof m.id === 'string' || Number.isInteger(m.id) ? m.id : null;
    if (wanted !== undefined || modern.includes(header)) {
      way.old = false;
      // The headers repeat what is in the message, and both must say the same.
      const name = unpack(req.headers['mcp-name']), bad = header !== wanted && wanted !== undefined ? ['MCP-Protocol-Version', header, wanted] : req.headers['mcp-method'] !== m.method ? ['Mcp-Method', req.headers['mcp-method'], m.method] : m.method === 'tools/call' && name !== m.params?.name ? ['Mcp-Name', name, m.params?.name] : null;
      if (bad) return refuse(400, -32020, `Header mismatch: ${bad[0]} is ${bad[1] === undefined ? 'missing' : `"${bad[1]}"`}, but the message says "${bad[2]}".`, id);
    } else if (header && !legacy.includes(header)) return refuse(400, -32022, 'Unsupported protocol version', id, { supported: [...modern, ...legacy], requested: header });
    // A stream only when there is something to tell on the way.
    if (/text\/event-stream/.test(String(req.headers.accept)) && (m.params?._meta?.progressToken !== undefined || m.method === 'subscriptions/listen')) {
      const open = () => { if (!res.headersSent) res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-accel-buffering': 'no' }); };
      way.send = x => { if (stop.signal.aborted) return; open(); res.write(`event: message\ndata: ${JSON.stringify(x)}\n\n`); };
      const alive = setInterval(() => { if (res.headersSent) res.write(': still here\n\n'); }, 15000);
      const a = await answer(m, shared, way);
      clearInterval(alive);
      if (stop.signal.aborted) return;
      if (!res.headersSent) return say(a.status, a.body);
      way.send(a.body);
      return res.end();
    }
  }
  const a = await answer(m, shared, way);
  if (stop.signal.aborted) return;
  return a ? say(a.status, a.body) : say(202);
}
