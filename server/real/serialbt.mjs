// Real hardware mode, Bluetooth Serial: the phone of the page connects as a real phone does it. It pairs, asks which service is the serial
// port (SDP), and opens a line to it (RFCOMM). Written from the Bluetooth Core Specification 5.3, volume 3 parts A (L2CAP) and B (SDP), and
// from the RFCOMM specification 1.2. A board cannot call other boards this way: the simulator has only this phone.
import { randomBytes, randomInt } from 'node:crypto';
import { addressBytes, hex, Link, u16 } from './btwords.mjs';

const SIGNALS = 1, SDP = 1, RFCOMM = 3;                                       // a channel, and two kinds of services
const OPEN = 0x3f, YES = 0x73, NO = 0x1f, CLOSE = 0x53, DATA = 0xef, DATA_AND_ROOM = 0xff;   // frames of RFCOMM
const FRAME = 330, ROOM = 7;                                                  // the longest frame, and how many the board may send before the phone says "go on"
const check = bytes => { let c = 0xff; for (const v of bytes) { c ^= v; for (let i = 0; i < 8; i++) c = c & 1 ? c >> 1 ^ 0xe0 : c >> 1; } return 0xff - c; };
const of = (b, p) => [...b.links.values()].find(l => l instanceof SerialLink && l.bd.equals(p.subarray(0, 6)));
const alone = b => b.hint('With Bluetooth Serial, the simulator has only the phone of the page. The board cannot look for other devices, or call them.');

export class SerialLink extends Link {
  /** Commands of the firmware, as in bluetooth.mjs. */
  static does = {
    0x0401: b => { alone(b); b.event(0x01, [0]); return 0; },                                     // looks for devices: nobody there
    0x0402: () => [0],
    0x0405: (b, p) => { alone(b); b.event(0x03, [4, 0, 0, ...p.subarray(0, 6), 1, 0]); return 0; },
    0x0409: (b, p) => { const l = of(b, p); if (!l) return 2; b.event(0x03, [0, ...u16(l.handle), ...l.bd, 1, 0]); l.go({ accepted: true }); return 0; },
    0x040a: (b, p) => { const l = of(b, p); if (!l) return 2; b.event(0x03, [p[6], ...u16(l.handle), ...l.bd, 1, 0]); b.links.delete(l.handle); b.say('K'); return 0; },
    0x040b: (b, p) => [0, ...p.subarray(0, 6)],
    0x040c: (b, p) => [0, ...p.subarray(0, 6)],
    0x040d: (b, p) => { of(b, p)?.go({ pin: p.toString('latin1', 7, 7 + p[6]) }); return [0, ...p.subarray(0, 6)]; },
    0x040e: (b, p) => { of(b, p)?.go({ pin: null }); return [0, ...p.subarray(0, 6)]; },
    0x040f: (b, p) => { b.event(0x1d, [0, p[0], p[1], p[2], p[3]]); return 0; },
    0x0411: (b, p) => { b.event(0x06, [0, p[0], p[1]]); return 0; },
    0x0413: (b, p) => { b.event(0x08, [0, p[0], p[1], p[2]]); return 0; },
    0x0419: (b, p) => { b.event(0x07, [0, ...p.subarray(0, 6), ...Buffer.from('Simulator-Phone'.padEnd(248, '\0'))]); return 0; },
    0x041b: (b, p) => { b.event(0x0b, [0, p[0], p[1], ...b.features(0)]); return 0; },
    0x041c: (b, p) => { b.event(0x23, [0, p[0], p[1], p[2], 1, ...b.features(p[2])]); return 0; },
    0x041f: (b, p) => { b.event(0x1c, [0, p[0], p[1], 0, 0]); return 0; },
    0x042b: (b, p) => { of(b, p)?.go({ io: p[6] }); return [0, ...p.subarray(0, 6)]; },
    0x042c: (b, p) => { of(b, p)?.go({ confirmed: true }); return [0, ...p.subarray(0, 6)]; },
    0x042d: (b, p) => { of(b, p)?.go({ confirmed: false }); return [0, ...p.subarray(0, 6)]; },
    0x0434: (b, p) => { of(b, p)?.go({ confirmed: false }); return [0, ...p.subarray(0, 6)]; },
    0x080b: (b, p) => { b.event(0x12, [0, ...p.subarray(0, 6), p[6]]); return 0; }
  };
  constructor(bluetooth, handle, address, code) {
    super(bluetooth, handle, '', 'K', 480);
    Object.assign(this, { bd: addressBytes(address), code, channels: new Map(), numbers: 0, line: null, dlci: 0, mayReceive: 0, maySend: 0, waiting: Buffer.alloc(0), longest: FRAME, task: this.visit() });
    this.task.next();
    bluetooth.event(0x04, [...this.bd, 0x0c, 2, 0x5a, 1]);                                        // "a phone would like to connect"
  }
  go(news) { if (this.task.next(news).done) this.task = { next: () => ({}) }; }
  *wait(fits) { for (;;) { const news = yield; if (fits(news)) return news; } }
  signal(code, data, number = ++this.numbers) { this.send(SIGNALS, [code, number & 255, ...u16(data.length), ...data]); }

