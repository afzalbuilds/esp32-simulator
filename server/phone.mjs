// The phone of the page. It talks to the board with Bluetooth: Bluetooth Serial, or BLE like a scanner app.
// The lines "b ..." are explained in runtime/src/bluetooth.cpp. Boards in other windows can see each other, too.
const boards = new Map();   // address → phone of that board: what a scan finds
let connections = 0;
const text = hex => Buffer.from(hex === '-' || !hex ? '' : hex, 'hex').toString();
const hexOf = s => Buffer.from(s).toString('hex') || '-';
const properties = { read: 1, write: 2, notify: 4, indicate: 16, quickWrite: 32 };
const names = { '1800': 'Generic Access', '180a': 'Device Information', '180d': 'Heart Rate', '180f': 'Battery', '181a': 'Environmental Sensing', '1815': 'Automation IO', '2a19': 'Battery Level', '2a37': 'Heart Rate', '2a6e': 'Temperature', '2a6f': 'Humidity', '2a29': 'Manufacturer', '2a24': 'Model', '2a00': 'Device Name',
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e': 'Nordic UART', '6e400002-b5a3-f393-e0a9-e50e24dcca9e': 'UART: to the board', '6e400003-b5a3-f393-e0a9-e50e24dcca9e': 'UART: from the board' };
const short = uuid => uuid.endsWith('-0000-1000-8000-00805f9b34fb') ? uuid.startsWith('0000') ? uuid.slice(4, 8) : uuid.slice(0, 8) : uuid;

export class Phone {
  /** session: gives send(line), mask(text), cover(buffer), pieces(show), changed(), number */
  constructor(session) { this.session = session; this.phoneAddress = `5e:4d:3c:2b:1a:${String(session.number).padStart(2, '0')}`; this.near = -48; this.visible = true; this.reset(); }
  /** The board starts again. */
  reset() {
    this.stopScan();
    boards.delete(this.address);
    const n = this.session.number, two = v => v.toString(16).padStart(2, '0');
    this.address = `02:5a:5e:00:${this.session.real?.() ? `00:${two(n + 2)}` : `02:${two(n)}`}`;   // the same that BLEDevice::getAddress() says on the board
    if (this.peer) this.leave();
    for (const [id, client] of this.guests || []) client.send(`o ${id}`);
    this.guests = new Map();   // boards that are connected to this board: connection → their phone object
    this.adverts = null; this.services = new Map(); this.characteristics = new Map(); this.serial = null; this.link = null; this.code = null; this.chat = ''; this.hear = null; this.note = '';
    this.sending = [];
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

  // ---------- from the page ----------
  do({ what, kind, handle, uuid, value, hex, pin }) {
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
    return {
      finds: [...(this.adverts ? [{ kind: 'ble', name: this.session.mask(this.adverts.name), uuids: this.adverts.uuids.map(short), connectable: this.adverts.connectable }] : []), ...(this.serial && this.link?.kind !== 'serial' ? [{ kind: 'serial', name: this.session.mask(this.serial.name), pin: this.serial.pin }] : [])],
      link: this.link && { kind: this.link.kind, name: this.session.mask(this.link.name), open: this.link.kind === 'ble' || this.link.open }, code: this.code, note: this.note, chat: this.link?.kind === 'serial' ? this.chat : '', near: this.near, visible: this.visible,
      services: this.link?.kind !== 'ble' ? [] : [...this.services.values()].map(s => ({ uuid: short(s.uuid), name: names[short(s.uuid)] || '', characteristics: [...this.characteristics.values()].filter(c => c.service === s.number).map(c => ({ handle: c.handle, uuid: short(c.uuid), name: c.label || names[short(c.uuid)] || '',
        can: Object.keys(properties).filter(p => c.can & properties[p]), on: c.on, value: say(c.value), count: c.count })) }))
    };
  }
}
