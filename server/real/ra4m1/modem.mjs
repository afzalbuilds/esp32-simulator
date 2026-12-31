// The second chip of the Arduino Uno R4 WiFi, an ESP32-S3, as far as Wi-Fi goes. The program of the sketch talks to it over a serial port:
// "AT+NAME\r\n", "AT+NAME?\r\n" or "AT+NAME=value,value\r\n". Some commands are followed by bytes, and the last value says how many. An answer is
//   "+NAME: value\r\nOK\r\n"       a value, or nothing
//   "+NAME: 5|helloOK\r\n"         bytes with their number
//   "+NAME: ERROR\r\n"             it did not work. The library understands this form at once. After other forms it waits for 10 seconds
// This is our own work. It was written from what the library WiFiS3 of the package arduino:renesas_uno 1.6.0 sends and accepts, not from the
// program of the real second chip, and nobody compared it with a real board. The times for joining a network are those of an ESP32 board.
//
// It lives in the main thread of chip.mjs, because the thread of the chip never waits for the network. The connections are those that the emulated ESP32
// has, too: sockets.mjs and the bridge of the board (netbridge.mjs). So the router, the switch "Internet", the faults and the keys work as usual.
import dns from 'node:dns';
import net from 'node:net';
import { isForUs, unpack } from './update.mjs';

export const VERSION = '0.6.0';                // WIFI_FIRMWARE_LATEST_VERSION in WiFi.h: with an older one, usual sketches ask for an update
const FIND = 250, ADDRESS = 1010, REFUSE = 33000, SEARCH = 2415, SCAN = 2400;   // milliseconds, see runtime/src/wifi.cpp
const PATIENCE = 9000;                         // the library waits for an answer for 10 seconds
const IDLE = 0, CONNECTED = 3, LOST = 5, AWAY = 6, OFF = 254, OWN = 7, OWN_WITH_GUEST = 8;   // the numbers of WiFi.status()
const NOT_FOUND = 1, WRONG_PASSWORD = 4;       // only for the page
const DATA = 3, END = 4, RESET = 5, PACKET = 7;   // what sockets.mjs says
// What OTAUpdate gives back when something is wrong. The numbers are those of the library Arduino_ESP32_OTA.
const NO_FILE = -2, BAD_ADDRESS = -5, NO_SERVER = -6, BAD_ANSWER = -7, BAD_LENGTH = -9, BAD_SUM = -10, BAD_MAGIC = -11, STOPPED = -12, NO_PAGE = -14, MOST = 1 << 20;
const FAIL = Symbol('ERROR'), TIME = '192.0.2.123';   // TIME: an address that belongs to nobody
const ROUTER = '02:5A:5E:00:FF:01', timeServer = /(^|\.)(arduino\.cc|ntp\.org|nist\.gov|google\.com|cloudflare\.com|windows\.com|apple\.com)$/i;
const withBytes = { CLIENTSEND: 2, SSLCLIENTSEND: 2, SERVERWRITE: 2, UDPWRITE: 2, SETCAROOT: 2, SETECCSLOT: 3, OTASETCAROOT: 1 };   // so many values, then the bytes
const missing = [
  [/^HCI/, 'The simulator does not have the Bluetooth of the Arduino Uno R4 WiFi yet, so BLE.begin() says 0. Its Wi-Fi works.'],
  [/^(FS|MOUNTFS)/, 'The simulator does not have the file system in the Wi-Fi chip of this board (WiFiFileSystem). For small data use #include <EEPROM.h>.'],
  [/^PREF/, 'The simulator does not have the memory for Preferences in the Wi-Fi chip of this board. Use #include <EEPROM.h>.'],
  [/^(SOFTSE|SETECCSLOT)/, 'The simulator does not have the memory for keys in the Wi-Fi chip of this board (SoftwareATSE, setEccSlot). Arduino Cloud needs it, so it does not work with this board here. A WiFiSSLClient without a certificate of its own works.']
];
const hex = s => Buffer.from(s).toString('hex'), text = h => Buffer.from(h || '', 'hex').toString();

