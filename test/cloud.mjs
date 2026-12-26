// A small stand-in for Arduino Cloud, for tests only. It runs on this computer, so it needs no account, no key and no internet.
// It lets a board in, gives it a Thing, keeps the last values and can change a value like a dashboard does.
// What it says was learned by reading the messages of the ArduinoIoTCloud library. The real cloud does much more.
import { createSign, generateKeyPairSync, randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';
import tls from 'node:tls';

// ---- a new certificate for every run. The library checks the certificate, so the address below says: accept this one.
const der = (tag, ...parts) => { const b = Buffer.concat(parts.map(p => Buffer.from(p))), n = b.length; return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), b]); };
function certificate() {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const how = der(0x30, der(6, [0x2a, 0x86, 0x48, 0xce, 0x3d, 4, 3, 2])), name = der(0x30, der(0x31, der(0x30, der(6, [0x55, 4, 3]), der(0x0c, 'stand-in for tests'))));
  const day = n => der(0x17, `${new Date(Date.now() + n * 864e5).toISOString().replace(/[-:T]/g, '').slice(2, 14)}Z`);
  const body = der(0x30, der(0xa0, der(2, [2])), der(2, [1, ...randomBytes(8)]), how, name, der(0x30, day(-1), day(1)), name, publicKey.export({ type: 'spki', format: 'der' }));
  const all = der(0x30, body, how, der(3, [0], createSign('sha256').update(body).sign(privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: `-----BEGIN CERTIFICATE-----\n${all.toString('base64').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n` };
}

// ---- CBOR, the packed form of the values
class Tag { constructor(id, value) { this.id = id; this.value = value; } }
function head(kind, n) {
  if (n < 24) return Buffer.from([kind << 5 | n]);
  const size = n < 256 ? 0 : n < 65536 ? 1 : n < 2 ** 32 ? 2 : 3, b = Buffer.alloc(1 + 2 ** size);
  b[0] = kind << 5 | 24 + size;
  if (size === 3) b.writeBigUInt64BE(BigInt(n), 1); else b.writeUIntBE(n, 1, 2 ** size);
  return b;
}
function pack(v) {
  if (typeof v === 'boolean') return Buffer.from([v ? 0xf5 : 0xf4]);
  if (Number.isSafeInteger(v)) return v < 0 ? head(1, -1 - v) : head(0, v);
  if (typeof v === 'number') { const b = Buffer.alloc(9); b[0] = 0xfb; b.writeDoubleBE(v, 1); return b; }
  if (typeof v === 'string') return Buffer.concat([head(3, Buffer.byteLength(v)), Buffer.from(v)]);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (v instanceof Tag) return Buffer.concat([head(6, v.id), pack(v.value)]);
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flat().map(pack)]);
  return Buffer.concat([head(4, v.length), ...v.map(pack)]);
}
function unpack(b) {
  let at = 0;
  const read = () => {
    const first = b[at++], kind = first >> 5, low = first & 31;
    if (first === 0xff) return unpack.end;
    if (kind === 7) {
      if (low === 26) { at += 4; return b.readFloatBE(at - 4); }
      if (low === 27) { at += 8; return b.readDoubleBE(at - 8); }
      return { 20: false, 21: true }[low] ?? null;
    }
    let n = low;
    if (low >= 24 && low < 28) { const size = 2 ** (low - 24); n = size === 8 ? Number(b.readBigUInt64BE(at)) : b.readUIntBE(at, size); at += size; }
    if (kind === 0) return n;
    if (kind === 1) return -1 - n;
    if (kind === 2 || kind === 3) { at += n; const part = b.subarray(at - n, at); return kind === 2 ? Buffer.from(part) : part.toString(); }
    if (kind === 6) return new Tag(n, read());
    const list = [];
    for (let left = low === 31 ? Infinity : n * (kind - 3); left > 0; left--) { const v = read(); if (v === unpack.end) break; list.push(v); }
    return kind === 4 ? list : new Map(list.flatMap((v, i) => i % 2 ? [[list[i - 1], v]] : []));
  };
  return read();
}
unpack.end = Symbol('end');

const NAME = 0, VALUE = 2, TEXT = 3, YESNO = 4, TIME = 6;
const now = () => Math.floor(Date.now() / 1000);

export class Cloud extends EventEmitter {
  /** things: { device: thing } for several boards. links: the names of variables that are linked between all of these Things. */
  constructor({ thing = '11111111-2222-3333-4444-555555555555', things = {}, links = [], login = () => true, utcOffset = 0 } = {}) {
    super();
    Object.assign(this, { thing, things, links, login, utcOffset, values: new Map(), boards: new Set(), logins: 0, sent: [] });
    this.server = tls.createServer(certificate(), socket => this.talk(socket));
    this.server.on('tlsClientError', () => {});
  }
  async start() { await new Promise((ok, no) => { this.server.once('error', no); this.server.listen(0, '127.0.0.1', ok); }); return this; }
  get address() { return { host: '127.0.0.1', port: this.server.address().port, rejectUnauthorized: false }; }
  stop() { for (const b of this.boards) b.socket.destroy(); this.server.close(); }

