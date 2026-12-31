// The router for the Raspberry Pi Pico W and Pico 2 W. The network code of these boards (lwIP) is a part of the sketch, so whole Ethernet frames come out
// of the emulated chip, see wifi.mjs. Here is the other end: it gives the board an address (DHCP), knows names (DNS) and the time (NTP), answers a ping,
// and makes normal connections of this computer out of TCP and UDP. It lives in the main thread of chip.mjs. The outside is the same as on the other
// boards: sockets.mjs and the bridge of the board (netbridge.mjs), so the switch "Internet", the faults, the keys, the browser and the boards in the other
// windows work as usual. And when the board has a network of its own, the phone of the page and the browser are guests there.
// This is our own work. RFC 826 (ARP), 791 (IP), 792 (ping), 768 (UDP), 9293 (TCP), 2131 and 2132 (DHCP) say how the frames look.
import dns from 'node:dns';
import net from 'node:net';
import { readDns, writeDns } from '../../names.mjs';
import { timeAnswer } from '../ra4m1/modem.mjs';
import { macOf, ROUTER } from './wifi.mjs';

const GATEWAY = '192.168.1.1', COMPUTER = '192.168.1.2', MASK = '255.255.255.0', NAMES = '224.0.0.251', TIME = '192.0.2.123';   // TIME: an address that belongs to nobody
const timeServer = /(^|\.)ntp\.org$|^ntp\d*\..|^time\d*\.(nist\.gov|google\.com|cloudflare\.com|windows\.com|apple\.com|facebook\.com)$/i;
const ADDRESS = 1010;                          // milliseconds until the board has an address, see runtime/src/wifi.cpp
const AGAIN = 1000, SLOWEST = 8000, PATIENCE = 60000, IDLE = 120000;   // when a piece goes out again, and when nobody waits any more
const FIN = 1, SYN = 2, RST = 4, PSH = 8, ACK = 16, WINDOW = 64000, PIECE = 1460;
const DATA = 3, END = 4, RESET = 5, PACKET = 7;   // what sockets.mjs says
const CONNECTED = 3;
const GUEST = Buffer.from([2, 0x5a, 0x5e, 0, 0xfe, 2]), ALL = Buffer.alloc(6, 255);
const bytes = ip => Buffer.from(ip.split('.').map(Number)), textOf = (b, at) => `${b[at]}.${b[at + 1]}.${b[at + 2]}.${b[at + 3]}`, hex = s => Buffer.from(s).toString('hex');
const after = (a, b) => (a - b) | 0;           // the numbers of TCP go round after 2^32

/** The sum that IP, UDP, TCP and ping have. */
function sum(...parts) {
  let n = 0;
  for (const b of parts) { for (let i = 0; i + 1 < b.length; i += 2) n += b[i] << 8 | b[i + 1]; if (b.length & 1) n += b[b.length - 1] << 8; }
  while (n > 0xffff) n = (n & 0xffff) + Math.floor(n / 65536);
  return ~n & 0xffff;
}
const macFor = ip => { const [a, , , d] = ip.split('.').map(Number); return ip === GATEWAY ? ROUTER : a === 192 && d > 19 ? macOf(d - 19) : Buffer.from([2, 0x5a, 0x5e, 1, 0, d]); };
/** The options of DHCP: [[number, bytes]] */
const options = list => Buffer.concat([Buffer.from([0x63, 0x82, 0x53, 0x63]), ...list.map(([n, b]) => Buffer.concat([Buffer.from([n, b.length]), b])), Buffer.from([255])]);
function readOptions(b) { const all = {}; for (let at = 240; at < b.length && b[at] !== 255;) { if (!b[at]) { at++; continue; } all[b[at]] = b.subarray(at + 2, at + 2 + b[at + 1]); at += 2 + b[at + 1]; } return all; }

