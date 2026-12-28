// The phone of the page. It talks to the board with Bluetooth: Bluetooth Serial, or BLE like a scanner app. And it has a browser: in the
// network of the router, or in the own network of the board after "Join". Then it looks for a page that opens by itself (captive portal).
// The lines "b ..." are explained in runtime/src/bluetooth.cpp. Boards in other windows can see each other, too.
import { readDns, writeDns } from './names.mjs';

const boards = new Map();   // address → phone of that board: what a scan finds
let connections = 0;
const text = hex => Buffer.from(hex === '-' || !hex ? '' : hex, 'hex').toString();
const hexOf = s => Buffer.from(s).toString('hex') || '-';
const probe = 'connectivitycheck.gstatic.com';   // the server that Android phones ask, from its res/values/config.xml
const properties = { read: 1, write: 2, notify: 4, indicate: 16, quickWrite: 32 };
const names = { '1800': 'Generic Access', '180a': 'Device Information', '180d': 'Heart Rate', '180f': 'Battery', '181a': 'Environmental Sensing', '1815': 'Automation IO', '2a19': 'Battery Level', '2a37': 'Heart Rate', '2a6e': 'Temperature', '2a6f': 'Humidity', '2a29': 'Manufacturer', '2a24': 'Model', '2a00': 'Device Name',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e': 'Nordic UART', '6e400002-b5a3-f393-e0a9-e50e24dcca9e': 'UART: to the board', '6e400003-b5a3-f393-e0a9-e50e24dcca9e': 'UART: from the board' };
const short = uuid => uuid.endsWith('-0000-1000-8000-00805f9b34fb') ? uuid.startsWith('0000') ? uuid.slice(4, 8) : uuid.slice(0, 8) : uuid;

export class Phone {
  /** session: gives send(line), mask(text), cover(buffer), pieces(show), changed(), number. For Wi-Fi: own() the network of the board, home() its address at the router, called() its name, doors(), dial(port, from) */
  constructor(session) { this.session = session; this.phoneAddress = `5e:4d:3c:2b:1a:${String(session.number).padStart(2, '0')}`; this.near = -48; this.visible = true; this.reset(); }
  /** The board starts again. */
  reset() {
    this.stopScan();
    boards.delete(this.address);
    const n = this.session.number, two = v => v.toString(16).padStart(2, '0');
    this.address = `02:5a:5e:00:00:${two(n + 2)}`;   // the same that BLEDevice::getAddress() says on the board
    if (this.peer) this.leave();
    for (const [id, client] of this.guests || []) client.send(`o ${id}`);
    this.guests = new Map();   // boards that are connected to this board: connection → their phone object
    this.adverts = null; this.services = new Map(); this.characteristics = new Map(); this.serial = null; this.link = null; this.code = null; this.chat = ''; this.hear = null; this.note = '';
    this.sending = []; this.leaveNetwork();
  }
  send(line) { this.session.send(`b ${line}`); }

  /** From the sketch. */
  line(line) {
    const [kind, a, b, c, d, e, f] = line.split(' ');
    if (kind === 'A') { this.adverts = { name: text(a), uuids: b === '-' ? [] : b.split(','), manufacturer: c, connectable: d === '1', data: e, raw: `${a} ${b} ${c} ${d} ${e}` }; boards.set(this.address, this); }
    else if (kind === 'a') { this.adverts = null; boards.delete(this.address); }
    else if (kind === 'S') this.services.set(a, { number: a, uuid: b, line: line.slice(2) });
    else if (kind === 'H') this.characteristics.set(+a, { handle: +a, service: b, uuid: c, can: +d, switchable: e === '1', label: text(f), value: null, on: 0, count: 0, line: line.slice(2) });
    else if (kind === 'X') { for (const [n, s] of this.services) if (!a || s.uuid === a) { this.services.delete(n); for (const [h, x] of this.characteristics) if (x.service === n) this.characteristics.delete(h); } }
    else if (kind === 'V' || kind === 'N') {
      const guest = this.guests.get(+a);
      if (guest) return guest.send(line);
      const x = this.characteristics.get(+b);
      if (x && this.link?.id === +a) { x.value = this.session.cover(Buffer.from(c === '-' ? '' : c, 'hex')); x.count++; x.asked = false; }
    }
    else if (kind === 'w') this.guests.get(+a)?.send(line);
    else if (kind === 'D') this.ready(+a);
    else if (kind === 'k') { const guest = this.guests.get(+a); if (guest) { guest.send(`o ${a}`); guest.peer = null; this.guests.delete(+a); } else if (this.link?.id === +a) { this.link = null; this.note = 'The board ended the connection.'; } }
    else if (kind === 'C') { this.serial = { name: text(a), pin: b === '1' }; }
    else if (kind === 'c') { this.serial = null; if (this.link?.kind === 'serial') { this.link = null; this.note = 'Bluetooth Serial is off.'; } }
    else if (kind === 'T' && a === undefined) { if (this.link) this.link.open = true; this.code = null; }   // now the board has the connection
    else if (kind === 'T') this.hear?.(this.decoder.decode(Buffer.from(a, 'hex'), { stream: true }));
    else if (kind === 'K') { if (this.link?.kind === 'serial') { this.link = null; this.code = null; this.note = this.serial?.pin ? 'The board did not accept the connection. Check the PIN.' : 'The board ended the connection.'; } }
    else if (kind === 'P') this.code = a;
    else if (kind === '?') { if (a === '1') this.scan(); else this.stopScan(); }
    // The board connects to another board.
    else if (kind === 'E') this.visit(a);
    else if (kind === 'e') this.leave(+a);
    else if (kind === 'r') this.peer?.phone.send(`R ${a} ${b}`);
    else if (kind === 'm') this.peer?.phone.send(`W ${a} ${b} ${c} ${d}`);
    else if (kind === 's') this.peer?.phone.send(`s ${a} ${b} ${c}`);
    this.session.changed();
  }

  // ---------- from board to board ----------
  scan() {
    this.stopScan();
    let turn = 0;
    const look = () => {
      for (const [address, other] of boards) if (other !== this && other.adverts) this.send(`F ${address} ${-55 - (turn % 3)} ${other.adverts.raw.replace(/^(\S+) (\S+) (\S+) (\S+) (\S+)$/, '$1 $2 $3 $4 $5')}`);
      if (this.visible) this.send(`F ${this.phoneAddress} ${this.near + turn % 3 - 1} ${hexOf('Simulator-Phone')} - - 0 -`);
      turn++;
    };
    setTimeout(() => { if (this.scanner) look(); }, 120);
    this.scanner = setInterval(look, 700);
  }
  stopScan() { clearInterval(this.scanner); this.scanner = null; }
  visit(address) {
    const other = boards.get(address);
    if (!other?.adverts?.connectable) return this.send('E -');
    const id = ++connections;
    this.peer = { id, phone: other };
    other.guests.set(id, this); other.adverts = null; boards.delete(address);   // a board stops advertising when somebody is connected
    other.send(`O ${id} ${this.address} 517`); other.session.changed();
    if (!other.session.real?.()) other.ready(id);   // the real firmware must be asked for its table first. Then it says "D"
  }
  /** Another board, which is connected to this one, gets the table of this board. */
  ready(id) {
    const guest = this.guests.get(id);
    if (!guest) return;
    for (const s of this.services.values()) guest.send(`G S ${s.line}`);
    for (const c of this.characteristics.values()) guest.send(`G H ${c.line}`);
    guest.send(`E ${id}`);
  }
  leave() { const p = this.peer; if (!p) return; this.peer = null; p.phone.guests.delete(p.id); p.phone.send(`o ${p.id}`); }

  // ---------- Wi-Fi ----------
  /** every: a DNS server in the sketch says that all names lead to the board. */
  leaveNetwork() { this.wifi = null; this.page = null; this.webNote = ''; this.every = false; this.waiting?.(null); }
  /** An answer of the board. j address: the phone is in its network. g hex: the DNS server of the sketch */
  heard(kind, a) { if (this.waiting && this.waits === kind) this.waiting(a); }
  answer(kind, line, ms) {
    this.waiting?.(null);
    return new Promise(ok => {
      const end = a => { clearTimeout(timer); if (this.waiting === end) this.waiting = null; ok(a); }, timer = setTimeout(end, ms, null);
      this.waits = kind; this.waiting = end; this.session.send(line);
    });
  }
  /** Asks the DNS server of the sketch. Returns an address, '' when it does not know the name, or null without an answer. */
  async lookUp(name) {
    for (let turn = 0; turn < 2; turn++) {
      const id = 1 + Math.floor(Math.random() * 65000), said = await this.answer('g', `g ${writeDns({ id, questions: [{ name, type: 1 }] }).toString('hex')}`, 2000), m = said && readDns(Buffer.from(said, 'hex'));
      if (m?.answer && m.id === id) return m.records.find(r => r.type === 1)?.data || '';
    }
    return null;
  }
  /** Joins the own network of the board. Then it does what an Android phone does: it asks a server of Google for a page that is always empty. Another
   *  answer means "this network has a page for you". Source: Android, CaptivePortalProbeResult.java: 204 is the internet, 200 to 399 is such a page. */
  async join() {
    const net = this.session.own();
    if (!net) return;
    this.leaveNetwork();
    const mine = this.wifi = { name: net.ssid, at: '' }, say = text => { if (this.wifi === mine) this.webNote = text; this.session.changed(); };
    say('The phone joins the network …');
    const at = await this.answer('j', 'j', 15000);
    if (this.wifi !== mine) return;
    if (!at) { this.wifi = null; this.webNote = 'The phone could not join the network of the board.'; return this.session.changed(); }
    mine.at = at;
    const by = `Open it yourself: http://${at}`, ip = await this.lookUp(probe);
    if (this.wifi !== mine) return;
    if (ip === null) return say(`The phone is in the network. No page opens by itself, because the board has no DNS server. ${by}`);
    if (!ip) return say('The phone is in the network. No page opens by itself: the DNS server of the sketch knows only one name. With "*" it knows all names.');
    if (ip !== at) return say(`The phone is in the network. No page opens by itself: the DNS server of the sketch sends the phone to ${ip}, but the board is at ${at}.`);
    this.every = true;
    if (!this.session.doors().some(d => d.port === 80)) return say('The phone is in the network. No page opens by itself, because the board has no web server at port 80.');
    const got = await this.get('/generate_204', probe);
    if (this.wifi !== mine) return;
    if (!got) return say('The phone is in the network and asked the web server of the board, but got no answer. Does loop() call server.handleClient()?');
    if (got.status === 204) return say('The phone is in the network. No page opens by itself: with the answer 204, the board says that the internet is here.');
    if (got.status < 200 || got.status > 399) return say(`The phone is in the network. No page opens by itself: the phone asked for ${probe}/generate_204, and the board answered ${got.status}. With server.onNotFound(), the sketch can send every address to its page. ${by}`);
    const [, host = at, port = 80, path = '/'] = /^http:\/\/([^/:]+)(?::(\d+))?(\/.*)?$/i.exec(got.location) || [, probe, 80, got.location?.startsWith('/') ? got.location : '/generate_204'];
    this.show(port, path, host); say('The board has a page for everybody who joins its network, so the phone opened it.');
  }
  get(path, host) {
    return new Promise(ok => {
      const s = this.session.dial(80, '192.168.4.2'), end = v => { clearTimeout(timer); s?.destroy(); ok(v); }, timer = setTimeout(end, 8000, null);
      if (!s) return end(null);
      let head = '';
      s.on('error', () => end(null)); s.on('close', () => end(null));
      s.on('data', d => { head += d.toString('latin1'); const m = /^HTTP\/1\.\d (\d+)[^]*?\r?\n\r?\n/.exec(head); if (m) end({ status: +m[1], location: /^location:[ \t]*(\S+)/im.exec(m[0])?.[1] }); else if (head.length > 20000) end(null); });
      s.write(`GET ${path} HTTP/1.1\r\nHost: ${host}\r\nUser-Agent: Mozilla/5.0 (X11; Linux x86_64) SimulatorPhone\r\nConnection: close\r\n\r\n`);
    });
  }
  show(port, path, host) { this.page = { port: +port, path, text: `http://${host}${+port === 80 ? '' : `:${port}`}${path}`, turn: (this.page?.turn || 0) + 1 }; }
  /** The browser of the phone: an address with a number or a name. */
  async open(value) {
    const said = String(value || '').trim(), [, safe, name = '', port = 80, path = '/'] = /^(?:http(s)?:\/\/)?([^/:\s]+)(?::(\d{1,5}))?(\/\S*)?$/i.exec(said) || [];
    const no = text => { this.page = null; this.webNote = text; this.session.changed(); }, { session } = this;
    if (!name) return no(`"${said.slice(0, 60)}" is no address. Write for example http://192.168.4.1`);
    if (safe) return no('Web servers in sketches have no encryption. Write http:// and not https://');
    const at = this.wifi ? this.wifi.at : session.home(), called = session.called();
    if (!at) return no(this.wifi ? 'The phone is not in the network yet.' : session.own() ? 'The phone is not in the network of the board. Click "Join" first.' : 'The board is in no network now, so the phone cannot find it.');
    const mine = called && name.toLowerCase() === `${called}.local`.toLowerCase(), other = !this.wifi && name !== at && !mine && session.other(name);   // a board in another window, at the same router
    const ip = other ? other.ip : /^[\d.]+$/.test(name) ? name : /\.local$/i.test(name) ? mine ? at : '' : this.wifi ? await this.lookUp(name) : '';
    if (!ip) return no(/\.local$/i.test(name) ? called ? `Nobody here has the name ${name}. This board is ${called}.local.` : `Nobody here has the name ${name}. The sketch gives it to the board with MDNS.begin().` : `The phone does not find ${name}. It opens only pages of this board: http://${called ? `${called}.local` : at}`);
    if (ip !== at && !other) return no(`There is no board at ${ip}. This board has the address ${at}.`);
    if (!(other ? other.doors : session.doors()).some(d => d.port === +port)) return no(`The board has no web server at port ${port}.`);
    this.webNote = ''; this.show(port, path, name); this.page.door = other ? other.doors.find(d => d.port === +port) : null; session.changed();
  }

  // ---------- from the page ----------
  do({ what, kind, handle, uuid, value, hex, pin }) {
    if (what === 'join') return void this.join();
    if (what === 'open') return void this.open(value);
    if (what === 'close') { this.page = null; return this.session.changed(); }
    this.note = '';
    const x = this.characteristics.get(+handle) || [...this.characteristics.values()].find(c => short(c.uuid) === uuid), id = this.link?.id;
    if (what === 'connect' && kind === 'ble' && this.adverts?.connectable) {
      this.link = { kind: 'ble', id: ++connections, name: this.adverts.name };
      this.adverts = null; boards.delete(this.address);
      for (const c of this.characteristics.values()) Object.assign(c, { value: null, on: 0, count: 0, asked: false });
      this.send(`O ${this.link.id} ${this.phoneAddress} 517`);
    } else if (what === 'connect' && kind === 'serial' && this.serial) {
      this.link = { kind: 'serial', name: this.serial.name, open: false }; this.chat = ''; this.decoder = new TextDecoder();
      const chat = this.link; this.hear = this.session.pieces(t => { if (this.link === chat) { this.chat = (this.chat + t).slice(-20000); this.session.changed(); } });
      this.send(`T 1 ${this.phoneAddress} ${hexOf(String(pin || ''))}`);
    } else if (what === 'disconnect' && this.link) { this.send(this.link.kind === 'ble' ? `o ${id}` : 'T 0'); this.link = null; this.code = null; }
    else if (what === 'say' && this.link?.kind === 'serial') this.send(`t ${hexOf(String(value).slice(0, 500))}`);
    else if (what === 'read' && x) { x.asked = true; this.send(`R ${id} ${x.handle}`); }
    else if (what === 'write' && x) {
      const data = hex ? Buffer.from(String(value).replace(/[^0-9a-f]/gi, ''), 'hex') : Buffer.from(String(value).slice(0, 500));
      x.value = data; x.count++; this.send(`W ${id} ${x.handle} ${data.toString('hex') || '-'} ${x.can & properties.write ? 1 : 0}`);
    } else if (what === 'listen' && x) {
      if (!x.switchable) this.note = 'This characteristic has no BLE2902 descriptor, so the phone cannot switch its messages on.';
      else { x.on = x.on ? 0 : x.can & properties.notify ? 1 : 2; this.send(`s ${id} ${x.handle} ${x.on}`); }
    } else if (what === 'near') this.near = Math.max(-100, Math.min(-30, +value || -48));
    else if (what === 'visible') this.visible = !!value;
    this.session.changed();
  }
  /** What the page shows. */
  get view() {
    const say = v => v === null ? null : { hex: v.toString('hex').replace(/(..)(?=.)/g, '$1 '), text: /^[\x20-\x7e\u00a0-\uffff\n\r\t]*$/.test(v.toString()) ? this.session.mask(v.toString()) : null, number: [1, 2, 4].includes(v.length) ? v.readUIntLE(0, v.length) : null };
    const own = this.session.own?.(), page = this.page, door = page && (page.door || this.session.doors().find(d => d.port === page.port)), at = this.wifi ? this.wifi.at : this.session.home?.();
    return {
      web: { own: own ? { name: this.session.mask(own.ssid), locked: !!own.password } : null, joined: !!this.wifi?.at, note: this.webNote, at: at || '', address: at ? `http://${this.session.called() ? `${this.session.called()}.local` : at}` : '',
        page: door?.address ? { address: door.address, path: page.path, text: page.text, turn: page.turn } : null },
      finds: [...(this.adverts ? [{ kind: 'ble', name: this.session.mask(this.adverts.name), uuids: this.adverts.uuids.map(short), connectable: this.adverts.connectable }] : []), ...(this.serial && this.link?.kind !== 'serial' ? [{ kind: 'serial', name: this.session.mask(this.serial.name), pin: this.serial.pin }] : [])],
      link: this.link && { kind: this.link.kind, name: this.session.mask(this.link.name), open: this.link.kind === 'ble' || this.link.open }, code: this.code, note: this.note, chat: this.link?.kind === 'serial' ? this.chat : '', near: this.near, visible: this.visible,
      services: this.link?.kind !== 'ble' ? [] : [...this.services.values()].map(s => ({ uuid: short(s.uuid), name: names[short(s.uuid)] || '', characteristics: [...this.characteristics.values()].filter(c => c.service === s.number).map(c => ({ handle: c.handle, uuid: short(c.uuid), name: c.label || names[short(c.uuid)] || '',
        can: Object.keys(properties).filter(p => c.can & properties[p]), on: c.on, value: say(c.value), count: c.count })) }))
    };
  }
}