/** The answer of a time server, made from the clock of this computer: RFC 5905. Some networks block the real ones. */
export function timeAnswer(question, now = Date.now()) {
  const a = Buffer.alloc(48), seconds = Math.floor(now / 1000) + 2208988800, part = Math.floor(now % 1000 / 1000 * 2 ** 32);   // since 1900
  a[0] = question[0] & 0x38 | 4; a[1] = 2;
  for (const at of [16, 32, 40]) { a.writeUInt32BE(seconds % 2 ** 32, at); a.writeUInt32BE(part, at + 4); }
  question.copy(a, 24, 40, 48);
  return a;
}

export class Modem {
  /** sockets: see sockets.mjs. send(bytes): to the chip. say(line): to the simulator, see runtime/src/sim.h. number: of the board. renew(program): the chip gets this new program, and starts it */
  constructor({ sockets, send, say, number = 1, renew = () => {} }) {
    Object.assign(this, { sockets, send, say, number, renew, ota: null, router: { on: false }, rest: Buffer.alloc(0), wait: null, turn: Promise.resolve(), flow: 1 << 20, asked: new Map(), shown: OFF, clients: new Map(), servers: new Map(), udp: new Map(), flows: new Map() });
    sockets.tell = event => this.event(event);
    this.forget();
  }
  hint(words) { this.say(`H ${words}`); }
  /** What a soft reset clears. */
  forget() { Object.assign(this, { mode: 0, status: IDLE, wanted: null, joined: false, own: null, guest: false, fixed: null, ownIp: '192.168.4.1', name: '' }); }
  reset() {
    clearTimeout(this.timer);
    for (const n of [...this.servers.keys()]) this.endServer(n);
    for (const n of [...this.clients.keys()]) this.close(n);
    for (const n of [...this.udp.keys()]) this.stopUdp(n);
    if (this.own) this.say('A');
    this.ota = null; this.forget(); this.show(OFF);
  }

  // ---------- the serial port ----------
  /** null: the other chip has restarted, so nothing of its last command follows. */
  hear(bytes) {
    if (!bytes) { this.rest = Buffer.alloc(0); this.wait = null; return; }
    this.rest = Buffer.concat([this.rest, bytes]);
    for (;;) {
      if (this.wait) {
        const { name, values, size } = this.wait;
        if (this.rest.length < size) return;
        const data = this.rest.subarray(0, size);
        this.rest = this.rest.subarray(size); this.wait = null;
        this.do(name, values, data);
        continue;
      }
      const end = this.rest.indexOf('\r\n');
      if (end < 0) return;
      let line = this.rest.subarray(0, end).toString();
      this.rest = this.rest.subarray(end + 2);
      // The library cuts a command after 127 letters, and then its end is missing too. Bytes after a command that failed also stand before the next one.
      const at = line.lastIndexOf('AT+');
      if (at > 0 && (line.length > 127 || !line.startsWith('AT+'))) { if (line.startsWith('AT+')) this.hint('A name or an address is too long: the library WiFiS3 cuts every command after 127 letters, and then it waits for 10 seconds. A real board does the same.'); line = line.slice(at); }
      const [, name, how, rest] = /^AT\+(\w+)([=?]?)([^]*)$/.exec(line) || [];
      if (!name) continue;
      const values = how === '=' ? rest.split(',') : [];
      if (values.length >= withBytes[name]) this.wait = { name, values, size: Math.max(0, +values.at(-1) || 0) }; else this.do(name, values, null, how, rest);
    }
  }
  /** One command after the other: the library waits for each answer. */
  do(name, values, data, how = '=', rest = '') {
    this.turn = this.turn.then(async () => {
      const f = Object.hasOwn(commands, name) && commands[name], why = missing.find(([names]) => names.test(name));
      if (!f) this.hint(why ? why[1] : `The simulator does not know the command ${name} of the Wi-Fi chip.`);
      const answer = f ? await f.call(this, values, { data, how, rest }) ?? '' : FAIL;
      if (answer === FAIL) this.send(Buffer.from(`+${name}: ERROR\r\n`));
      else if (Buffer.isBuffer(answer)) this.send(Buffer.concat([Buffer.from(`+${name}: ${answer.length}|`), answer, Buffer.from('OK\r\n')]));
      else this.send(Buffer.from(`+${name}: ${answer}\r\nOK\r\n`, 'latin1'));
    }).catch(e => { this.hint(`The simulated Wi-Fi chip has a mistake: ${e.message}`); this.send(Buffer.from(`+${name}: ERROR\r\n`)); });
  }

