// A small MQTT broker for tests: { "answers": { "broker.example.com:1883": { "mqtt": true } } } in a test.json. It runs on this computer, so a test
// needs no internet, and no stranger sees the messages. MQTT 3.1.1 without encryption. QoS 2 is not there.
import { createServer } from 'node:net';

const text = s => { const b = Buffer.from(s); return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]); };
function packet(first, ...parts) {
  const body = Buffer.concat(parts.map(p => Buffer.from(p))), size = [];
  let n = body.length;
  do { size.push(n % 128 | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while (n);
  return Buffer.concat([Buffer.from([first, ...size]), body]);
}
/** "house/+/lamp" and "house/#" */
export function fits(filter, topic) {
  const f = filter.split('/'), t = topic.split('/');
  if (topic[0] === '$' && !f[0].startsWith('$')) return false;
  for (let i = 0; i < f.length; i++) { if (f[i] === '#') return true; if (i >= t.length || f[i] !== '+' && f[i] !== t[i]) return false; }
  return f.length === t.length;
}

/** messages: everything that came, { topic, text, retain }. publish(topic, text): the test says something. last wills are sent when a connection breaks. */
export async function openBroker() {
  const clients = new Set(), kept = new Map(), messages = [];
  const give = (c, topic, data, retain = false) => c.socket.write(packet(0x30 | (retain ? 1 : 0), text(topic), data));
  function bring(topic, data, retain) {
    if (retain) { if (data.length) kept.set(topic, data); else kept.delete(topic); }
    for (const c of clients) if ([...c.wants].some(f => fits(f, topic))) give(c, topic, data);
  }
  const server = createServer(socket => {
    const c = { socket, wants: new Set(), will: null };
    let rest = Buffer.alloc(0);
    socket.setNoDelay(true); socket.on('error', () => {});
    socket.on('close', () => { clients.delete(c); if (c.will) { messages.push({ topic: c.will[0], text: c.will[1].toString(), retain: c.will[2] }); bring(...c.will); } });
    socket.on('data', d => {
      rest = Buffer.concat([rest, d]);
      for (;;) {
        let size = 0, at = 1, more = 128;
        for (let k = 0; more & 128; k++) { if (at >= rest.length) return; if (k > 3) return socket.destroy(); more = rest[at++]; size += (more & 127) * 128 ** k; }
        if (rest.length < at + size) return;
        const first = rest[0], b = rest.subarray(at, at + size); rest = rest.subarray(at + size);
        try { one(first, b); } catch { return socket.destroy(); }
      }
    });
    function one(first, b) {
      let i = 0;
      const field = () => { const n = b.readUInt16BE(i), v = b.subarray(i + 2, i + 2 + n); if (v.length < n) throw new Error('short'); i += 2 + n; return v; }, kind = first >> 4;
      if (kind !== 1 && !clients.has(c)) throw new Error('CONNECT comes first');
      if (kind === 1) {
        field(); const flags = b[i + 1]; i += 4; field();   // the name of the protocol, flags, how often it says hello, the name of the client
        if (flags & 4) { const topic = field().toString(); c.will = [topic, Buffer.from(field()), !!(flags & 32)]; }
        clients.add(c); socket.write(Buffer.from([0x20, 2, 0, 0]));
      } else if (kind === 3) {
        const topic = field().toString(), qos = first >> 1 & 3, id = qos ? b.subarray(i, i += 2) : null, data = Buffer.from(b.subarray(i));
        if (id) socket.write(Buffer.concat([Buffer.from([0x40, 2]), id]));
        messages.push({ topic, text: data.toString(), retain: !!(first & 1) }); bring(topic, data, !!(first & 1));
      } else if (kind === 8) {
        const id = b.subarray(0, 2), fresh = []; i = 2;
        while (i < b.length) { const f = field().toString(); i++; c.wants.add(f); fresh.push(f); }
        socket.write(packet(0x90, id, fresh.map(() => 0)));
        for (const [topic, data] of kept) if (fresh.some(f => fits(f, topic))) give(c, topic, data, true);
      } else if (kind === 10) { const id = b.subarray(0, 2); i = 2; while (i < b.length) c.wants.delete(field().toString()); socket.write(Buffer.concat([Buffer.from([0xb0, 2]), id])); }
      else if (kind === 12) socket.write(Buffer.from([0xd0, 0]));
      else if (kind === 14) { c.will = null; socket.end(); }
    }
  }).listen(0, '127.0.0.1');
  await new Promise(ok => server.once('listening', ok));
  return { port: server.address().port, messages, publish: (topic, words, keep = false) => bring(topic, Buffer.from(words), keep), listens: topic => [...clients].some(c => [...c.wants].some(f => fits(f, topic))), close: () => { for (const c of clients) { c.will = null; c.socket.destroy(); } server.close(); } };
}