export class Router {
  /** sockets: see sockets.mjs. send(message): to the thread of the chip, { air } or { guests }. say(line): to the simulator, see runtime/src/sim.h. number: of the board */
  constructor({ sockets, send, say, number = 1 }) {
    Object.assign(this, { sockets, post: send, say, number, router: { on: false, internet: false }, air: [], asked: new Map(), flow: 1 << 20, packets: 0, called: new Map(), hinted: new Set() });
    sockets.tell = event => this.event(event);
    this.home = this.side(false); this.own = this.side(true);
    this.shown = 0;
  }
  /** One of the two networks. up: the board is in it. ip, mac: of the board. pieces: of a message that is too long for one frame */
  side(own) { return { own, up: false, ip: '', mac: ALL, tcp: new Map(), udp: new Map(), pieces: new Map() }; }
  hint(words) { if (!this.hinted.has(words)) { this.hinted.add(words); this.say(`H ${words}`); } }
  get address() { return `192.168.1.${Math.min(19 + this.number, 250)}`; }
  /** Is this address in the home network, and not a real device? */
  near(ip) { return ip === GATEWAY || ip === COMPUTER || this.sockets.boards.has(ip); }

  // ---------- from the chip ----------
  /** What wifi.mjs sent. */
  take(list) {
    for (const m of list) {
      if (m.reset) { this.leave(this.home); this.leave(this.own); }
      else if (m.show !== undefined) { this.shown = m.show; this.say(`L ${m.show}`); }
      else if (m.link !== undefined) { this.leave(this.home); this.home.up = m.link; }
      else if (m.up !== undefined) { this.leave(this.own); this.own.up = m.up; }
      else if (m.ip) this.lives(m.own ? this.own : this.home, m.ip);
      else this.hear(m.own ? this.own : this.home, Buffer.from(m.data));
    }
    for (const s of [this.home, this.own]) for (const c of s.tcp.values()) if (c.tell) this.piece(c, ACK);
  }
  /** The board is not in this network any more. */
  leave(side) {
    for (const c of [...side.tcp.values()]) this.forget(c);
    for (const id of side.udp.keys()) this.forgetUdp(side, id);
    clearTimeout(side.timer);
    if (side.guest) this.post({ guests: [] });
    Object.assign(side, { up: false, ip: '', guest: null, joining: null });
  }
  hear(side, f) {
    if (!side.up || !side.own && !this.router.on || f.length < 34) return;
    side.mac = f.subarray(6, 12);
    const type = f.readUInt16BE(12);
    if (type === 0x806 && f.length >= 42) this.arp(side, f.subarray(14)); else if (type === 0x800) this.ip(side, f.subarray(14));
  }
  /** Now the address of the board is sure. */
  lives(side, ip) {
    if (ip === '0.0.0.0' || ip === side.ip || !side.up) return;
    side.ip = ip;
    if (!side.own) { this.shown = CONNECTED; this.say(`L ${CONNECTED} ${ip}`); }
  }
  arp(side, b) {
    const from = textOf(b, 14), wanted = textOf(b, 24);
    this.lives(side, from);
    if (b.readUInt16BE(6) !== 1 || wanted === from || from === '0.0.0.0' || side.own && wanted !== this.guestIp(side)) return;
    const mac = side.own ? GUEST : macFor(wanted);
    this.frame(side, b.subarray(8, 14), 0x806, Buffer.concat([Buffer.from([0, 1, 8, 0, 6, 4, 0, 2]), mac, bytes(wanted), b.subarray(8, 18)]), mac);
  }
  ip(side, b) {
    const head = (b[0] & 15) * 4, length = b.readUInt16BE(2), from = textOf(b, 12), to = textOf(b, 16), kind = b[9], at = (b.readUInt16BE(6) & 0x1fff) * 8, more = b[6] & 32;
    let data = b.subarray(head, length);
    if (b[0] >> 4 !== 4 || length > b.length || length < head) return;
    if (at || more) {   // a long message comes in several frames
      const key = `${b.readUInt16BE(4)} ${to}`, p = side.pieces.get(key) || { parts: new Map(), size: 0 };
      p.parts.set(at, Buffer.from(data)); if (!more) p.size = at + data.length;
      if (side.pieces.size > 4) side.pieces.clear();
      side.pieces.set(key, p);
      if (!p.size || [...p.parts.values()].reduce((n, d) => n + d.length, 0) < p.size) return;
      side.pieces.delete(key);
      data = Buffer.concat([...p.parts].sort(([x], [y]) => x - y).map(([, d]) => d));
    }
    if (kind === 6 && data.length >= 20) this.tcp(side, from, to, data);
    else if (kind === 17 && data.length >= 8) this.udp(side, from, to, data.readUInt16BE(0), data.readUInt16BE(2), data.subarray(8, data.readUInt16BE(4)));
    else if (kind === 1 && data[0] === 8) this.ping(side, from, to, data);
  }
  ping(side, from, to, data) {
    if (side.own || !this.near(to)) return side.own ? undefined : this.hint(`A ping to ${this.nameOf(to)} is not simulated, so nobody answers. Only the router (${GATEWAY}) and the other boards do. To see if a server answers, connect to it with WiFiClient.`);
    const answer = Buffer.from(data);
    answer[0] = 0; answer.writeUInt16BE(0, 2); answer.writeUInt16BE(sum(answer), 2);
    this.packet(side, 1, to, from, answer);
  }

