// Real hardware mode: the emulated chip has a complete network of its own, with TCP inside. What goes to the internet arrives here as
// "open a connection", "send these bytes" and so on, and becomes a normal connection of this computer. The connections go through the
// bridge of the board (netbridge.mjs), like those of the present way. So the switch "Internet" and the protection of the keys work.
import dgram from 'node:dgram';
import dns from 'node:dns';
import net from 'node:net';

const WINDOW = 65536, FULL = 262144;   // FULL: so many bytes may wait for the chip
const NAMES = '224.0.0.251';   // mDNS: everybody in the home network hears it
const CONNECTED = 1, FAILED = 2, DATA = 3, END = 4, RESET = 5, CREDIT = 6, PACKET = 7, FOUND = 8, NOT_FOUND = 9;
const REFUSED = 1, UNREACHABLE = 2, OFFLINE = 4;

export class Sockets {
  /** port and token: the bridge. tell(event): to the chip. say(line): to the simulator. names: names of servers that exist only in a test. */
  constructor({ port, token, tell, say = () => {}, names = [] }) { Object.assign(this, { port, token, tell, say, flows: new Map(), boards: new Set(), names: new Map(names.map((n, i) => [n, `10.0.2.${100 + i}`])) }); }

  /** Records of the chip: kind, flags, port, number, length, bytes. They are explained in esp-soc/src/nat/queue.rs of the chip. */
  take(ops) {
    const b = Buffer.from(ops.buffer, ops.byteOffset, ops.byteLength);
    for (let at = 0; at + 12 <= b.length;) {
      const kind = b[at], flags = b[at + 1], port = b.readUInt16LE(at + 2), id = b.readUInt32LE(at + 4), n = b.readUInt32LE(at + 8), data = b.subarray(at + 12, at + 12 + n), flow = this.flows.get(id);
      at += 12 + n + 3 & ~3;
      if (kind === 1) this.open(id, [...data].join('.'), port);
      else if (kind === 2) flow?.write(data, () => this.tell([CREDIT, id, n]));
      else if (kind === 3) flow?.end();
      else if (kind === 4) { this.flows.delete(id); if (flow) { flow.gone = true; if (flags & 1) flow.destroy(); else flow.destroySoon(); } }
      else if (kind === 5) this.openUdp(id, [...data].join('.'), port);
      else if (kind === 6) flow?.packet(data, port);
      else if (kind === 7) { this.flows.delete(id); flow?.close(); }
      else if (kind === 8) this.find(id, port, data.toString());
    }
  }
  /** A connection to the bridge. The first line says what it is for, the first line of the answer is "ok" or the reason. */
  bridge(id, request, ready, failed) {
    const s = net.connect(this.port, '127.0.0.1', () => s.write(`${this.token} ${request}\n`));
    let head = Buffer.alloc(0), open = false;
    s.waiting = 0;
    s.setNoDelay(true);
    s.on('data', d => {
      if (!open) {
        head = Buffer.concat([head, d]);
        const end = head.indexOf(10);
        if (end < 0) return;
        const answer = head.subarray(0, end).toString();
        d = head.subarray(end + 1);
        if (answer !== 'ok') { s.gone = true; this.flows.delete(id); s.destroy(); return failed(answer); }
        open = true; ready();
        if (!d.length) return;
      }
      if (s.gone) return;
      this.tell([DATA, id, 0, d]);
      if ((s.waiting += d.length) > FULL) s.pause();
    });
    s.on('end', () => { if (open && !s.gone) this.tell([END, id]); });
    s.on('error', () => {});
    s.on('close', bad => { if (s.gone) return; if (!open) { s.gone = true; failed(''); } else if (bad) this.tell([RESET, id]); this.flows.delete(id); });
    this.flows.set(id, s);
  }
  open(id, address, port) {
    const name = [...this.names].find(([, a]) => a === address)?.[0] || address;
    this.bridge(id, `tcp ${Buffer.from(name).toString('hex')} ${port} - 15000 0`, () => this.tell([CONNECTED, id, WINDOW]),
      why => this.tell([FAILED, id, /no internet/.test(why) ? OFFLINE : /refused/.test(why) ? REFUSED : UNREACHABLE]));
  }
  /** Somebody wants to talk to a server of the sketch. */
  visit({ visit: id, id: number, address }) { this.bridge(id, `accept ${number} ${address}`, () => {}, () => this.tell([RESET, id])); }
  took({ took: id, n }) { const s = this.flows.get(id); if (s && (s.waiting -= n) < FULL / 2 && s.isPaused()) s.resume(); }
  openUdp(id, address, port) {
    // The board says its name to its network. The real network of this computer must not hear it: there is no board. So the simulator hears it, see names.mjs.
    if (port === 5353 && (address === NAMES || address.startsWith('192.168.1.'))) return void this.flows.set(id, { packet: d => this.say(`y ${id} ${Buffer.from(d).toString('hex')}`), names: true, close() {} });
    // Messages to other boards, to a group or to everybody go through the simulator, too: see datagrams.mjs
    const near = () => +address.split('.')[0] >= 224 || /^192\.168\.1\.(2|255)$/.test(address) || this.boards.has(address);
    let s;
    const real = () => { s = dgram.createSocket('udp4'); s.on('message', d => this.tell([PACKET, id, 0, d])); s.on('error', () => {}); return s; };
    this.flows.set(id, { packet: (d, from) => { if (near()) this.send(from, address, port, d); else (s || real()).send(Buffer.from(d), port, address, () => {}); }, close: () => s?.close() });
  }
  /** A message of the other boards: "y flow bytes". Flow 0: nobody asked for it. */
  neighbour(line) { const [, id, data] = line.split(' '); for (const [n, f] of this.flows) if (f.names && (!+id || n === +id)) this.tell([PACKET, n, 0, Buffer.from(data, 'hex')]); }
  send(from, address, port, data) { this.say(`d ${from} ${address} ${port} ${Buffer.from(data).toString('hex')}`); }
  /** "d port address port group data": another board sends this. It goes to the chip, see radio.mjs. "d = address,address": all other boards. */
  datagram(line) {
    const [, port, address, from, , data] = line.split(' ');
    if (port === '=') this.boards = new Set(address.split(','));
    else return { port: +port, address, from: +from, data: Buffer.from(data || '', 'hex') };
  }
  /** The chip has this message. Its answer has the number id. */
  told({ told: id, port, address, from }) { this.flows.set(id, { packet: d => this.send(port, address, from, d), close() {} }); }
  /** The phone asked the DNS server of the sketch. */
  asked(id) { this.flows.set(id, { packet: d => this.say(`g ${Buffer.from(d).toString('hex')}`), close() {} }); }
  async find(id, type, name) {
    const own = this.names.get(name.toLowerCase());
    if (type !== 1) return this.tell([FOUND, id, 60]);   // only the short addresses, the network of the chip has no others
    if (own) return this.tell([FOUND, id, 5, Buffer.from(own.split('.').map(Number))]);
    dns.lookup(name, { family: 4, all: true }, (e, list) => this.tell(e || !list.length ? [NOT_FOUND, id, e?.code === 'ENOTFOUND' ? 3 : 2] : [FOUND, id, 60, Buffer.from(list.slice(0, 8).flatMap(a => a.address.split('.').map(Number)))]));
  }
}
