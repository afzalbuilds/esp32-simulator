// Real hardware mode: Wi-Fi, the own network and ESP-NOW between the chip and the world outside. It belongs to the thread of the chip,
// see core.mjs. The Wi-Fi program of Espressif runs in the chip as it is. It joins a virtual router, and sends and receives real frames.
import { saved } from './nvs.mjs';
import { MS } from './sensors.mjs';

const WINDOW = 65536;                         // so many bytes may be on the way before the other side must say that it has them
const CONFIG = 1, CONNECT = 2, CHANNEL = 3, FREQUENCY = 4;   // functions of the firmware: the chip says when they are called
const watched = { esp_wifi_set_config: CONFIG, esp_wifi_connect: CONNECT, chip_v7_set_chan_nomac: CHANNEL, phy_change_channel: FREQUENCY };   // the last two set the radio: the first ESP32 gets a channel, the newer chips get megahertz
export const names = ['tcp_listen_pcbs', 'netif_list', ...Object.keys(watched)];
const dotted = n => [24, 16, 8, 0].map(s => n >>> s & 255).join('.');
const EVERYBODY = 'ffffffffffff', ESPRESSIF = Buffer.from('18fe34', 'hex');
const hex = b => Buffer.from(b).toString('hex'), text = b => { const end = b.indexOf(0); return Buffer.from(end < 0 ? b : b.subarray(0, end)); };

export class Radio {
  /** chip: x (its functions), give, say, hint, post (to the other thread), peek, buffer, flash, flush, until, later */
  constructor(chip) { Object.assign(this, chip, { symbols: {}, flows: new Map(), looked: 0, addresses: [], number: 0, network: null, before: new Set([80]) }); this.forget(); }
  /** What does not live longer than one start of the chip. */
  forget() { Object.assign(this, { ports: new Set(), joined: false, channel: 1, home: 0, own: null, guest: '', visits: [], asks: [], datagrams: [], joining: 0, ap: null, wanted: null, last: null, key: true, hurry: 0 }); }
  start(router) {
    if (this.give(Buffer.from('ssid=router,psk=12345678'), (at, n) => this.x.chip_wifi(at, n))) this.say('H The emulated Wi-Fi did not start.');
    this.router(router);
  }
  /** A firmware has started. symbols: where its functions are. Of one that came over Wi-Fi nobody knows that. */
  firmware(symbols) { this.symbols = symbols; for (const [name, id] of Object.entries(watched)) if (symbols[name] && !(id === FREQUENCY && symbols.chip_v7_set_chan_nomac)) this.x.chip_watch(symbols[name], id); }
  router({ on, internet, rssi, ssid, psk }) { this.network = on ? ssid : null; this.give(Buffer.concat([ssid, psk]), (at, n) => this.x.chip_router(on, internet, rssi, ssid.length, at, n)); }
  /** The chip starts again. Its servers and its network are gone. */
  reset() { if (this.ports.size) this.before = this.ports; for (const p of this.ports) this.say(`o ${p}`); if (this.own) this.say('A'); this.flows.clear(); this.forget(); }