  // ---------- to the chip ----------
  frame(side, to, type, data, from = side.own ? GUEST : ROUTER) {
    if (!side.up || !side.own && !this.router.on) return;
    const f = Buffer.alloc(Math.max(60, 14 + data.length));
    to.copy(f, 0); from.copy(f, 6); f.writeUInt16BE(type, 12); data.copy(f, 14);
    if (!this.air.length) queueMicrotask(() => { const { air } = this; this.air = []; this.post({ air }); });
    this.air.push({ own: side.own, data: f });
  }
  packet(side, kind, from, to, data) {
    const group = +to.split('.')[0] >> 4 === 14, mac = to === '255.255.255.255' ? ALL : group ? Buffer.concat([Buffer.from([1, 0, 0x5e]), bytes(to).subarray(1)]) : side.mac, number = ++this.packets & 0xffff, most = 1480;
    if (group) mac[3] &= 127;
    for (let at = 0; at === 0 || at < data.length; at += most) {
      const some = data.subarray(at, at + most), h = Buffer.alloc(20);
      h[0] = 0x45; h.writeUInt16BE(20 + some.length, 2); h.writeUInt16BE(number, 4); h.writeUInt16BE((at + most < data.length ? 0x2000 : 0) | at / 8, 6); h[8] = 64; h[9] = kind; bytes(from).copy(h, 12); bytes(to).copy(h, 16);
      h.writeUInt16BE(sum(h), 10);
      this.frame(side, mac, 0x800, Buffer.concat([h, some]), side.own ? GUEST : macFor(from));
    }
  }
  message(side, from, fromPort, to, port, data) {
    const u = Buffer.alloc(8 + data.length), all = Buffer.concat([bytes(from), bytes(to), Buffer.from([0, 17, u.length >> 8, u.length & 255])]);
    u.writeUInt16BE(fromPort, 0); u.writeUInt16BE(port, 2); u.writeUInt16BE(u.length, 4); Buffer.from(data).copy(u, 8);
    u.writeUInt16BE(sum(all, u) || 0xffff, 6);
    this.packet(side, 17, from, to, u);
  }

  // ---------- lines of the simulator ----------
  /** Lines for the router. Returns the others. */
  lines(all) { return all.split('\n').filter(l => !this.line(l)).join('\n'); }
  line(line) {
    const [kind, a, b, c, d, e] = line.split(' ');
    if (kind === 'N') { this.route({ on: a === '1', internet: b === '1' }); return false; }   // wifi.mjs needs it, too
    if (kind === 'c') this.visitor(+a, b, c);
    else if (kind === 'd') { if (a === '=') this.sockets.datagram(line); else if (this.home.ip) this.message(this.home, b, +c, d === '-' ? this.home.ip : d, +a, Buffer.from(e || '', 'hex')); }
    else if (kind === 'y') this.sockets.neighbour(line);
    else if (kind === 'j') this.join().then(ip => { if (ip) this.say(`j ${ip}`); });
    else if (kind === 'g') { const { own } = this; if (own.ip) this.message(own, this.guestIp(own), 40053, own.ip, 53, Buffer.from(a, 'hex')); }
    else if (kind === 'J' && this.asked.has(a)) { this.asked.get(a)(b || ''); this.asked.delete(a); }
    else return false;
    return true;
  }
  /** A question for the simulator, for example the address of another board. */
  ask(question) { return new Promise(done => { const id = `m${++this.flow}`; this.asked.set(id, done); this.say(`Q ${id} ${question}`); }); }
  /** A router without power says nothing any more. The board sees that a little later. */
  route(router) { this.router = router; if (!router.on) { for (const c of [...this.home.tcp.values()]) this.forget(c); for (const id of this.home.udp.keys()) this.forgetUdp(this.home, id); } }