  // ---------- what the phone does, step by step ----------
  *visit() {
    const b = this.bluetooth;
    yield* this.wait(n => n.accepted);
    const questions = yield* this.open(SDP);
    let answer = Buffer.alloc(0), more = [0];
    do {   // "Which of your services is a serial port (1101)? Tell me everything about it." A long answer comes in parts
      const question = [0x35, 3, 0x19, 0x11, 1, 2, 0, 0x35, 5, 0x0a, 0, 0, 255, 255, ...more];
      this.send(questions.there, [6, 0, 1, 0, question.length, ...question]);
      const { data } = yield* this.wait(n => n.channel === questions && n.data);
      if (data[0] !== 7) break;
      const length = data.readUInt16BE(5);
      answer = Buffer.concat([answer, data.subarray(7, 7 + length)]); more = [...data.subarray(7 + length)];
    } while (more[0]);
    this.signal(6, [...u16(questions.there), ...u16(questions.here)]);
    const at = answer.indexOf(Buffer.from([0x19, 0, 3, 8]));                                      // the protocol RFCOMM, and then the number of its line
    if (at < 0) { b.hint('The board has no serial port for the phone. SerialBT.begin("name") starts it.'); return this.refuse(); }
    if (!(yield* this.pair())) return this.refuse();
    this.line = yield* this.open(RFCOMM);
    this.frame(0, OPEN);
    yield* this.wait(n => n.yes === 0);
    this.dlci = answer[at + 4] << 1;
    this.about(0x83, [this.dlci, 0xf0, 0, 0, ...u16(FRAME), 0, ROOM]);                            // the length of a frame, and the room in the phone
    const { about } = yield* this.wait(n => n.about?.[0] === 0x81);
    this.longest = Math.min(FRAME, about.readUInt16LE(6)); this.maySend = about[9] & 7; this.mayReceive = ROOM;
    this.frame(this.dlci, OPEN);
    const { yes } = yield* this.wait(n => n.yes === this.dlci || n.no === this.dlci);
    if (yes === undefined) return this.refuse();
    this.about(0xe3, [this.dlci << 2 | 3, 0x8d]);                                                 // "I am ready"
    b.say('T');
    this.flow();
  }
  /** A new channel to a service. Both sides say how long a message may be. */
  *open(service) {
    const c = { here: 0x40 + this.channels.size, there: 0, mine: false, yours: false };
    this.channels.set(c.here, c);
    this.signal(2, [...u16(service), ...u16(c.here)]);
    yield* this.wait(n => n.channel === c && c.mine && c.yours);
    return c;
  }
  /** With SSP both sides show the same number. An old PIN must be the same on both sides. A sketch without both needs no pairing. */
  *pair() {
    const b = this.bluetooth;
    let kind = 0;
    if (b.pairs) {
      b.event(0x32, [...this.bd, 1, 0, 5]); b.event(0x31, this.bd);
      const { io } = yield* this.wait(n => 'io' in n || 'confirmed' in n), number = randomInt(100000, 1000000);
      if (io === undefined) return false;
      if (io !== 3) b.say(`P ${number}`);                                                         // 3: the board has no display and no button
      b.event(0x33, [...this.bd, ...u16(number), ...u16(number >> 16)]);
      const { confirmed } = yield* this.wait(n => 'confirmed' in n);
      b.event(0x36, [confirmed ? 0 : 5, ...this.bd]);
      if (!confirmed) return false;
      kind = io === 3 ? 4 : 5;
    } else if (b.pin) {
      b.event(0x16, this.bd);
      const { pin } = yield* this.wait(n => 'pin' in n);
      if (pin !== this.code) return false;
    } else return true;
    b.event(0x18, [...this.bd, ...randomBytes(16), kind]);
    b.event(0x08, [0, ...u16(this.handle), 1]);
    return true;
  }
  refuse() { this.bluetooth.say('K'); this.bluetooth.gone(this, 5); }