  // ---------- lines of the simulator ----------
  /** Lines for this chip. Returns the others. */
  lines(all) { return all.split('\n').filter(l => !this.line(l)).join('\n'); }
  line(line) {
    const [kind, a, b, c, d, e] = line.split(' ');
    if (kind === 'N') this.route({ on: a === '1', internet: b === '1', rssi: +c, ssid: text(d.slice(1)), password: text(e.slice(1)) });
    else if (kind === 'c') this.visitor(+a, b, c);
    else if (kind === 'd') { if (a === '=') this.sockets.datagram(line); else for (const u of this.udp.values()) if (u.port === +a && (d === '-' || u.group === d)) this.packet(u, b, +c, Buffer.from(e || '', 'hex')); }
    else if (kind === 'y') this.sockets.neighbour(line);
    else if (kind === 'j') { if (this.own) { this.guest = true; this.say(`j ${this.ownIp}`); } }   // the phone of the page joins the own network
    else if (kind === 'J' && this.asked.has(a)) { this.asked.get(a)(b || ''); this.asked.delete(a); }
    else return kind === 'g';
    return true;
  }
  /** A question for the simulator, for example the address of another board. */
  ask(question) { return new Promise(done => { const id = `m${++this.flow}`; this.asked.set(id, done); this.say(`Q ${id} ${question}`); }); }

  // ---------- the network ----------
  show(n) { if (n === this.shown) return; this.shown = n; this.say(n === CONNECTED ? `L ${n} ${this.ip}` : `L ${n}`); }
  get ip() { return this.fixed?.[0] || `192.168.1.${Math.min(19 + this.number, 250)}`; }
  get there() { return this.router.on && this.router.ssid === this.wanted?.ssid; }
  get online() { return this.status === CONNECTED && this.router.internet; }
  route(router) {
    this.router = router;
    if (!this.wanted) return;
    if (!this.joined) return this.look();
    if (this.there && (!router.password || router.password === this.wanted.password)) return;
    // The router is gone, or it has another name or password now. The board looks for it again.
    const had = this.status === CONNECTED;
    this.joined = false; this.status = router.on || !had ? AWAY : LOST; this.show(this.status);
    for (const c of this.clients.values()) if (!c.visitor) this.drop(c);
    this.look();
  }
  look() { clearTimeout(this.timer); this.timer = setTimeout(() => this.found(), this.there ? FIND : SEARCH); }
  found() {
    const { router, wanted } = this;
    if (!this.there) {
      this.hint(`There is no Wi-Fi network with the name "${wanted.ssid}" here.`);
      if (this.status !== LOST) this.show(NOT_FOUND);
      return this.look();
    }
    if (router.password && router.password !== wanted.password) {
      this.hint('The Wi-Fi password in the sketch is not the password of the router.');
      this.status = AWAY; this.show(WRONG_PASSWORD);
      this.timer = setTimeout(() => this.look(), REFUSE);
      return;
    }
    this.joined = true; this.status = IDLE; this.show(AWAY);
    this.timer = setTimeout(() => { this.status = CONNECTED; this.show(CONNECTED); }, this.fixed ? 0 : ADDRESS);
  }
  leave() {
    clearTimeout(this.timer);
    this.wanted = null; this.joined = false; this.status = AWAY;
    for (const c of this.clients.values()) this.drop(c);
  }
  async address(name) {
    if (net.isIPv4(name)) return name;
    if (this.status !== CONNECTED) return '';
    if (/\.local\.?$/i.test(name)) return await this.ask(`mdns ${hex(name)}`);
    const own = this.sockets.names.get(name.toLowerCase());
    if (own) return own;
    return this.online ? await new Promise(done => dns.lookup(name, { family: 4 }, (e, a) => done(e ? '' : a))) : '';
  }