  // ---------- messages with UDP ----------
  udp(side, from, to, fromPort, port, data) {
    if (side.own) return this.fromOwn(side, fromPort, port, data);
    if (port === 67) return this.lease(side, data);
    if (port === 53) return void this.name(side, from, to, fromPort, data);
    const group = +to.split('.')[0] >= 224, near = group || to.endsWith('.255') || this.near(to);
    if (!near && !this.router.internet) return;
    if (port === 123 && !near) { if (data.length >= 48) this.message(side, to, 123, from, fromPort, timeAnswer(data)); return; }
    let id = [...side.udp].find(([, u]) => u.fromPort === fromPort && u.to === to && u.port === port)?.[0];
    if (!id) {
      for (const [n, u] of side.udp) if (Date.now() - u.used > IDLE) this.forgetUdp(side, n);
      id = ++this.flow; side.udp.set(id, { fromPort, to, port }); this.sockets.openUdp(id, to, port);
    }
    side.udp.get(id).used = Date.now();
    this.sockets.flows.get(id)?.packet(Buffer.from(data), fromPort);
  }
  forgetUdp(side, id) { side.udp.delete(id); this.sockets.flows.get(id)?.close(); this.sockets.flows.delete(id); }
  /** An answer, or something from the other boards. Names in the home network go to everybody, but a simple question gets a simple answer. */
  answer(side, id, data) {
    const u = side.udp.get(id);
    if (!side.ip) return;
    if (u.to === NAMES) this.message(side, COMPUTER, 5353, u.fromPort === 5353 ? NAMES : side.ip, u.fromPort, data); else this.message(side, u.to, u.port, side.ip, u.fromPort, data);
  }

  // ---------- addresses, names ----------
  /** The board wants an address. */
  lease(side, q) {
    const o = readOptions(q), kind = o[53]?.[0], ip = this.address;
    if (q.length < 240 || q[0] !== 1 || kind !== 1 && kind !== 3) return;
    const wrong = kind === 3 && o[50] && textOf(o[50], 0) !== ip, a = Buffer.alloc(240 - 4);
    a[0] = 2; a[1] = 1; a[2] = 6; q.copy(a, 4, 4, 8); q.copy(a, 10, 10, 12); if (!wrong) { bytes(ip).copy(a, 16); bytes(GATEWAY).copy(a, 20); } q.copy(a, 28, 28, 44);
    const list = [[53, Buffer.from([wrong ? 6 : kind === 1 ? 2 : 5])], [54, bytes(GATEWAY)], ...(wrong ? [] : [[51, Buffer.from([0, 1, 0x51, 0x80])], [1, bytes(MASK)], [3, bytes(GATEWAY)], [6, bytes(GATEWAY)], [28, bytes('192.168.1.255')]])];
    const go = () => this.message(side, GATEWAY, 67, '255.255.255.255', 68, Buffer.concat([a, options(list)]));
    clearTimeout(side.timer);
    if (kind === 1) side.timer = setTimeout(go, ADDRESS); else go();
  }
  nameOf(ip) { return this.called.get(ip) || ip; }
  async name(side, from, server, port, data) {
    const q = readDns(data), [ask] = q?.questions || [];
    if (!ask || q.answer) return;
    const say = (records, code = 0) => { const a = writeDns({ id: q.id, answer: true, questions: [ask], records: records.map(ip => ({ name: ask.name, type: 1, ttl: 60, data: ip })) }); a[2] |= 1; a[3] = 0x80 | code; this.message(side, server, 53, from, port, a); };
    if (ask.type !== 1) return say([]);   // only the short addresses, this network has no others
    let list = [], code = 3;
    const own = this.sockets.names.get(ask.name.toLowerCase());
    if (own) list = [own];
    else if (/\.local\.?$/i.test(ask.name)) list = [await this.ask(`mdns ${hex(ask.name)}`)].filter(Boolean);
    else if (!this.router.internet) { code = 2; this.hint(`The board did not find the address of ${ask.name}: the board has no internet.`); }
    else if (timeServer.test(ask.name)) list = [TIME];
    else {
      list = await new Promise(done => dns.lookup(ask.name, { family: 4, all: true }, (e, all) => { if (e?.code !== 'ENOTFOUND') code = 2; done(e ? [] : all.slice(0, 4).map(a => a.address)); }));
      if (!list.length) this.hint(`The board did not find the address of ${ask.name}. Is the name right, and does this computer have internet?`);
    }
    for (const ip of list) this.called.set(ip, ask.name);
    say(list, list.length ? 0 : code);
  }

