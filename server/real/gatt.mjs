// Real hardware mode, Bluetooth LE: a connection between the chip and a phone, or between the chip and another board. Both sides can have a
// table of values, and both can ask for the values of the other one. All of these messages are on channel 4 (ATT).
//   A phone or another board is connected to this board: "look" asks for the table of this board, as a scanner app does it.
//   This board is connected to another board: "serve" answers the questions of the firmware with the table of the other board.
import { addressBytes, bytes, hex, Link, official, orDash, u16, uuidBytes, uuidText } from './btwords.mjs';
import { Pairing } from './pairing.mjs';

const ATT = 4, SIGNALS = 5, SECURITY = 6, LONGEST = 517;
const SERVICE = Buffer.from([0, 0x28]), VALUE = Buffer.from([3, 0x28]), SWITCH = Buffer.from([2, 0x29]), LABEL = Buffer.from([1, 0x29]);
const NOT_THERE = 1, NOT_KNOWN = 6, NOTHING = 10;   // errors
// What one can do with a value has other bits in the air than in the libraries of Arduino: read, write, notify, indicate, write without an answer
const abilities = [[2, 1], [8, 2], [0x10, 4], [0x20, 16], [4, 32]], toLine = can => abilities.reduce((n, [air, line]) => can & air ? n | line : n, 0), toAir = can => abilities.reduce((n, [air, line]) => can & line ? n | air : n, 0);

export class LeLink extends Link {
  constructor(bluetooth, handle, id, closing, address, type) { super(bluetooth, handle, id, closing, 251); Object.assign(this, { peer: { address: addressBytes(address), type }, mtu: 23, waits: false, tasks: [], table: [], switches: new Map(), parts: [], pairing: new Pairing(this) }); }
  get central() { return this.closing === 'e'; }
  say(line) { this.bluetooth.say(line); }
  message(channel, m) {
    if (channel === ATT) {
      const op = m[0];
      if (op === 0x1b || op === 0x1d) { this.say(`N ${this.id} ${m.readUInt16LE(1)} ${orDash(hex(m.subarray(3)))} ${op === 0x1b ? 1 : 2}`); if (op === 0x1d) this.send(ATT, [0x1e]); }
      else if (op === 0x1e) this.confirmed?.();
      else if (op & 1) this.go(m);
      else this.serve(op, m);
    } else if (channel === SECURITY) this.pairing.heard(m);
    else if (channel === SIGNALS && m[0] === 0x12) {   // the board would like another rhythm. The phone says yes
      this.send(SIGNALS, [0x13, m[1], 2, 0, 0, 0]);
      this.bluetooth.event(0x3e, [3, 0, ...u16(this.handle), m[6], m[7], m[8], m[9], m[10], m[11]]);
    }
  }
  key(key) { this.pairing.key(key); }
  /** The pairing is over, good or bad. A question may wait for it. */
  paired() { if (this.waits) { this.waits = false; this.go(Buffer.alloc(1)); } }

