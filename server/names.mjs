// Names in the home network such as "esp32.local" (mDNS), between the boards in all windows. Nothing here goes into the real network.
// A sketch that was compiled for this computer says its names with the line "m", and asks with "Q id mdns". Real firmware sends the real
// messages (RFC 6762). They look like those of the Domain Name System (RFC 1035), so this file can read and write them. The phone
// of the page uses the same functions to ask a DNS server in the sketch, see phone.mjs.
import dns from 'node:dns';

const A = 1, PTR = 12, TXT = 16, SRV = 33, ANY = 255;

// ---------- messages ----------
/** { id, answer, code, questions: [{ name, type }], records: [{ name, type, ttl, data }], probe }, or null when it is broken. */
export function readDns(b) {
  let at = 12;
  const need = n => { if (at + n > b.length) throw new Error('too short'); at += n; return at - n; };
  const nameAt = from => {   // a name can end with "the rest is at place n"
    const words = [];
    for (let hops = 0; ;) {
      if (from >= b.length) throw new Error('too short');
      const n = b[from];
      if (n >= 192) { if (++hops > 20 || from + 1 >= b.length) throw new Error('a circle'); from = (n & 63) << 8 | b[from + 1]; continue; }
      if (!n) return words.join('.');
      if (words.length > 40) throw new Error('too long');
      words.push(b.toString('utf8', from + 1, from + 1 + n)); from += 1 + n;
    }
  };
  const name = () => { const text = nameAt(at); while (b[at] && b[at] < 192) at += 1 + b[at]; need(b[at] ? 2 : 1); return text; };
  try {
    if (b.length < 12) return null;
    const flags = b.readUInt16BE(2), [asked, answers, authority, more] = [4, 6, 8, 10].map(n => b.readUInt16BE(n)), questions = [], records = [];
    for (let i = 0; i < asked; i++) questions.push({ name: name(), type: b.readUInt16BE(need(4)) });
    for (let i = 0; i < answers + authority + more; i++) {
      const r = { name: name(), type: b.readUInt16BE(need(10)) }, n = b.readUInt16BE(at - 2), from = need(n);
      r.ttl = b.readUInt32BE(from - 6);
      if (r.type === A && n === 4) r.data = [...b.subarray(from, at)].join('.');
      else if (r.type === PTR) r.data = nameAt(from);
      else if (r.type === SRV && n > 6) r.data = { port: b.readUInt16BE(from + 4), host: nameAt(from + 6) };
      else if (r.type === TXT) { r.data = []; for (let p = from; p < at && p + 1 + b[p] <= at; p += 1 + b[p]) if (b[p]) { const [, key, value] = /^([^=]*)=?([^]*)$/.exec(b.toString('utf8', p + 1, p + 1 + b[p])); r.data.push([key, value]); } }
      records.push(r);
    }
    return { id: b.readUInt16BE(0), answer: !!(flags & 0x8000), code: flags & 15, questions, records, probe: authority > 0 };
  } catch { return null; }
}
const u16 = n => [n >> 8 & 255, n & 255];
const nameBytes = name => Buffer.concat([...name.split('.').filter(Boolean).map(w => { const t = Buffer.from(w).subarray(0, 63); return Buffer.concat([Buffer.from([t.length]), t]); }), Buffer.from([0])]);
/** alone: these records have only one owner. In mDNS, that is a bit next to the class. */
export function writeDns({ id = 0, answer = false, questions = [], records = [], alone = false }) {
  const record = r => {
    const data = r.type === A ? Buffer.from(r.data.split('.').map(Number)) : r.type === PTR ? nameBytes(r.data) : r.type === SRV ? Buffer.concat([Buffer.from([0, 0, 0, 0, ...u16(r.data.port)]), nameBytes(r.data.host)])
      : Buffer.concat(r.data.length ? r.data.map(([k, v]) => { const t = Buffer.from(v ? `${k}=${v}` : k).subarray(0, 255); return Buffer.concat([Buffer.from([t.length]), t]); }) : [Buffer.from([0])]);
    return Buffer.concat([nameBytes(r.name), Buffer.from([...u16(r.type), alone && r.type !== PTR ? 128 : 0, 1, 0, 0, ...u16(r.ttl ?? 120), ...u16(data.length)]), data]);
  };
  return Buffer.concat([Buffer.from([...u16(id), ...(answer ? [0x84, 0] : [alone ? 0 : 1, 0]), ...u16(questions.length), ...u16(records.length), 0, 0, 0, 0]), ...questions.map(q => Buffer.concat([nameBytes(q.name), Buffer.from([...u16(q.type), 0, 1])])), ...records.map(record)]);
}