  // ---------- connections ----------
  /** News from the other thread. net: [kind, flow, number, bytes], as in esp-soc/src/nat/queue.rs of the chip. */
  message(m) {
    if (m.net) { const [kind, id] = m.net; if (kind === 3 || this.flows.has(id)) this.queue(id, m.net); else this.tell(m.net); }
    else if (m.visit) this.visits.push({ ...m.visit, until: Date.now() + 15000 });
    else if (m.join) this.joining = Date.now() + 15000;
    else if (m.ask) this.asks.push(m.ask);
    else if (m.datagram) this.datagrams.push(m.datagram);
    else if (m.frame) this.give(m.frame, (at, n) => this.x.chip_hear(m.channel, -45, at, n));
  }
  tell([kind, id, number = 0, data = Buffer.alloc(0)]) { return this.give(data, (at, n) => this.x.chip_net_event(kind, id, number, at, n)); }
  /** Bytes from outside wait here until the chip has room for them. What comes after them waits too. */
  queue(id, item) { const list = this.flows.get(id) || []; list.push(item); this.flows.set(id, list); this.move(id, list); }
  move(id, list) {
    while (list.length) {
      const [kind, , , data] = list[0];
      if (kind !== 3) { this.tell(list.shift()); continue; }
      const n = this.tell(list[0]);
      if (n) this.post({ took: id, n });
      if (n < data.length) { list[0][3] = data.subarray(n); return; }
      list.shift();
    }
    this.flows.delete(id);
  }
  /** After every slice. */
  after(now) {
    const n = this.x.chip_net_take();
    if (n) { const at = this.x.chip_net(); this.post({ ops: this.buffer().slice(at, at + n) }); }
    for (const [id, list] of this.flows) this.move(id, list);
    if (this.visits.length) this.visitors();
    if (this.joining || this.asks.length) this.phone();
    if (this.datagrams.length) this.neighbours();
    if (this.joined && !this.home && this.addresses.length && !(now - this.searched < 5 * MS)) { this.searched = now; this.settle(); }   // other boards send their first message at once when it has an address
    if (now - this.looked < 100 * MS && this.addresses.length) return;   // as soon as the radio is on, other boards may send something
    const at = this.x.chip_addresses(), b = this.buffer();
    this.addresses = [hex(b.subarray(at, at + 6)), hex(b.subarray(at + 6, at + 12))].filter(a => +`0x${a}`);
    if (now - this.looked < 100 * MS) return;
    this.looked = now;
    this.servers();
    if (this.joined) this.settle();
    // The own network is over. While the board looks for other networks it is also silent, but it keeps its address.
    if (this.own && now - this.own.seen > (b.subarray(at + 6, at + 12).some(v => v) ? 10000 : 300) * MS) { this.own = null; this.guest = ''; this.say('A'); }
  }
  /** The board has an address now, or another one. */
  settle() { const home = this.address(); if (home && home !== this.home) { this.home = home; this.say(`L 3 ${dotted(home)}`); } }
  /** Which ports does the sketch listen on? The network code of the chip has a list of them (lwIP, struct tcp_pcb_listen). */
  servers() {
    const list = this.symbols.tcp_listen_pcbs, now = new Set();
    if (!list) { if (this.joined || this.own) for (const p of this.before) now.add(p); }   // another firmware: probably it has the same ports as the one before
    else for (let at = this.peek(list), i = 0; at && i < 20; at = this.peek(at + 52), i++) { if ((this.peek(at + 60) & 255) !== 1) return; now.add(this.peek(at + 64) >>> 16); }   // next, state (1: listens), local_port
    for (const p of now) if (!this.ports.has(p)) this.say(`O ${p}`);
    for (const p of this.ports) if (!now.has(p)) this.say(`o ${p}`);
    this.ports = now;
  }
  /** The address of the board in the network of the router, or 0. The sketch may choose it: WiFi.config(). lwIP, struct netif: next, ip_addr ... hwaddr */
  address() {
    if (!this.symbols.netif_list) return this.x.chip_home() >>> 0;   // the one that the router has given
    for (let at = this.peek(this.symbols.netif_list), i = 0; at && i < 8; at = this.peek(at), i++) {
      const all = Buffer.alloc(640);
      for (let n = 0; n < all.length; n += 4) all.writeUInt32LE(this.peek(at + n), n);
      if (all.includes(this.addresses[0], 0, 'hex')) return all.readUInt32BE(4);
    }
    return 0;
  }
  /** Somebody opens a page of the sketch. The way goes through the router, or a phone joins the own network of the board first. */
  visitors() {
    const go = (v, own, address) => this.post({ visit: this.x.chip_net_visit(v.port, WINDOW, own, address), id: v.id, address: dotted(address) });
    for (const v of this.visits.splice(0)) {
      if (Date.now() > v.until || !this.joined && !this.own) continue;
      if (this.joined) { const address = this.address(); if (address) go(v, 0, address); else this.visits.push(v); continue; }
      const home = this.enter();
      if (home) go(v, 1, home); else this.visits.push(v);
    }
  }
  /** Messages with UDP from other boards. */
  neighbours() {
    const list = this.datagrams.splice(0), home = this.joined && this.address();
    if (home) for (const { port, address, from, data } of list) this.post({ told: this.give(Buffer.from(data), (at, n) => this.x.chip_net_tell(port, home, address.split('.').reduce((n, b) => n * 256 + +b, 0) >>> 0, from, at, n)), port, address, from });
  }
  /** The phone joins the own network of the board. Returns the address of the board there, or 0: it needs a moment. */
  enter() {
    const { ssid, psk, key } = this.own;
    if (this.guest !== key) { this.guest = key; this.give(Buffer.concat([ssid, psk]), (at, n) => this.x.chip_guest(ssid.length, at, n)); }
    return this.x.chip_guest_home() >>> 0;
  }
  /** What the phone of the page wants: to join, and to ask the DNS server of the sketch. */
  phone() {
    if (this.joining && Date.now() > this.joining) this.joining = 0;
    const home = this.own ? this.enter() : 0;
    if (!home) { if (!this.joining) this.asks = []; return; }
    if (this.joining) { this.joining = 0; this.say(`j ${dotted(home)}`); }
    for (const question of this.asks.splice(0)) this.post({ asked: this.give(question, (at, n) => this.x.chip_net_ask(53, at, n)) });
  }