  // ---------- connections with TCP ----------
  /** What sockets.mjs says about a connection or a message. */
  event([kind, id, , data]) {
    if (kind === PACKET) { if (this.home.udp.has(id)) this.answer(this.home, id, data); return; }
    const c = [this.home, this.own].flatMap(s => [...s.tcp.values()]).find(c => c.id === id);
    if (!c) return;
    if (kind === DATA) { c.out = c.out.length ? Buffer.concat([c.out, data]) : data; this.pump(c); }
    else if (kind === END) { c.ends = true; this.pump(c); }
    else if (kind === RESET) { this.piece(c, RST | ACK); this.forget(c); }
  }
  /** ip and port: of the other end. own: the port of the sketch. seq: the number of the first byte in out. sent: so many of them are on the way. heard: the number of the next byte of the sketch */
  connection(side, ip, port, own, more) {
    const c = { side, ip, port, own, id: ++this.flow, seq: Math.floor(Math.random() * 2 ** 32), out: Buffer.alloc(0), sent: 0, heard: 0, window: 0, piece: 536, open: false, ends: false, ended: false, over: false, busy: 0, wait: AGAIN, since: Date.now(), ...more };
    side.tcp.set(`${own} ${ip} ${port}`, c);
    return c;
  }
  /** Nobody needs this connection any more. */
  forget(c) {
    const s = this.sockets.flows.get(c.id);
    clearTimeout(c.timer); clearTimeout(c.slow); c.gone = true;
    c.side.tcp.delete(`${c.own} ${c.ip} ${c.port}`); this.sockets.flows.delete(c.id);
    if (s) { s.gone = true; s.destroySoon(); }
  }
  /** One segment goes to the sketch. */
  piece(c, flags, data = Buffer.alloc(0), at = 0) {
    const more = flags & SYN ? Buffer.from([2, 4, PIECE >> 8, PIECE & 255]) : Buffer.alloc(0), h = Buffer.alloc(20), n = 20 + more.length + data.length;
    c.tell = false;
    h.writeUInt16BE(c.port, 0); h.writeUInt16BE(c.own, 2); h.writeUInt32BE((c.seq + at) >>> 0, 4); if (flags & ACK) h.writeUInt32BE(c.heard, 8);
    h[12] = (20 + more.length) << 2; h[13] = flags; h.writeUInt16BE(Math.max(0, WINDOW - c.busy), 14);
    h.writeUInt16BE(sum(Buffer.concat([bytes(c.ip), bytes(c.side.ip || '0.0.0.0'), Buffer.from([0, 6, n >> 8, n & 255])]), h, more, data), 16);
    this.packet(c.side, 6, c.ip, c.side.ip, Buffer.concat([h, more, data]));
  }
  /** As much as the sketch can take now. */
  pump(c) {
    if (!c.open || c.gone) return;
    while (c.sent < c.out.length && c.sent < c.window) {
      const some = c.out.subarray(c.sent, Math.min(c.sent + c.piece, c.window));
      this.piece(c, ACK | (c.sent + some.length === c.out.length ? PSH : 0), some, c.sent);
      c.sent += some.length;
    }
    if (c.ends && !c.ended && c.sent === c.out.length) { this.piece(c, FIN | ACK, undefined, c.sent); c.ended = true; }
    this.later(c);
  }
  /** Without an answer, everything goes out again. */
  later(c) {
    clearTimeout(c.timer);
    if (c.gone || !(c.sent || c.ended || !c.open && c.hello)) return;
    c.timer = setTimeout(() => {
      if (Date.now() - c.since > PATIENCE) { this.piece(c, RST | ACK); return this.forget(c); }
      c.wait = Math.min(c.wait * 2, SLOWEST);
      if (!c.open) { c.hello(); return this.later(c); }
      c.sent = 0; c.ended = false; c.window ||= 1; this.pump(c);
    }, c.wait);
  }
  tcp(side, from, to, b) {
    const own = b.readUInt16BE(0), port = b.readUInt16BE(2), seq = b.readUInt32BE(4), answer = b.readUInt32BE(8), flags = b[13], data = b.subarray(b[12] >> 4 << 2);
    let c = side.tcp.get(`${own} ${to} ${port}`);
    if (flags & SYN && !(flags & ACK) && c && c.first !== seq) { this.forget(c); c = null; }   // a new connection with the numbers of an old one
    if (!c) {
      if (flags & RST) return;
      if (!(flags & SYN) || flags & ACK) return this.no(side, to, port, own, answer, seq + data.length + (flags & FIN ? 1 : 0), flags);
      return this.out(side, to, port, own, seq, b);
    }
    if (flags & RST) { if (!c.open && c.visitor) this.sockets.bridge(c.id, `accept ${c.visitor} ${side.ip}`, () => {}, () => {}); return this.forget(c); }
    if (!c.open) {
      if (c.dead) return;
      if (c.visitor && flags & SYN && flags & ACK) return this.taken(c, seq, b);
      if (flags & ACK && c.ready && answer === (c.seq + 1) >>> 0) { c.seq = answer; c.open = true; c.wait = AGAIN; c.window = b.readUInt16BE(14); } else return;   // our "yes" has arrived
    }
    if (flags & ACK) {
      const n = after(answer, c.seq), all = c.sent + (c.ended ? 1 : 0);
      if (n > 0 && n <= c.out.length + 1) {
        const got = Math.min(n, c.out.length);
        if (got) this.sockets.took({ took: c.id, n: got });
        c.out = c.out.subarray(got); c.seq = answer; c.sent = Math.max(0, c.sent - got); c.wait = AGAIN; c.since = Date.now();
        if (n > got) c.over = true;   // our end is confirmed, too
      } else if (!all) c.since = Date.now();
      c.window = b.readUInt16BE(14);
    }
    const skip = after(c.heard, seq);
    if (data.length && skip >= 0 && skip < data.length) {
      const some = Buffer.from(data.subarray(skip)), s = this.sockets.flows.get(c.id);
      c.heard = (c.heard + some.length) >>> 0; c.busy += some.length; c.tell = true; c.said = true;
      if (s && !c.quiet) s.write(some, () => { const full = WINDOW - c.busy < 2 * PIECE; c.busy -= some.length; if (full && !c.gone) this.piece(c, ACK); }); else c.busy -= some.length;
    } else if (data.length || skip > 0) c.tell = true;
    if (flags & FIN && after((seq + data.length) >>> 0, c.heard) === 0) { c.heard = (c.heard + 1) >>> 0; c.quiet = true; this.piece(c, ACK); this.sockets.flows.get(c.id)?.end(); }
    if (c.quiet && c.over) return this.forget(c);
    this.pump(c);
  }
  /** Nobody is at this end. */
  no(side, ip, port, own, answer, heard, flags) { const c = { side, ip, port, own, seq: flags & ACK ? answer : 0, heard: heard >>> 0, busy: WINDOW }; this.piece(c, flags & ACK ? RST : RST | ACK); }
  size(b) { for (let at = 20, end = b[12] >> 4 << 2; at < end && b[at];) { if (b[at] === 1) { at++; continue; } if (b[at] === 2) return Math.min(PIECE, b.readUInt16BE(at + 2)); at += Math.max(2, b[at + 1]); } return 536; }
  /** The sketch wants a connection. It gets a "yes" when the real server has said it. */
  out(side, ip, port, own, seq, b) {
    const c = this.connection(side, ip, port, own, { first: seq, heard: (seq + 1) >>> 0, piece: this.size(b), window: b.readUInt16BE(14) });
    if (side.own) return this.no(side, ip, port, own, 0, seq + 1, 0), this.forget(c);
    const name = [...this.sockets.names].find(([, a]) => a === ip)?.[0] || ip;
    this.sockets.bridge(c.id, `tcp ${hex(name)} ${port} - 15000 0`, () => { if (c.gone) return; c.ready = true; c.hello = () => this.piece(c, SYN | ACK); c.hello(); this.later(c); }, why => {
      if (c.gone) return;
      this.hint(`Connection to ${this.nameOf(ip)}:${port} failed: ${why.replace(/^\w+ /, '') || 'the connection was closed'}`);
      if (/refused/.test(why)) { this.piece(c, RST | ACK); return this.forget(c); }
      c.dead = true; c.timer = setTimeout(() => this.forget(c), PATIENCE);   // nobody answers. The sketch waits as long as it wants
    });
  }