  // ---------- connections ----------
  free(map, from = 0) { let n = from; while (map.has(n)) n++; return n; }
  newClient(from, more) { const n = this.free(this.clients, from); this.clients.set(n, { n, id: 0, data: Buffer.alloc(0), open: false, told: false, ca: '', host: '', port: 0, ...more }); return n; }
  /** What sockets.mjs says about a connection or a message. */
  event([kind, id, , data]) {
    const it = this.flows.get(id);
    if (!it) return;
    if (kind === PACKET) return this.packet(it.udp, it.ip, it.port, data);
    if (kind === DATA) it.data = Buffer.concat([it.data, data]);
    else if (kind === END || kind === RESET) it.open = false;
  }
  /** The way to a server, or to a visitor. Returns '' or the reason why it did not work. */
  connect(c, request) {
    return new Promise(done => {
      const id = c.id = ++this.flow, timer = setTimeout(() => { this.drop(c); done('no no answer from the server'); }, PATIENCE);
      const end = why => { clearTimeout(timer); done(why); };
      this.flows.set(id, c);
      this.sockets.bridge(id, request, () => { c.open = true; end(''); }, why => { this.flows.delete(id); end(why || 'no the connection was closed'); });
    });
  }
  /** Ends the connection. What has arrived can still be read. */
  drop(c) { const s = this.sockets.flows.get(c.id); this.flows.delete(c.id); this.sockets.flows.delete(c.id); c.open = false; if (s) { s.gone = true; s.destroySoon(); } }
  close(n) {   // the next visitor can get the same number, so the server must forget it, too
    const c = this.clients.get(n), { server } = c || {};
    if (!c) return;
    this.drop(c); this.clients.delete(n);
    if (server) { server.waiting = server.waiting.filter(w => w !== n); if (server.now === n) server.now = -1; }
  }
  async open([n, host, port], secure) {
    const c = this.clients.get(+n);
    if (!c || this.status !== CONNECTED) return FAIL;
    this.drop(c);
    const name = [...this.sockets.names].find(([, a]) => a === host)?.[0] || host;
    Object.assign(c, { data: Buffer.alloc(0), told: false, host, port: +port });
    const why = await this.connect(c, `${secure ? 'tls' : 'tcp'} ${hex(name)} ${+port} ${secure && c.ca ? hex(c.ca) : '-'} ${PATIENCE} ${secure ? PATIENCE : 0}`);
    if (!why) return '';
    this.hint(`Connection to ${host}:${+port} failed: ${why.replace(/^\w+ /, '')}`);
    return FAIL;
  }
  write(c, data) {
    const s = c?.open && this.sockets.flows.get(c.id);
    if (!s) return FAIL;
    return new Promise(done => { const timer = setTimeout(done, PATIENCE, FAIL); s.write(data, e => { clearTimeout(timer); done(e ? FAIL : data.length); }); });
  }
  count(n) { const c = this.clients.get(+n); if (!c) return 0; if (!c.data.length && !c.open) c.told = true; return c.data.length; }
  take(n, most) {
    const c = this.clients.get(+n), data = c ? c.data.subarray(0, Math.max(0, +most || 0)) : Buffer.alloc(0);
    if (data.length) { c.data = c.data.subarray(data.length); this.sockets.took({ took: c.id, n: data.length }); }
    else this.count(n);
    return data;
  }