  // ---------- the phone asks ----------
  /** Only one question may be open. A task asks with "yield", and gets the answer. */
  ask(task) { this.tasks.push(task); if (this.tasks.length === 1) this.go(); }
  go(answer) {
    while (this.tasks.length) {
      const { value, done } = this.tasks[0].next(answer);
      if (!done) return value && this.send(ATT, value);
      this.tasks.shift(); answer = undefined;
    }
  }
  /** A question that perhaps needs a paired phone. Then the phone pairs, and asks again. */
  *safely(question) {
    let answer = yield question;
    if (answer[0] === 1 && [5, 8, 12, 15].includes(answer[4]) && !this.pairing.done) { this.waits = true; this.pairing.start(); yield null; if (this.pairing.done) answer = yield question; }
    return answer;
  }
  /** What a phone does first: how long may a message be, and what does this board offer? */
  *look(mtu) {
    const size = yield [2, ...u16(mtu)], services = [];
    if (size[0] === 3) this.mtu = Math.max(23, Math.min(mtu, size.readUInt16LE(1)));
    for (let from = 1; from < 0xffff;) {
      const a = yield [0x10, ...u16(from), 255, 255, ...SERVICE];
      if (a[0] !== 0x11) break;
      for (let i = 2; i + a[1] <= a.length; i += a[1]) { from = a.readUInt16LE(i + 2) + 1; services.push({ first: a.readUInt16LE(i), last: from - 1, uuid: uuidText(a.subarray(i + 4, i + a[1])), values: [] }); }
    }
    for (const s of services) {
      for (let from = s.first; from <= s.last;) {
        const a = yield [8, ...u16(from), ...u16(s.last), ...VALUE];
        if (a[0] !== 9) break;
        for (let i = 2; i + a[1] <= a.length; i += a[1]) { from = a.readUInt16LE(i) + 1; s.values.push({ at: from - 1, can: a[i + 2], handle: a.readUInt16LE(i + 3), uuid: uuidText(a.subarray(i + 5, i + a[1])), label: '' }); }
      }
      for (const [n, v] of s.values.entries()) for (let from = v.handle + 1, end = s.values[n + 1] ? s.values[n + 1].at - 1 : s.last; from <= end;) {
        const a = yield [4, ...u16(from), ...u16(end)], step = a[1] === 1 ? 4 : 18;
        if (a[0] !== 5) break;
        for (let i = 2; i + step <= a.length; i += step) { from = a.readUInt16LE(i) + 1; const kind = a.subarray(i + 2, i + step); if (kind.equals(SWITCH)) this.switches.set(v.handle, from - 1); if (kind.equals(LABEL)) v.label = from - 1; }
      }
      for (const v of s.values.filter(v => v.label)) { const a = yield [0x0a, ...u16(v.label)]; v.label = a[0] === 0x0b ? hex(a.subarray(1)) : ''; }
    }
    // Every ESP32 has the services 1800 and 1801 (its name, and "something has changed"). The page does not show them.
    const lines = services.filter(s => ![official(0x1800), official(0x1801)].includes(s.uuid)).flatMap((s, n) => [`S ${n + 1} ${s.uuid}`, ...s.values.map(v => `H ${v.handle} ${n + 1} ${v.uuid} ${toLine(v.can)} ${this.switches.has(v.handle) ? 1 : 0} ${orDash(v.label)}`)]);
    if (lines.join('\n') !== this.bluetooth.offers) { if (this.bluetooth.offers) this.say('X'); this.bluetooth.offers = lines.join('\n'); for (const l of lines) this.say(l); }
    this.say(`D ${this.id}`);   // the table is complete
  }
  *read(handle) {
    let a = yield* this.safely([0x0a, ...u16(handle)]), all = a[0] === 0x0b ? a.subarray(1) : null;
    while (all && a.length === this.mtu && all.length < 512) { a = yield [0x0c, ...u16(handle), ...u16(all.length)]; if (a[0] !== 0x0d) break; all = Buffer.concat([all, a.subarray(1)]); }   // a long value comes in parts
    if (all) this.say(`V ${this.id} ${handle} ${orDash(hex(all))}`); else this.refused(a);
  }
  *write(handle, data, tells) {
    let a;
    if (data.length <= this.mtu - 3) a = yield* this.safely([0x12, ...u16(handle), ...data]);
    else {
      for (let at = 0; at < data.length; at += this.mtu - 5) { a = yield* this.safely([0x16, ...u16(handle), ...u16(at), ...data.subarray(at, at + this.mtu - 5)]); if (a[0] === 1) break; }
      if (a[0] !== 1) a = yield [0x18, 1];
    }
    if (a[0] === 1) this.refused(a); else if (tells) this.say(`w ${this.id} ${handle}`);
  }
  refused(a) {
    const why = { 2: 'it cannot be read (PROPERTY_READ is missing, or its permission)', 3: 'it cannot be written (PROPERTY_WRITE is missing, or its permission)', 5: 'it wants a phone that is paired with a code. The phone of the simulator pairs without a code', 8: 'the sketch does not allow it', 13: 'the length is wrong', 15: 'it wants an encrypted connection, and the pairing did not work' }[a[4]];
    this.bluetooth.hint(`The board refused what the phone wanted to do with a value: ${why || `error ${a[4]}`}.`);
  }

  /** A line of the server about this connection. */
  line(kind, w) {
    const handle = +w[1], data = bytes(w[2]);
    if (kind === 'R') this.ask(this.read(handle));
    else if (kind === 'W') { if (w[3] === '1') this.ask(this.write(handle, data, true)); else this.send(ATT, [0x52, ...u16(handle), ...data.subarray(0, this.mtu - 3)]); }
    else if (kind === 's') { if (this.switches.has(handle)) this.ask(this.write(this.switches.get(handle), Buffer.from([+w[2], 0]))); }
    // From the board at the other side:
    else if (kind === 'V') { const a = this.table.find(a => a.there === handle && a.reads); if (a) { a.last = data; a.reads = false; this.send(ATT, [0x0b, ...data.subarray(0, this.mtu - 1)]); } }
    else if (kind === 'w') { if (this.writes) this.send(ATT, [this.writes]); this.writes = 0; }
    else if (kind === 'N') { const a = this.table.find(a => a.there === handle && !a.turns); if (a) this.send(ATT, [w[3] === '2' ? 0x1d : 0x1b, ...u16(a.handle), ...data.subarray(0, this.mtu - 3)]); }
  }