  // ---------- visitors ----------
  /** Somebody comes to a server of the sketch: a browser, the phone of the page or another board. from: its address, not from a browser */
  visitor(port, number, from) {
    const side = this.own.ip && (!this.home.ip || from === '192.168.4.2') ? this.own : this.home;
    if (!side.ip) { const id = ++this.flow; return this.sockets.bridge(id, `accept ${number} 0.0.0.0`, () => this.sockets.flows.get(id)?.destroy(), () => {}); }
    const c = this.connection(side, side.own ? this.guestIp(side) : from || COMPUTER, 50000 + +number % 10000, port, { visitor: number, piece: PIECE });
    c.hello = () => this.piece(c, SYN);
    c.hello(); this.later(c);
  }
  /** The sketch has said "yes" to a visitor. */
  taken(c, seq, b) {
    c.seq = (c.seq + 1) >>> 0; c.heard = (seq + 1) >>> 0; c.piece = this.size(b); c.window = b.readUInt16BE(14); c.open = true; c.wait = AGAIN;
    this.piece(c, ACK);
    this.sockets.bridge(c.id, `accept ${c.visitor} ${c.side.ip}`, () => {}, () => { if (!c.gone) { this.piece(c, RST | ACK); this.forget(c); } });
    c.slow = setTimeout(() => { if (!c.said && c.since > 0 && c.asked !== c.seq) this.hint('Somebody opened the web page of the board, but the sketch does not answer. Does loop() call server.available() or server.handleClient() often, without a long delay()?'); }, 4000);
    c.asked = c.seq;
  }

