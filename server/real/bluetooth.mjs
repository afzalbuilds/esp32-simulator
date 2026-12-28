// Real hardware mode: Bluetooth. The Bluetooth program of Espressif runs in the chip as it is. Here is what it talks to: the radio part of
// the chip (the "controller"), the air, and who is at the other side. That is the phone of the page (server/phone.mjs) or another board.
// Written from the Bluetooth Core Specification 5.3: volume 4 part E (commands and events of the controller), volume 3 part A (L2CAP: which
// bytes belong to what), F and G (ATT and GATT: the values of a board), volume 1 and the supplement (what an advertisement contains).
// The lines "b ..." are explained in runtime/src/bluetooth.cpp. Bluetooth Serial is in serialbt.mjs.
import { randomBytes } from 'node:crypto';
import { LeLink } from './gatt.mjs';
import { encrypt } from './pairing.mjs';
import { MS } from './sensors.mjs';
import { SerialLink } from './serialbt.mjs';
import { addressBytes, addressText, bytes, hex, orDash, u16, uuidBytes, uuidText } from './btwords.mjs';

/** The emulated chip has no radio program of its own: these functions of the firmware talk to this file instead. */
export const names = ['esp_bt_controller_init', '_bt_controller_bss_start', '_bt_controller_bss_end', 'xTaskCreatePinnedToCore', 'vTaskDelay', 'esp_bt_controller_enable', 'esp_bt_controller_disable', 'esp_bt_controller_deinit',
  'esp_bt_controller_get_status', 'esp_bt_controller_mem_release', 'esp_bt_controller_rom_mem_release', 'esp_bt_mem_release', 'esp_vhci_host_register_callback', 'esp_vhci_host_check_send_available', 'esp_vhci_host_send_packet', 'esp_ble_tx_power_get', 'esp_ble_tx_power_set',
  // The ESP32-C6 has no esp_vhci…: its Bluetooth program (NimBLE) and the radio part give each other their own packets
  'hci_transport_host_callback_register', 'r_ble_hci_trans_buf_alloc', 'r_ble_hci_trans_buf_free', 'ble_transport_to_ll_cmd_impl', 'ble_transport_to_ll_acl_impl', 'npl_freertos_funcs_init', 'npl_freertos_funcs_get', 'esp_register_npl_funcs', 'npl_freertos_mempool_init',
  'nimble_port_get_dflt_eventq', 'npl_freertos_eventq_init', 'calloc', 'malloc', 'free', 'r_os_mempool_init', 'r_os_mbuf_pool_init', 'r_os_msys_register', 'r_os_msys_get_pkthdr', 'r_os_mbuf_append', 'r_os_mbuf_free_chain'];
export const PIN = 'esp_bt_gap_set_pin';     // the sketch wants a PIN: the page must ask for it
const EVERY = 30 * MS, ROOM = 10, TURN = 6;   // the radio has room for 10 packets, and sends 6 of them every 30 ms. So a sketch that sends too much must wait
const COMPLETE = 0x0e, STATUS = 0x0f, GONE = 0x05, SENT = 0x13, LE = 0x3e;   // events