// ---------- the boards ----------
// A board is a session. renamed(name): it gets another name. hears(message): a board with real firmware hears this.
// board → { ip, host, services: [{ type: '_http._tcp', name, port, text: [[key, value]] }], records }. ip: its address in the network of the router, or ''
const homes = new Map();
const same = (a, b) => a.toLowerCase() === b.toLowerCase(), bare = name => name.replace(/\.$/, '').replace(/\.local$/i, '');
const homeOf = board => { let h = homes.get(board); if (!h) homes.set(board, h = { ip: '', host: '', services: [], records: new Map() }); return h; };
const near = (a, b) => (a.room || '') === (b.room || '');   // every test has a network of its own, see room in session.mjs
const others = board => [...homes].filter(([b, h]) => b !== board && h.ip && near(b, board));
/** The board starts again, or stops. */
export function forget(board) { if (homes.delete(board)) moved(); }
/** The router gave an address to the board, or the board is not in this network any more. */
export function live(board, ip) { const h = homeOf(board), was = h.ip; h.ip = ip; settle(board); if (ip !== was) moved(); }
/** All other boards in the network: [{ board, ip }]. */
export const network = board => others(board).map(([b, h]) => ({ board: b, ip: h.ip }));
const moved = () => { for (const [b] of homes) b.neighbours?.(network(b).map(n => n.ip)); };
/** The name of the board, for example "esp32", or ''. */
export const nameOf = board => homes.get(board)?.host || '';
export const addressOf = board => homes.get(board)?.ip || '';
/** The sketch says its name and its services: hex words, see runtime/src/sim.h. Without a name it has none any more. */
export function told(board, words) {
  const text = hex => Buffer.from(hex || '', 'hex').toString(), [host, instance, ...services] = words, h = homeOf(board);
  Object.assign(h, { wish: text(host), host: h.wish === text(host) ? h.host : text(host), services: services.map(w => {
    const [type, port, more] = w.split(':'), pairs = text(more).split('\0');
    return { type: text(type), port: +port, name: text(instance), text: Array.from({ length: pairs.length >> 1 }, (_, i) => [pairs[2 * i], pairs[2 * i + 1]]) };
  }) });
  settle(board);
}
const place = ip => ip.split('.').reduce((n, x) => n * 256 + +x, 0), real = h => h.records.size > 0;
/** Two boards have the same name. Not the first one keeps it, but the one with the higher address: so does Espressif's mDNS 1.9.1
 *  (_mdns_check_a_collision in mdns.c). The other one becomes "esp32-2". Real firmware does that itself, when it hears the other one often enough. */
function settle(board) {
  const h = homes.get(board);
  if (!h.ip || !h.host) return;
  for (const [other, o] of others(board)) {
    if (!same(o.host, h.host)) continue;
    const [[loser, l], winner] = place(o.ip) < place(h.ip) ? [[other, o], h] : [[board, h], o];
    if (!real(l)) {
      const taken = new Set(others(loser).map(([, x]) => x.host.toLowerCase()));
      while (taken.has(l.host.toLowerCase())) { const [, start, n] = /^(.*?)(?:-(\d+))?$/.exec(l.host); l.host = `${start}-${+(n || 1) + 1}`; }
      loser.renamed?.(l.host);
    } else if (!real(winner)) for (const ms of [0, 250, 500, 750]) setTimeout(() => { if (homes.get(loser) === l && same(l.host, winner.host)) loser.hears?.(writeDns({ answer: true, alone: true, records: [{ name: `${winner.host}.local`, type: A, data: winner.ip }] })); }, ms).unref();
    if (l === h) return;
  }
}
/** Another board with this name ("esp32", "esp32.local") or this address: { board, ip }, or null. */
export function find(board, name) {
  const [found] = others(board).filter(([, h]) => h.ip === name || h.host && same(h.host, bare(name)) && !/^[\d.]+$/.test(name));
  return found ? { board: found[0], ip: found[1].ip } : null;
}
/** All services of other boards with this type, for example "_http._tcp". */
/** The same from outside: all boards that have a service with this type. */
export const offers = type => [...homes].flatMap(([board, h]) => h.ip && h.host ? h.services.filter(s => same(s.type, type)).map(s => ({ board, host: h.host, ip: h.ip, port: s.port, text: Object.fromEntries(s.text) })) : []);
export const services = (board, type) => others(board).flatMap(([, h]) => h.host ? h.services.filter(s => same(s.type, type)).map(s => ({ ...s, name: s.name || h.host, host: h.host, ip: h.ip })) : []);