  // ---------- an update over Wi-Fi ----------
  /** Loads the file, and says how big it is, or what is wrong (a number below 0). The rest of the file comes while the sketch goes on. */
  async download(rest, all) {
    const { ota } = this, comma = rest.lastIndexOf(','), url = comma < 0 ? rest : rest.slice(0, comma), [, kind, host, port, path] = /^(https?):\/\/([^/:?#]+)(?::(\d+))?([^#]*)/i.exec(url) || [];
    if (!ota) return NO_FILE;
    if (!host) { this.hint(`OTAUpdate cannot use the address "${url}". It begins with http:// or https://.`); return ota.got = BAD_ADDRESS; }
    if (this.status !== CONNECTED) { this.hint('The download of the new sketch needs Wi-Fi first: WiFi.begin().'); return ota.got = NO_SERVER; }
    const safe = /s$/i.test(kind), to = +port || (safe ? 443 : 80), c = { data: Buffer.alloc(0), open: false };
    Object.assign(ota, { file: null, got: 0, path: comma < 0 ? '' : rest.slice(comma + 1) });
    const why = await this.connect(c, `${safe ? 'tls' : 'tcp'} ${hex(host)} ${to} ${safe && ota.ca ? hex(ota.ca) : '-'} ${PATIENCE} ${safe ? PATIENCE : 0}`);
    if (why) { this.hint(`Connection to ${host}:${to} failed: ${why.replace(/^\w+ /, '')}`); return ota.got = NO_SERVER; }
    this.sockets.flows.get(c.id)?.write(`GET ${path[0] === '/' ? path : `/${path}`} HTTP/1.1\r\nHost: ${host}${port ? `:${port}` : ''}\r\nUser-Agent: Arduino_UNO_R4_WiFi\r\nConnection: close\r\n\r\n`);
    const pieces = []; let size = 0;
    /** Waits for more. False: the connection has ended, or nothing came for a long time. */
    const more = async () => { for (const end = Date.now() + PATIENCE; !c.data.length; await new Promise(ok => setTimeout(ok, 10))) if (!c.open || Date.now() > end) return false; pieces.push(c.data); size += c.data.length; this.sockets.took({ took: c.id, n: c.data.length }); c.data = Buffer.alloc(0); return true; };
    let head = -1, begin;
    while (head < 0 && size < 16384 && await more()) head = (begin = Buffer.concat(pieces)).indexOf('\r\n\r\n');
    const words = head < 0 ? '' : begin.subarray(0, head).toString('latin1'), [, code] = /^HTTP\/1\.\d (\d+)/.exec(words) || [], length = +(/^content-length: *(\d+)/im.exec(words)?.[1] || 0), end = wrong => { this.drop(c); return ota.got = wrong; };
    if (code !== '200') { this.hint(code ? `The server ${host} answers with the number ${code} and not with the new sketch.${code[0] === '3' ? ' OTAUpdate does not go to another address.' : ''}` : `${host} does not answer like a web server.`); return end(code ? NO_PAGE : BAD_ANSWER); }
    if (!length || length > MOST) { this.hint(`The server ${host} ${length ? 'sends a file that is too big for this board.' : 'does not say how big the file is (Content-Length), and OTAUpdate needs that.'}`); return end(BAD_ANSWER); }
    pieces.splice(0, pieces.length, begin.subarray(head + 4)); size -= head + 4; ota.got = Math.min(size, length - 1);
    const rest_ = (async () => {
      while (size < length && await more()) ota.got = Math.min(size, length - 1);
      if (this.ota !== ota) return this.drop(c);
      const file = Buffer.concat(pieces).subarray(0, length);
      if (file.length < length) { this.hint(`The connection to ${host} ended before the new sketch was complete: ${file.length} of ${length} bytes came.`); return end(STOPPED); }
      if (!isForUs(file)) { this.hint('This file is not an update for the Uno R4 WiFi. It needs the file that ends with .ota: open the new sketch here, and choose More, Save the program for an update (.ota).'); return end(BAD_MAGIC); }
      ota.file = file; end(length);
    })();
    if (all) await rest_;
    return ota.got < 0 ? ota.got : length;
  }

  // ---------- servers ----------
  server(port) { return [...this.servers.values()].find(s => s.port === port); }
  /** Somebody comes to a server of the sketch: a browser, the phone of the page or another board. */
  visitor(port, number, from) {
    const server = this.server(port);
    if (!server) return;
    const n = this.newClient(1000, { visitor: true, server, open: true, host: from || (this.own ? '192.168.4.2' : '192.168.1.2'), port: 50000 + +number % 10000 }), c = this.clients.get(n);
    server.waiting.push(n);
    this.connect(c, `accept ${number} ${this.own ? this.ownIp : this.ip}`).then(why => { if (why) c.open = false; });
    setTimeout(() => { if (server.waiting.includes(n) && c.data.length) this.hint('Somebody opened the web page of the board, but the sketch does not answer. Does loop() call server.available() often, without a long delay()?'); }, 4000).unref();
  }
  endServer(n) { const s = this.servers.get(n); if (!s) return; this.servers.delete(n); this.say(`o ${s.port}`); for (const w of s.waiting) this.close(w); }
  /** server.available(): the same visitor again until it is gone and the sketch knows that, then the next one who has said something. */
  next(server) {
    const now = this.clients.get(server?.now);
    if (now && (now.open || now.data.length || !now.told)) return server.now;
    for (const n of [...server?.waiting || []]) {
      const c = this.clients.get(n);
      if (c.data.length) { server.waiting.splice(server.waiting.indexOf(n), 1); return server.now = n; }
      if (!c.open) this.close(n);
    }
    return -1;
  }

  // ---------- messages with UDP ----------
  begin(port, group = '') { port = +port || 40000 + Math.floor(Math.random() * 9000); const n = this.free(this.udp); this.udp.set(n, { port, group, to: null, out: [], came: [], now: null }); return n; }
  stopUdp(n) { this.udp.delete(n); for (const [id, f] of this.flows) if (f.udp && ![...this.udp.values()].includes(f.udp)) { this.flows.delete(id); this.sockets.flows.get(id)?.close(); this.sockets.flows.delete(id); } }
  packet(u, ip, port, data) { if (u.came.length < 32) u.came.push({ ip, port, data: Buffer.from(data) }); }
  sendUdp(u) {
    const data = Buffer.concat(u?.out || []), to = u?.to;
    if (!to || this.status !== CONNECTED) return FAIL;
    u.out = [];
    const near = +to.ip.split('.')[0] >= 224 || /^192\.168\./.test(to.ip);
    if (!near && !this.router.internet) return FAIL;
    if (to.port === 123 && !near && data.length >= 48) { this.packet(u, to.ip, 123, timeAnswer(data)); return ''; }
    let [id] = [...this.flows].find(([, f]) => f.udp === u && f.ip === to.ip && f.port === to.port) || [];
    if (!id) { id = ++this.flow; this.flows.set(id, { udp: u, ip: to.ip, port: to.port }); this.sockets.openUdp(id, to.ip, to.port); }
    this.sockets.flows.get(id)?.packet(data, u.port);
    return '';
  }
}

const u = (m, n) => m.udp.get(+n);
const ownFirmware = 'OTAUpdate without the name of a file updates the Wi-Fi chip itself. The simulated one has the newest version already. For a new sketch, write a name: ota.begin("/update.bin");';
/** The commands. this: the modem. They get the values after "=", and return a value, bytes, or FAIL. */
const commands = {
  // an update over Wi-Fi: the library OTAUpdate
  OTABEGIN([path]) { if (!path) { this.hint(ownFirmware); return FAIL; } this.ota = { ca: '', path: '', file: null, got: 0 }; return 0; },
  OTASETCAROOT(_, { data }) { if (!this.ota) return FAIL; this.ota.ca = data ? data.toString() : ''; },
  OTADOWNLOAD(_, { rest }) { return this.download(rest, true); },
  OTADOWNLOADSTART(_, { rest }) { return this.download(rest, false); },
  OTADOWNLOADPROGRESS() { return this.ota ? this.ota.got : NO_FILE; },
  OTAVERIFY() {
    const { ota } = this;
    if (!ota?.file) return ota?.got < 0 ? ota.got : NO_FILE;
    ota.program = unpack(ota.file);
    if (ota.program) return 0;
    this.hint('The new sketch is not complete, so the board does not take it.');
    return ota.file.readUInt32LE(0) !== ota.file.length - 8 ? BAD_LENGTH : BAD_SUM;
  },
  /** The board gets the new sketch and restarts. So the old one never hears an answer. */
  OTAUPDATE([path]) {
    if (!path) { this.hint(ownFirmware); return FAIL; }
    const program = this.ota?.program || (this.ota?.file && unpack(this.ota.file));
    if (!program || path !== this.ota.path) { this.hint(program ? `ota.update() wants the file "${path}", but the download is in "${this.ota.path}".` : 'ota.update() has no new sketch yet. First come ota.download() and ota.verify().'); return NO_FILE; }
    this.renew(program);
    return new Promise(() => {});
  },
  OTARESET() { this.ota = null; },
  SOFTRESETWIFI() { this.reset(); },
  FWVERSION: () => VERSION,
  FWVERSION_U32: () => String.fromCharCode(...VERSION.split('.').map(Number)),
  WIFIMODE([mode], { how }) {
    if (how === '?') return this.mode;
    if (+mode !== 2 && this.own) commands.DISCONNECTSOFTAP.call(this);
    if (+mode === 2 && this.mode === 1) { this.leave(); this.show(OFF); }
    this.mode = +mode;
  },
  BEGINSTA(values, { rest }) {
    const comma = rest.indexOf(','), ssid = comma < 0 ? rest : rest.slice(0, comma), password = comma < 0 ? '' : rest.slice(comma + 1);
    if (values.length > 2) this.hint('The name or the password of the Wi-Fi has a comma. The two chips of this board use commas between them, so this may fail on a real board. Nobody checked it.');
    if (!ssid || Buffer.byteLength(ssid) > 32) { this.hint(ssid ? 'The name of a Wi-Fi network has at most 32 letters.' : 'WiFi.begin() needs the name of a network.'); return FAIL; }
    if (password && password.length < 8) this.hint('A Wi-Fi password has at least 8 letters.');
    this.leave(); this.wanted = { ssid, password }; this.show(AWAY); this.look();
  },
  GETSTATUS() { return this.mode === 2 ? this.own ? this.guest ? OWN_WITH_GUEST : OWN : IDLE : this.mode ? this.status : IDLE; },
  DISCONNECT() { this.leave(); if (this.mode === 1) this.show(AWAY); },
  IPSTA([which]) {
    if (this.status !== CONNECTED) return '0.0.0.0';
    const [, gateway, mask, dns1, dns2] = this.fixed || [], router = '192.168.1.1';
    return [this.ip, gateway || router, mask || '255.255.255.0', dns1 || router, dns2 || '0.0.0.0'][+which] || '0.0.0.0';
  },
  SETIP(all) { this.fixed = net.isIPv4(all[0]) && all[0] !== '0.0.0.0' ? all : null; if (this.status === CONNECTED) this.say(`L ${CONNECTED} ${this.ip}`); },
  SOFTAPCONFIG([ip]) { if (net.isIPv4(ip)) this.ownIp = ip; },
  HOSTNAME(_, { rest }) { this.name = rest; this.hint('WiFi.setHostname() waits for 10 seconds: version 1.6.0 of the library WiFiS3 looks for another answer than it gets. The simulator does not use the name.'); },
  MACSTA() { return `02:5A:5E:00:00:${this.number.toString(16).padStart(2, '0').toUpperCase()}`; },
  MACSOFTAP() { return `02:5A:5E:00:00:${(this.number + 1).toString(16).padStart(2, '0').toUpperCase()}`; },
  GETSSID() { return Buffer.from(this.joined ? this.wanted.ssid : ''); },
  GETBSSID() { return this.joined ? ROUTER : FAIL; },
  GETRSSI() { return this.status === CONNECTED ? Math.round(this.router.rssi) : 0; },
  async WIFISCAN() {
    await new Promise(done => setTimeout(done, SCAN));
    const r = this.router;
    return Buffer.from(r.on ? `${r.ssid} | ${ROUTER} | ${Math.round(r.rssi)} | 6 | ${r.password ? 'WPA2' : 'open'}\r\n` : '');
  },
  async HOSTBYNAME(_, { rest }) { return await this.address(rest) || FAIL; },
  GETTIME() { return this.online ? Math.floor(Date.now() / 1000) : 0; },
  PING() { this.hint('WiFi.ping() is not simulated, so it says -4 (WL_PING_ERROR). To see if a server answers, connect to it with WiFiClient.'); return -4; },

  // the own network
  BEGINSOFTAP([ssid, password, channel]) {
    if (!ssid || Buffer.byteLength(ssid) > 32) { this.hint('WiFi.beginAP() needs a name with 1 to 32 letters.'); return FAIL; }
    if (password && (password.length < 8 || password.length > 63)) { this.hint('WiFi.beginAP(): the password needs 8 to 63 letters. Without a password the network is open.'); return FAIL; }
    this.own = { ssid, password, channel: +channel || 1 }; this.guest = false;
    this.say(`A s${hex(ssid)} p${hex(password || '')}`);
    return 1;
  },
  DISCONNECTSOFTAP() { if (this.own) this.say('A'); this.own = null; this.guest = false; },
  GETSOFTAPSSID() { return Buffer.from(this.own?.ssid || ''); },
  IPSOFTAP() { return this.own ? this.ownIp : '0.0.0.0'; },

  // connections
  BEGINCLIENT() { return this.newClient(0); },
  CLIENTCONNECTNAME(v) { return this.open(v); }, CLIENTCONNECT(v) { return this.open(v); },
  CLIENTSEND([n], { data }) { return this.write(this.clients.get(+n), data); },
  AVAILABLE([n]) { return this.count(n); },
  CLIENTRECEIVE([n, most]) { return this.take(n, most); },
  PEEK([n]) { return this.clients.get(+n)?.data[0] ?? -1; },
  FLUSH() {},
  CLIENTCLOSE([n]) { this.close(+n); },
  CLIENTCONNECTED([n]) { const c = this.clients.get(+n); this.count(n); return +!!(c && (c.open || c.data.length)); },
  async REMOTEIP([n]) { const c = this.clients.get(+n); return c?.host && await this.address(c.host) || '0.0.0.0'; },
  REMOTEPORT([n]) { return this.clients.get(+n)?.port || 0; },

  // servers
  BEGINSERVER([port]) {
    if (this.server(+port)) { this.hint(`Two servers of the sketch use port ${+port}. Only the first one works.`); return FAIL; }
    const n = this.free(this.servers);
    this.servers.set(n, { port: +port, waiting: [], now: -1 }); this.say(`O ${+port}`);
    return n;
  },
  SERVERAVAILABLE([n]) { return this.next(this.servers.get(+n)); },
  SERVERACCEPT([n]) { const s = this.servers.get(+n); return s?.waiting.length ? s.waiting.shift() : -1; },
  async SERVERWRITE([n], { data }) { const s = this.servers.get(+n); for (const c of [...this.clients.values()]) if (s && c.server === s) await this.write(c, data); return s ? data.length : FAIL; },
  SERVEREND([n]) { this.endServer(+n); },

  // messages with UDP
  UDPBEGIN([port]) { return this.begin(port); }, UDPBEGINMULTI([port, group]) { return this.begin(port, group); },
  UDPBEGINPACKETIP([n, port, ip]) { const s = u(this, n); if (!s || this.status !== CONNECTED) return FAIL; s.to = { ip, port: +port }; s.out = []; },
  async UDPBEGINPACKETADD([n, port, name]) {
    const s = u(this, n), ip = +port === 123 && this.online && timeServer.test(name) ? TIME : await this.address(name);
    if (!s || !ip || this.status !== CONNECTED) return FAIL;
    s.to = { ip, port: +port }; s.out = [];
  },
  BEGINPACKETMULTI([n]) { const s = u(this, n); if (!s?.group || this.status !== CONNECTED) return FAIL; s.to = { ip: s.group, port: s.port }; s.out = []; },
  UDPWRITE([n], { data }) { const s = u(this, n); if (!s?.to) return FAIL; s.out.push(Buffer.from(data)); return data.length; },
  UDPENDPACKET([n]) { return this.sendUdp(u(this, n)); },
  UDPPARSE([n]) { const s = u(this, n); if (!s) return 0; s.now = s.came.shift() || null; return s.now?.data.length || 0; },
  UDPAVAILABLE([n]) { return u(this, n)?.now?.data.length || 0; },
  UDPREAD([n, most]) { const now = u(this, n)?.now, data = now ? now.data.subarray(0, Math.max(0, +most || 0)) : Buffer.alloc(0); if (now) now.data = now.data.subarray(data.length); return data; },
  UDPPEEK([n]) { return u(this, n)?.now?.data[0] ?? -1; },
  UDPFLUSH() {},
  UDPREMOTEIP([n]) { return u(this, n)?.now?.ip || '0.0.0.0'; }, UDPREMOTEPORT([n]) { return u(this, n)?.now?.port || 0; },
  UDPSTOP([n]) { this.stopUdp(+n); },

  // the same with TLS. Without setCACert(), the certificates that come with Node.js take the place of the list in the real chip
  SSLBEGINCLIENT() { return this.newClient(2000); },
  SETCAROOT([n], { data }) { const c = this.clients.get(+n); if (!c) return FAIL; c.ca = data ? data.toString() : ''; },
  SSLCLIENTCONNECTNAME(v) { return this.open(v, true); }, SSLCLIENTCONNECT(v) { return this.open(v, true); }
};
for (const [ssl, usual] of Object.entries({ SSLCLIENTSEND: 'CLIENTSEND', SSLAVAILABLE: 'AVAILABLE', SSLCLIENTRECEIVE: 'CLIENTRECEIVE', SSLPEEK: 'PEEK', SSLCLIENTFLUSH: 'FLUSH', SSLCLIENTCLOSE: 'CLIENTCLOSE', SSLCLIENTCONNECTED: 'CLIENTCONNECTED', SSLREMOTEIP: 'REMOTEIP', SSLREMOTEPORT: 'REMOTEPORT' })) commands[ssl] = commands[usual];