/** Commands of the firmware. A list is the whole answer (0: done), a number means "it has begun", and the rest comes as an event. */
const does = {
  0x0c03: b => { b.stop(); return [0]; },                                       // everything from the beginning
  0x0c35: () => undefined,                                                      // the firmware has read some packets
  0x1001: () => [0, 8, 0x0e, 3, 8, 0x60, 0, 0x0e, 3],                           // Bluetooth 4.2, made by Espressif
  0x1002: () => [0, ...new Uint8Array(64)],
  0x1003: b => [0, ...b.features(0)],
  0x1004: (b, p) => [0, p[0], 1, ...b.features(p[0])],
  0x1005: () => [0, ...u16(480), 60, ...u16(ROOM), 0, 0],                       // the biggest packet, and how many
  0x1009: b => [0, ...b.own],
  0x0c14: b => [0, ...b.name, ...new Uint8Array(248 - b.name.length)],
  0x0c13: (b, p) => { const end = p.indexOf(0); b.name = Buffer.from(end < 0 ? p : p.subarray(0, end)); b.shows(); return [0]; },
  0x0c1a: (b, p) => { b.visible = p[0]; b.shows(); return [0]; },               // may phones find this board, and connect to it?
  0x0c56: (b, p) => { b.pairs = p[0]; return [0]; },                            // pairing with a number that both sides show
  0x0406: (b, p) => { b.leave(b.links.get(p.readUInt16LE(0) & 0xfff)); return 0; },
  0x041d: (b, p) => { b.event(0x0c, [0, p[0], p[1], 9, 0x4c, 0, 0, 0]); return 0; },   // the version of the other side
  0x1405: (b, p) => [0, p[0], p[1], -48 & 255],                                 // how near it is
  0x1408: (b, p) => [0, p[0], p[1], 16],
  // ---------- Bluetooth LE ----------
  0x2002: () => [0, ...u16(251), ROOM],
  0x2003: () => [0, 0x21, 0, 0, 0, 0, 0, 0, 0],                                 // encryption, long packets
  0x2005: () => [0],
  0x2006: (b, p) => { b.kind = p[4]; return [0]; },
  0x2007: () => [0, 9],
  0x2008: (b, p) => { b.texts[0] = Buffer.from(p.subarray(1, 1 + p[0])); b.advertise(); return [0]; },
  0x2009: (b, p) => { b.texts[1] = Buffer.from(p.subarray(1, 1 + p[0])); b.advertise(); return [0]; },
  0x200a: (b, p) => { if (p[0]) { b.advertising = true; b.advertise(); } else b.hide(); return [0]; },
  0x200b: (b, p) => { b.active = p[0]; return [0]; },
  0x200c: (b, p) => { b.look(p[0], p[1]); return [0]; },
  0x200d: (b, p) => { b.wanted = { address: addressText(p.subarray(6, 12)), type: p[5], next: 0, offers: [] }; return 0; },
  0x200e: b => { if (!b.wanted) return [0x0c]; const { address, type } = b.wanted; b.wanted = null; b.opened(2, 0, 0, address, type); return [0]; },
  0x200f: () => [0, 12],
  0x2013: (b, p) => { b.event(LE, [3, 0, p[0], p[1], ...p.subarray(4, 10)]); return 0; },
  0x2015: (b, p) => [0, p[0], p[1], 255, 255, 255, 255, 31],
  0x2016: (b, p) => { b.event(LE, [4, 0, p[0], p[1], 0x21, 0, 0, 0, 0, 0, 0, 0]); return 0; },
  0x2017: (b, p) => [0, ...encrypt(p.subarray(0, 16), p.subarray(16, 32))],
  0x2018: () => [0, ...randomBytes(8)],
  0x201a: (b, p) => { b.links.get(p.readUInt16LE(0) & 0xfff)?.key?.(p.subarray(2, 18)); return [0, p[0], p[1]]; },
  0x201b: (b, p) => { b.links.get(p.readUInt16LE(0) & 0xfff)?.key?.(null); return [0, p[0], p[1]]; },
  0x2019: (b, p) => { b.event(0x08, [0, p[0], p[1], 1]); return 0; },
  0x201c: () => [0, 255, 255, 255, 255, 255, 3, 0, 0],
  0x2022: (b, p) => { b.event(LE, [7, p[0], p[1], ...u16(251), ...u16(2120), ...u16(251), ...u16(2120)]); return [0, p[0], p[1]]; },
  0x2023: () => [0, ...u16(251), ...u16(2120)],
  0x202a: () => [0, 5],
  0x202f: () => [0, ...u16(251), ...u16(2120), ...u16(251), ...u16(2120)],
  0xfc01: () => [1]                                                             // a fixed random address? This radio has none, so the firmware makes one
};
// Only settings: nothing here depends on them.
const settings = [0x080f, 0x0c01, 0x0c05, 0x0c16, 0x0c18, 0x0c1c, 0x0c1e, 0x0c20, 0x0c24, 0x0c26, 0x0c2f, 0x0c31, 0x0c33, 0x0c3a, 0x0c43, 0x0c45, 0x0c47, 0x0c52, 0x0c5b, 0x0c63, 0x0c6d, 0x0c7a, 0x2001, 0x2010, 0x2011, 0x2012, 0x2014, 0x2024, 0x2027, 0x2028, 0x2029, 0x202d, 0x202e, 0x204e];
const withHandle = [0x080d, 0x0811, 0x0c28, 0x0c37];   // the answer repeats the number of the connection