  // ---------- what the chip reports while it runs: here nobody may call one of its functions ----------
  /** 0: not in the network of the router, 1: joined, 2: wrong password */
  station(state) {
    this.joined = state === 1; this.home = 0; if (state) this.hurry = 0;
    this.say(`L ${[5, 3, 4][state]}`);
    if (state === 2) this.hint('The Wi-Fi password in the sketch is not the password of the router.');
  }
  saved(name) { const value = saved(this.flash(), 'nvs.net80211', name) || Buffer.alloc(4); return Buffer.from(name.endsWith('ssid') ? value.subarray(0, 4 + value.readUInt32LE(0)) : text(value)); }
  /**
   * hurry: until this time the chip may not be slow. The first time with a new name or password, the driver makes a key of them. That are 24
   * million instructions between two messages of the router. A slow chip needs so long for it that the driver gives up its first try.
   */
  called(t, id, a, data) {
    if (id === CHANNEL) this.channel = a & 255;
    else if (id === FREQUENCY) this.channel = a === 2484 ? 14 : Math.round((a - 2407) / 5);
    else if (id === CONNECT) { this.wanted ||= this.saved('sta.ssid').subarray(4); if (this.key && this.network?.equals(this.wanted)) { this.key = false; this.hurry = t + 1500 * MS; } this.say(this.wanted.length && !this.network?.equals(this.wanted) ? 'L 1' : 'L 6'); }
    else if (a === 1) this.ap = { ssid: data[96] ? data.subarray(0, data[96]) : text(data.subarray(0, 32)), psk: text(data.subarray(32, 96)) };   // wifi_ap_config_t: ssid[32], password[64], ssid_len
    else { this.wanted = text(data.subarray(0, 32)); this.key = true; }
  }
  /** A frame of the radio. Returns 1 when another board has confirmed it, 2 when nobody did, and 0 when nobody has to. */
  air(t, frame) {
    if (frame[0] === 0x80) { this.beacon(t, frame); return 0; }
    const to = hex(frame.subarray(4, 10)), from = hex(frame.subarray(10, 16)), body = frame.subarray(24, frame.length - 4), parts = [];
    if (body[0] !== 127 || !ESPRESSIF.equals(body.subarray(1, 4))) return 0;
    for (let at = 8; body[at] === 0xdd; at += 2 + body[at + 1]) if (body[at + 5] === 4) parts.push(body.subarray(at + 7, at + 2 + body[at + 1]));   // ESP-NOW: one part, or more for long messages
    if (!parts.length) return 0;
    const key = `${to} ${frame[22] | frame[23] << 8}`;
    if (this.last?.key === key) return this.last.answer;   // the driver tries the same message again and again
    const number = ++this.number;
    this.say(`n D ${from} ${to} ${this.channel} ${number} ${hex(Buffer.concat(parts))}`);
    let answer = 0;
    if (!(frame[4] & 1)) { this.confirmed = 0; this.flush(); answer = this.until(() => this.confirmed === number, 40) ? 1 : 2; }
    this.last = { key, answer };
    return answer;
  }
  /** The own network says ten times a second that it is there. */
  beacon(t, frame) {
    let ssid = Buffer.alloc(0);
    for (let at = 36; at + 2 <= frame.length - 4; at += 2 + frame[at + 1]) if (frame[at] === 0) { ssid = Buffer.from(frame.subarray(at + 2, at + 2 + frame[at + 1])); break; }
    // The Wi-Fi program saves its settings. When the sketch wants the same ones again, it does not set them.
    this.ap ||= { ssid: this.saved('ap.ssid').subarray(4), psk: this.saved('ap.passwd') };
    if (!ssid.length || !ssid[0]) ssid = this.ap.ssid;   // hidden
    const psk = frame[34] & 16 ? this.ap.psk : Buffer.alloc(0), key = `s${hex(ssid)} p${hex(psk)}`;
    if (this.own?.key !== key) { this.own = { ssid, psk, key }; this.say(`A ${key}`); }
    this.own.seen = t;
  }
  /** A line of another board: a message, or the news that a message arrived. They are explained in runtime/src/espnow.cpp. */
  board(line) {
    const [, kind, from, to, a, b, data] = line.split(' '), all = to === EVERYBODY, mine = this.addresses.includes(to);
    if (!all && !mine) return;
    if (kind === 'A') { this.confirmed = +a; return; }
    if (!this.addresses.length) return;
    if (+a !== this.channel) { this.hint(`An ESP-NOW message came on the Wi-Fi channel ${a}, but this board listens on channel ${this.channel}. Both boards need the same channel.`); return; }
    if (!all) { this.say(`n A ${to} ${from} ${b}`); this.flush(); }
    const bytes = Buffer.from(data || '', 'hex'), parts = [];
    for (let at = 0; at < bytes.length; at += 250) { const p = bytes.subarray(at, at + 250); parts.push(Buffer.from([0xdd, p.length + 5]), ESPRESSIF, Buffer.from([4, bytes.length > 250 ? at + 250 < bytes.length ? 0x12 : 2 : 1]), p); }
    const head = Buffer.from(`d0000000${to}${from}${EVERYBODY}`, 'hex'), order = Buffer.alloc(2);
    order.writeUInt16LE((+b & 0xfff) << 4);
    this.later.push({ frame: Buffer.concat([head, order, Buffer.from('7f18fe34', 'hex'), Buffer.alloc(4, +b), ...parts]), channel: +a });
  }
}