// ---------- real firmware ----------
/** The chip sent a message to everybody. Returns the answer of the other boards, or null. */
export async function heard(board, bytes) {
  const m = readDns(bytes), h = homeOf(board);
  if (!m) return null;
  for (const [o, x] of others(board)) if (real(x)) o.hears?.(bytes);   // the other real chips hear it as it is
  if (m.answer) { learn(h, m.records); settle(board); return null; }
  const records = [], add = r => { if (!records.some(o => o.type === r.type && same(o.name, r.name) && JSON.stringify(o.data) === JSON.stringify(r.data))) records.push(r); };
  for (const q of m.questions) {
    const wants = type => q.type === type || q.type === ANY;
    for (const [, o] of others(board)) {
      if (!o.host || real(o) && !m.id) continue;   // a real chip has heard the question, and answers itself. A simple question has a number, and only one answer
      const host = `${o.host}.local`, address = { name: host, type: A, data: o.ip };
      if (wants(A) && same(q.name, host)) add(address);
      for (const s of o.services) {
        const type = `${s.type}.local`, name = `${s.name || o.host}.${type}`, all = [{ name, type: SRV, data: { port: s.port, host } }, { name, type: TXT, data: s.text }];
        if (wants(PTR) && same(q.name, type)) [{ name: type, type: PTR, data: name }, ...all, address].forEach(add);
        else if (same(q.name, name)) all.filter(r => wants(r.type)).forEach(add);
      }
    }
    // A name of the home network that is no board, for example "homeassistant.local": this computer may know it. The usual way finds it, too.
    if (!records.length && q.type === A && !m.probe && m.id) { const ip = await new Promise(ok => dns.lookup(q.name, { family: 4 }, (e, a) => ok(e ? '' : a))); if (ip) add({ name: q.name, type: A, data: ip }); }
  }
  if (!records.length) return null;
  return m.id ? writeDns({ id: m.id, answer: true, questions: m.questions, records: records.map(r => ({ ...r, ttl: 10 })) }) : writeDns({ answer: true, records, alone: true });   // only a simple question has a number. It gets its answer back with the question
}
/** What the chip says about itself: its name, its address and its services. ttl 0: not any more. */
function learn(h, list) {
  for (const r of list) { const key = `${r.type} ${r.name.toLowerCase()} ${r.type === PTR ? r.data.toLowerCase() : ''}`; if (r.data === undefined) continue; h.records.delete(key); if (r.ttl) h.records.set(key, r); }
  const all = [...h.records.values()], of = (type, name) => [...h.records.values()].findLast(r => r.type === type && same(r.name, name));
  h.host = bare(all.findLast(r => r.type === A && /\.local$/i.test(r.name))?.name || '');
  for (const [key, r] of h.records) if (r.type === A ? !same(bare(r.name), h.host) : r.type === SRV && !same(bare(r.data.host), h.host)) h.records.delete(key);   // the board has a new name
  h.services = all.filter(r => r.type === PTR && /^_[^.]+\._(tcp|udp)\.local$/i.test(r.name) && of(SRV, r.data)).map(r => ({ type: bare(r.name), name: r.data.slice(0, -r.name.length - 1), port: of(SRV, r.data).data.port, text: of(TXT, r.data)?.data || [] }));
}