export class Bluetooth {
  /** chip: x (its functions), give, say, hint, post, own (its address), log */
  constructor(chip) {
    Object.assign(this, chip, { own: addressBytes(chip.own), queue: [], links: new Map(), handles: 0, wanted: null, scanning: 0, advertising: false, shown: '', seen: new Set(), offers: '', pin: false });
    this.say = line => chip.say(`b ${line}`);
    this.stop();
  }
  /** The firmware starts or ends Bluetooth, or the chip starts again. */
  stop() {
    for (const link of this.links.values()) if (link.closing) this.say(`${link.closing} ${link.id}`.trim());
    this.links.clear();
    if (this.scanning) this.say('? 0');
    if (this.advertising) this.say('a');
    if (this.offers) this.say('X');
    if (this.shown) this.say('c');
    Object.assign(this, { queue: [], wanted: null, scanning: 0, advertising: false, shown: '', offers: '', visible: 0, pairs: 0, name: Buffer.alloc(0), texts: [Buffer.alloc(0), Buffer.alloc(0)], kind: 0, active: 0 });
  }
  /** What this radio can do. The second page has what the firmware has switched on. Few abilities mean few questions of the firmware. */
  features(page) { return page ? [this.pairs | 2, 0, 0, 0, 0, 0, 0, 0] : [0x07, 0, 0, 0x40, 0x40, 0, 0x0b, 0x80]; }

  // ---------- between the firmware and the radio ----------
  /** The chip takes this with its next slice of time. */
  send(...parts) { this.queue.push(Buffer.concat(parts.map(p => Buffer.from(p)))); }
  event(code, data) { this.send([4, code, data.length], data); }
  packet(packet) {
    if (packet[0] === 2) {
      const link = this.links.get(packet.readUInt16LE(1) & 0xfff);
      if (!link) return;
      link.sent++;
      link.piece((packet[2] >> 4 & 3) !== 1, packet.subarray(5, 5 + packet.readUInt16LE(3)));
    } else if (packet[0] === 1) {
      const op = packet.readUInt16LE(1), p = packet.subarray(4, 4 + packet[3]);
      this.log(`Bluetooth ${op.toString(16).padStart(4, '0')} ${hex(p)}`);
      let back = does[op] || SerialLink.does[op];
      if (back) { const at = this.queue.length; back = back(this, p); if (back === undefined) return; const later = this.queue.splice(at); this.answer(op, back); this.queue.push(...later); }   // first the answer, then what follows from it
      else if (settings.includes(op) || op >> 10 === 0x3f) this.answer(op, [0]);
      else if (withHandle.includes(op)) this.answer(op, [0, p[0], p[1]]);
      else { this.log(`Bluetooth: command ${op.toString(16)} is not known (${hex(p)})`); this.answer(op, [1]); }
    }
  }
  answer(op, back) { if (typeof back === 'number') this.event(STATUS, [back, 5, ...u16(op)]); else this.event(COMPLETE, [5, ...u16(op), ...back]); }
  /** After every slice. */
  after(now) {
    for (const link of this.links.values()) if (link.sent && now - link.turn >= EVERY) { const n = Math.min(link.sent, TURN); link.sent -= n; link.turn = now; this.event(SENT, [1, ...u16(link.handle), ...u16(n)]); }
    if (this.wanted && now >= this.wanted.next) { this.wanted.next = now + 1000 * MS; this.wanted.offers = []; this.say(`E ${this.wanted.address}`); }   // perhaps the other board comes later
    for (const p of this.queue.splice(0)) this.give(p, (at, n) => this.x.chip_hci(at, n));
  }

  // ---------- what others can see ----------
  /** Bluetooth Serial: a phone finds the board by its name. */
  shows() { const now = this.visible && this.name.length ? `C ${hex(this.name)} ${this.pin && !this.pairs ? 1 : 0}` : ''; if (now === this.shown) return; this.say(this.shown = now || 'c'); if (!now) this.shown = ''; }
  /** The sketch sets a PIN. kind 1: always this one. */
  secret(kind, length) {
    this.pin = kind === 1 && length > 0; this.shows();
    if (this.pin && this.pairs) this.hint('This ESP32 package always uses the new way of pairing, so setPin() changes nothing: the phone connects without a PIN. With enableSSP(true, true) and onConfirmRequest() the board can ask before it says yes.');
  }
  advertise() {
    if (!this.advertising) return;
    const [mine, more] = this.texts.map(parts), all = [...mine, ...more], first = (...types) => all.find(([t]) => types.includes(t))?.[1] || Buffer.alloc(0), uuids = [], data = [];
    for (const [type, value] of all) {
      const size = { 2: 2, 3: 2, 4: 4, 5: 4, 6: 16, 7: 16 }[type], front = { 0x16: 2, 0x20: 4, 0x21: 16 }[type];
      if (size) for (let i = 0; i + size <= value.length; i += size) uuids.push(uuidText(value.subarray(i, i + size)));
      if (front && value.length >= front) data.push(`${uuidText(value.subarray(0, front))}=${hex(value.subarray(front))}`);
    }
    this.say(`A ${orDash(hex(first(9, 8)))} ${orDash([...new Set(uuids)].join(','))} ${orDash(hex(first(0xff)))} ${[0, 1, 4].includes(this.kind) ? 1 : 0} ${orDash(data.join(','))}`);
  }
  hide() { if (this.advertising) this.say('a'); this.advertising = false; }