  // ---------- the own network of the board ----------
  /** The guest is the phone of the page. A browser does not wait until the phone has joined, so it has an address from the beginning. */
  guestIp(side) { return side.guest || side.ip.replace(/\d+$/, side.ip.endsWith('.2') ? '3' : '2'); }
  /** The phone asks the sketch for an address, as a real one does. Returns the address of the board, or ''. */
  async join() {
    const { own } = this;
    if (!own.up) return '';
    const number = Math.floor(Math.random() * 2 ** 32), ask = more => {
      const q = Buffer.alloc(236);
      q[0] = 1; q[1] = 1; q[2] = 6; q.writeUInt32BE(number, 4); q.writeUInt16BE(0x8000, 10); GUEST.copy(q, 28);
      const ip = own.ip; own.mac = ALL;
      this.message(own, '0.0.0.0', 68, '255.255.255.255', 67, Buffer.concat([q, options([...more, [55, Buffer.from([1, 3, 6])]])]));
      own.ip = ip;
    };
    const answer = (kind, more) => new Promise(done => {
      const end = a => { clearInterval(timer); clearTimeout(over); own.joining = null; done(a); }, over = setTimeout(end, 7000, null), timer = setInterval(ask, 1500, more);
      own.joining = { number, kind, end }; ask(more);
    });
    const offer = await answer(2, [[53, Buffer.from([1])]]);
    const lease = offer && await answer(5, [[53, Buffer.from([3])], [50, bytes(offer.ip)], [54, bytes(offer.server)]]);
    if (!lease) { if (own.up) this.hint('The phone got no address from the board, so it could not join its network.'); return ''; }
    own.guest = lease.ip; own.ip = lease.server;
    this.post({ guests: [GUEST] });
    return lease.server;
  }
  /** A message to the phone. */
  fromOwn(side, fromPort, port, data) {
    if (fromPort === 67 && data.length > 240 && side.joining && data.readUInt32BE(4) === side.joining.number) {
      const o = readOptions(data);
      if (o[53]?.[0] === side.joining.kind) side.joining.end({ ip: textOf(data, 16), server: o[54] ? textOf(o[54], 0) : side.ip });
    } else if (fromPort === 53 && port === 40053) this.say(`g ${data.toString('hex')}`);
  }
}