  /** The last value of a variable. A color or a schedule is an object with its parts. */
  value(name, thing = this.thing) {
    const all = this.values.get(thing) || new Map();
    if (all.has(name)) return all.get(name).value;
    const parts = [...all].filter(([key]) => key.startsWith(`${name}:`)).map(([key, v]) => [key.slice(name.length + 1), v.value]);
    return parts.length ? Object.fromEntries(parts) : undefined;
  }
  /** Changes a value like a widget on the dashboard. */
  set(name, value, thing = this.thing) {
    const parts = Object.entries(value !== null && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([k, v]) => [`${name}:${k}`, v])) : { [name]: value });
    this.spread(thing, parts, true);
  }
  /** Keeps the values, and gives them to the boards of this Thing and of the linked ones. */
  spread(thing, parts, own) {
    for (const other of new Set([thing, ...Object.values(this.things)])) {
      const list = other === thing ? parts : parts.filter(([key]) => this.links.includes(key.split(':')[0]));
      for (const [key, v] of list) this.keep(other, key, v);
      if (list.length && (own || other !== thing)) for (const b of this.boards) if (b.thing === other) this.publish(b, `/a/t/${other}/e/i`, pack(list.map(([key, v]) => this.entry(key, v))));
    }
  }
  entry(name, value, time = now()) { return new Map([[NAME, name], [typeof value === 'boolean' ? YESNO : typeof value === 'string' ? TEXT : VALUE, value], [TIME, time]]); }
  keep(thing, name, value, time = now()) { if (!this.values.has(thing)) this.values.set(thing, new Map()); this.values.get(thing).set(name, { value, time }); }

  talk(socket) {
    const board = { socket, id: '', thing: '' };
    let rest = Buffer.alloc(0);
    socket.setNoDelay(true);
    socket.on('error', () => {});
    socket.on('close', () => { clearTimeout(board.quiet); if (this.boards.delete(board)) this.emit('gone', board.id); });
    socket.on('data', d => {
      clearTimeout(board.quiet);
      if (board.alive) board.quiet = setTimeout(() => socket.destroy(), board.alive * 1500);   // as every MQTT server
      rest = Buffer.concat([rest, d]);
      for (;;) {
        let n = 0, at = 1, shift = 0, more = true;
        while (more && at < rest.length) { n |= (rest[at] & 127) << shift; shift += 7; more = rest[at++] > 127; }
        if (more || rest.length < at + n) return;
        const packet = rest.subarray(at, at + n), kind = rest[0] >> 4;
        rest = rest.subarray(at + n);
        this.packet(board, kind, packet);
      }
    });
  }
  packet(board, kind, p) {
    const text = at => p.subarray(at + 2, at + 2 + p.readUInt16BE(at)).toString();
    if (kind === 1) {
      const flags = p[7];
      board.alive = p.readUInt16BE(8);
      let at = 10;
      const next = () => { const t = text(at); at += 2 + Buffer.byteLength(t); return t; };
      next();
      const user = flags & 128 ? next() : '', password = flags & 64 ? next() : '', ok = this.login(user, password);
      board.socket.write(Buffer.from([0x20, 2, 0, ok ? 0 : 5]));
      if (!ok) return board.socket.end();
      board.id = user; board.thing = this.things[user] || this.thing;
      this.boards.add(board); this.logins++; this.emit('login', user);
    } else if (kind === 8) board.socket.write(Buffer.from([0x90, 3, p[0], p[1], 0]));
    else if (kind === 10) board.socket.write(Buffer.from([0xb0, 2, p[0], p[1]]));
    else if (kind === 12) board.socket.write(Buffer.from([0xd0, 0]));
    else if (kind === 3) { const topic = text(0); this.message(board, topic, unpack(p.subarray(2 + Buffer.byteLength(topic)))); }
  }
  publish(board, topic, body) {
    const p = Buffer.concat([Buffer.from([0, topic.length]), Buffer.from(topic), body]), size = [];
    for (let n = p.length; ;) { size.push(n > 127 ? n & 127 | 128 : n); n >>= 7; if (!n) break; }
    board.socket.write(Buffer.concat([Buffer.from([0x30, ...size]), p]));
  }
  message(board, topic, body) {
    const down = (id, ...list) => this.publish(board, `/a/d/${board.id}/c/dw`, pack(new Tag(id, list)));
    if (body instanceof Tag) {
      if (body.id === 0x010300) down(0x010400, board.thing);
      if (body.id === 0x010800) down(0x010900, this.utcOffset, now() + 864e3);
      if (body.id === 0x010500) {
        const last = [...(this.values.get(board.thing) || [])].map(([name, v]) => this.entry(name, v.value, v.time));
        down(0x010600, pack([this.entry('tz_offset', this.utcOffset), this.entry('tz_dst_until', now() + 864e3), ...last]));
      }
      return;
    }
    this.spread(board.thing, body.map(m => [m.get(NAME), m.get(VALUE) ?? m.get(TEXT) ?? m.get(YESNO)]), false);
    for (const m of body) {
      const name = m.get(NAME), value = m.get(VALUE) ?? m.get(TEXT) ?? m.get(YESNO);
      this.sent.push({ name, value, at: Date.now(), thing: board.thing });
      this.emit('value', { name, value, thing: board.thing });
    }
  }
}