  // ---------- the board looks around ----------
  look(on, once) { this.once = once; this.seen.clear(); if (!!on !== !!this.scanning) this.say(`? ${on ? 1 : 0}`); this.scanning = on; }
  /** Another device was heard. Its text has two parts of 31 bytes. The second one comes only when the scanner asks for it ("active"). */
  found([address, rssi, name, uuids, manufacturer, connectable, data]) {
    if (!this.scanning || this.once && this.seen.has(address)) return;
    this.seen.add(address);
    const list = uuids === '-' ? [] : uuids.split(',').map(uuidBytes), extra = data === '-' ? [] : data.split(',').map(d => d.split('=')).map(([u, d]) => [uuidBytes(u), bytes(d)]);
    const items = [[1, Buffer.from([6])], ...[[3, 2], [5, 4], [7, 16]].map(([type, size]) => [type, Buffer.concat(list.filter(u => u.length === size))]), [0xff, bytes(manufacturer)],
      ...extra.map(([u, d]) => [{ 2: 0x16, 4: 0x20, 16: 0x21 }[u.length], Buffer.concat([u, d])]), [9, bytes(name)]].filter(([, v]) => v.length);
    const text = [Buffer.alloc(0), Buffer.alloc(0)];
    for (let [type, value] of items) {
      let to = text.findIndex(t => t.length + 2 + value.length <= 31);
      if (to < 0 && type === 9 && text[1].length < 26) { value = value.subarray(0, 29 - text[1].length); type = 8; to = 1; }   // a name that is too long comes shorter
      if (to >= 0) text[to] = Buffer.concat([text[to], Buffer.from([value.length + 1, type]), value]);
    }
    const report = (kind, t) => this.event(LE, [2, 1, kind, isPhone(address) ? 1 : 0, ...addressBytes(address), t.length, ...t, +rssi & 255]);
    report(connectable === '1' ? 0 : 3, text[0]);
    if (this.active && text[1].length) report(4, text[1]);
  }

  // ---------- connections ----------
  opened(status, handle, role, address, type) { this.event(LE, [1, status, ...u16(handle), role, type, ...addressBytes(address), ...u16(24), 0, 0, ...u16(500), 0]); }
  add(link) { this.links.set(link.handle, link); return link; }
  /** The firmware ends a connection. */
  leave(link) { if (!link) return; if (link.closing) this.say(`${link.closing} ${link.id}`.trim()); this.gone(link, 0x16); }
  gone(link, reason = 0x13) { this.links.delete(link.handle); this.event(GONE, [0, ...u16(link.handle), reason]); }

  /** A line of the server, without the "b". */
  line(line) {
    const [kind, ...w] = line.split(' '), link = [...this.links.values()].find(l => l.id === w[0]), handle = () => ++this.handles % 0xe00 || ++this.handles % 0xe00;
    if (kind === 'O') {   // somebody connects to this board
      const guest = this.add(new LeLink(this, handle(), w[0], 'k', w[1], isPhone(w[1]) ? 1 : 0));
      this.advertising = false;   // a board that has a visitor stops advertising
      this.opened(0, guest.handle, 1, w[1], guest.peer.type);
      guest.ask(guest.look(+w[2] || 517));
    }
    else if (kind === 'G') this.wanted?.offers.push(w);
    else if (kind === 'E' && this.wanted) {   // the board is connected to another one
      if (w[0] === '-') return;
      const { address, type, offers } = this.wanted, host = this.add(new LeLink(this, handle(), w[0], 'e', address, type));
      this.wanted = null;
      host.offer(offers);
      this.opened(0, host.handle, 0, address, type);
    }
    else if (kind === 'F') this.found(w);
    else if (kind === 'T' && w[0] === '1') { if (this.shown) this.add(new SerialLink(this, handle(), w[1], bytes(w[2]).toString())); else this.say('K'); }
    else if (kind === 'T' || kind === 't') { const serial = [...this.links.values()].find(l => l instanceof SerialLink); if (kind === 't') serial?.type(bytes(w[0])); else if (serial) this.gone(serial); }
    else if (kind === 'o' && link) this.gone(link);
    else link?.line(kind, w);
  }
}
const isPhone = address => address.startsWith('5e:');   // phones use addresses that they made up
/** An advertisement is a row of texts: length, type, value. */
function parts(b) { const all = []; for (let i = 0; i + 1 < b.length && b[i]; i += 1 + b[i]) all.push([b[i + 1], b.subarray(i + 2, i + 1 + b[i])]); return all; }