  // ---------- the firmware asks ----------
  /** The table of the other board, from its lines "S number uuid" and "H handle service uuid abilities switch label". */
  offer(lines) {
    const add = (type, value, more) => { const a = { handle: this.table.length + 1, type: Buffer.from(type), value, ...more }; this.table.push(a); return a; };
    for (const [, number, uuid] of lines.filter(l => l[0] === 'S')) {
      const service = add(SERVICE, uuidBytes(uuid));
      for (const [, handle, of, id, can, switchable, label] of lines.filter(l => l[0] === 'H')) if (of === number) {
        const at = this.table.length + 2;
        add(VALUE, Buffer.from([toAir(+can), ...u16(at), ...uuidBytes(id)]));
        add(uuidBytes(id), null, { there: +handle });
        if (switchable === '1') add(SWITCH, Buffer.from([0, 0]), { there: +handle, turns: true });
        if (label && label !== '-') add(LABEL, bytes(label));
      }
      service.end = this.table.length;
    }
  }
  serve(op, m) {
    const number = i => m.length >= i + 2 ? m.readUInt16LE(i) : 0, no = why => this.send(ATT, [1, op, ...u16(number(1)), why]), a = this.table.find(a => a.handle === number(1));
    const range = this.table.filter(a => a.handle >= number(1) && a.handle <= number(3));
    /** As many entries as fit into one message. All must have the same length. */
    const list = (head, entries) => { if (!entries.length) return no(NOTHING); const size = entries[0].length; let n = 0; while (n < entries.length && entries[n].length === size && 2 + (n + 1) * size <= this.mtu) n++; this.send(ATT, [...head(size), ...entries.slice(0, n).flat()]); };
    if (op === 2) { this.send(ATT, [3, ...u16(LONGEST)]); this.mtu = Math.max(23, Math.min(LONGEST, number(1))); }
    else if (op === 4) list(size => [5, size === 4 ? 1 : 2], range.map(a => [...u16(a.handle), ...a.type]));
    else if (op === 6) list(() => [7], range.filter(a => a.end && a.type.equals(m.subarray(5, 7)) && a.value.equals(m.subarray(7))).map(a => [...u16(a.handle), ...u16(a.end)]));
    else if (op === 8) list(size => [9, size], range.filter(a => a.value && a.type.equals(m.subarray(5))).map(a => [...u16(a.handle), ...a.value]));
    else if (op === 0x10) list(size => [0x11, size], range.filter(a => a.end && a.type.equals(m.subarray(5))).map(a => [...u16(a.handle), ...u16(a.end), ...a.value]));
    else if (op === 0x18) { const [first] = this.parts, all = Buffer.concat(this.parts.map(p => p.data)); this.parts = []; if (m[1] && first) { this.writes = 0x19; this.say(`m ${this.id} ${first.to.there} ${orDash(hex(all))} 1`); } else this.send(ATT, [0x19]); }
    else if (!a) { if (op !== 0x52) no(NOT_THERE); }
    else if (op === 0x0a && !a.value) { a.reads = true; this.say(`r ${this.id} ${a.there}`); }
    else if (op === 0x0a) this.send(ATT, [0x0b, ...a.value.subarray(0, this.mtu - 1)]);
    else if (op === 0x0c) this.send(ATT, [0x0d, ...(a.value || a.last || Buffer.alloc(0)).subarray(number(3), number(3) + this.mtu - 1)]);
    else if (op === 0x12 || op === 0x52) {
      const data = Buffer.from(m.subarray(3));
      if (a.turns) { a.value = data; this.say(`s ${this.id} ${a.there} ${data[0] & 3}`); if (op === 0x12) this.send(ATT, [0x13]); }
      else if (a.there) { if (op === 0x12) this.writes = 0x13; this.say(`m ${this.id} ${a.there} ${orDash(hex(data))} ${op === 0x12 ? 1 : 0}`); }
      else if (op === 0x12) no(3);
    } else if (op === 0x16) { this.parts.push({ to: a, data: Buffer.from(m.subarray(5)) }); this.send(ATT, [0x17, ...m.subarray(1)]); }
    else no(NOT_KNOWN);
  }
}