  // ---------- messages of the board ----------
  message(number, m) {
    if (number === SIGNALS) { for (let at = 0; at + 4 <= m.length; at += 4 + m.readUInt16LE(at + 2)) this.heard(m[at], m[at + 1], m.subarray(at + 4, at + 4 + m.readUInt16LE(at + 2))); return; }
    const channel = this.channels.get(number);
    if (channel && channel === this.line) this.framed(m); else if (channel) this.go({ channel, data: m });
  }
  heard(code, number, d) {
    const c = this.channels.get(d.length > 1 ? d.readUInt16LE(code === 3 ? 2 : 0) : 0);
    if (code === 3 && c && d.readUInt16LE(4) === 0) { c.there = d.readUInt16LE(0); this.signal(4, [...u16(c.there), 0, 0, 1, 2, ...u16(1000)]); }
    else if (code === 4 && c) { this.signal(5, [...u16(c.there), 0, 0, 0, 0], number); c.yours = true; this.go({ channel: c }); }
    else if (code === 5 && c) { c.mine = true; this.go({ channel: c }); }
    else if (code === 6) { this.signal(7, d, number); if (c && c === this.line) this.closed(); }
    else if (code === 8) this.signal(9, d, number);
    else if (code === 10) this.signal(11, [d[0], d[1], 1, 0], number);                            // "Can you do more?" No
    else if (code === 2) this.signal(3, [0, 0, d[2], d[3], 2, 0, 0, 0], number);                  // this phone offers no service
  }

  // ---------- RFCOMM: frames on one channel, several lines ----------
  frame(dlci, kind, data = [], room = null) {
    const head = [dlci << 2 | (kind === YES ? 1 : 3), kind], length = data.length < 128 ? [data.length << 1 | 1] : [data.length << 1 & 255, data.length >> 7];
    this.send(this.line.there, [...head, ...length, ...(room === null ? [] : [room]), ...data, check((kind & 0xef) === DATA ? head : [...head, ...length])]);
  }
  about(kind, values) { this.frame(0, DATA, [kind, values.length << 1 | 1, ...values]); }
  framed(m) {
    const dlci = m[0] >> 2, kind = m[1], long = !(m[2] & 1), length = long ? m[2] >> 1 | m[3] << 7 : m[2] >> 1;
    let at = long ? 4 : 3;
    if (kind === YES) this.go({ yes: dlci });
    else if (kind === NO) this.go({ no: dlci });
    else if (kind === CLOSE) { this.frame(dlci, YES); if (dlci) this.closed(); }
    else if ((kind & 0xef) === DATA) {
      if (kind === DATA_AND_ROOM && dlci) this.maySend += m[at++];
      const data = m.subarray(at, at + length);
      if (!dlci) { if ([0x83, 0xe3, 0x93, 0x53, 0x23].includes(data[0])) this.about(data[0] & ~2, [...data.subarray(2)]); else this.go({ about: data }); }   // questions get the same values back
      else if (data.length) { this.bluetooth.say(`T ${hex(data)}`); if (--this.mayReceive < 4) { this.frame(dlci, DATA_AND_ROOM, [], ROOM - this.mayReceive); this.mayReceive = ROOM; } }
      this.flow();
    }
  }
  /** Somebody types on the phone. */
  type(data) { this.waiting = Buffer.concat([this.waiting, data]); this.flow(); }
  flow() { while (this.waiting.length && this.maySend > 0) { this.maySend--; this.frame(this.dlci, DATA, [...this.waiting.subarray(0, this.longest)]); this.waiting = this.waiting.subarray(this.longest); } }
  /** The sketch ends the connection. The radio follows a little later, by itself. */
  closed() { if (this.closing) this.bluetooth.say('K'); this.closing = ''; }
}
