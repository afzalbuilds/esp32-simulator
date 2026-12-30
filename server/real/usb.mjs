// The computer at the USB cable of an ESP32-S3, for real firmware. The driver TinyUSB in the firmware talks to the USB controller of the emulated chip, and this
// file does what the system of a computer does with a new device: a reset, an address, reading what it is, and then asking it for news again and again.
// It knows a serial port (class CDC) and keyboards, mice and game controllers (class HID). Chapter 9 of the USB 2.0 specification, HID 1.11 chapter 7, CDC PSTN 1.2 chapter 6.3.
const RESET = 0, CONTROL = 1, OUT = 2, IN = 3, FORGET = 4, DEVICE = 1, CONFIGURATION = 2, TEXT = 3, REPORT = 0x22;
const setup = (type, request, value, index, length) => { const b = Buffer.alloc(8); b[0] = type; b[1] = request; b.writeUInt16LE(value, 2); b.writeUInt16LE(index, 4); b.writeUInt16LE(length, 6); return b; };
/** A computer looks for a moment if the plug stays in, and then it loads its drivers. */
const LOOK = 400;

/** chip: { x, give, ms: how many units of time a millisecond has, text(data), say(line), read(count): the bytes of an answer } */
export class Usb {
  constructor(chip) { this.chip = chip; this.out = []; this.lights = null; this.gone(); this.on = !chip.x.chip_usb_plug?.(); }
  /** No device. Everything starts again when one comes. */
  gone() { this.work = null; this.since = 0; this.asked = null; this.serial = this.hid = null; this.turn = 0; }
  ask(kind, ep = 0, mps = 64, data = Buffer.alloc(0)) { return !this.chip.give(data, (at, n) => this.chip.x.chip_usb_ask(kind, ep, mps, at, n)); }

  /** The board has made itself a USB device. */
  get there() { return !!(this.on && this.since); }

  /** After every slice of time. */
  after(now) {
    if (!this.on) return;
    const { x, ms } = this.chip, done = x.chip_usb_done(), there = x.chip_usb_port() & 1;
    if (!there) { if (this.work || this.since) { if (this.asked) this.ask(FORGET), x.chip_usb_done(); this.gone(); } return; }
    if (!this.since) { this.since = now; return; }
    if (now - this.since < LOOK * ms) return;
    if (!this.work) { if (done === -1 && x.chip_usb_port() & 1 && !this.asked) { this.work = this.meet(); this.next(this.work.next()); } return; }
    if (this.asked === 'news') return this.news(done);
    if (this.asked && done !== -1) { this.asked = null; this.next(this.work.next({ code: done & 7, data: this.chip.read(done >> 3) })); }
    else if (!this.asked) this.poll();
  }
  /** What the work wants next: a transfer, or a moment to wait. */
  next({ value, done }) { if (done) return this.poll(); this.asked = 'work'; if (!this.ask(...value)) this.asked = null; }

  /** What a computer asks a new device. */
  * meet() {
    yield [RESET];
    const get = function* (type, value, index, length) { const r = yield [CONTROL, 0, 64, setup(type, 6, value, index, length)]; return r.code ? Buffer.alloc(0) : r.data; };
    const device = yield* get(0x80, DEVICE << 8, 0, 18);
    if (device.length < 18) return;
    yield [CONTROL, 0, 64, setup(0, 5, 1, 0, 0)];
    const words = function* (n) { if (!n) return ''; const r = yield* get(0x80, TEXT << 8 | n, 0x409, 255); return r.length > 2 ? r.subarray(2, r[0]).toString('utf16le') : ''; };
    const maker = yield* words(device[14]), name = yield* words(device[15]);
    const head = yield* get(0x80, CONFIGURATION << 8, 0, 9);
    if (head.length < 9) return;
    const all = yield* get(0x80, CONFIGURATION << 8, 0, head.readUInt16LE(2)), found = [];
    for (let at = 0, face; at + 2 <= all.length && all[at] > 1; at += all[at]) {
      if (all[at + 1] === 4) found.push(face = { number: all[at + 2], kind: all[at + 5], in: 0, out: 0, size: 0 });
      else if (all[at + 1] === 0x21 && face?.kind === 3) face.size = all.readUInt16LE(at + 7);
      else if (all[at + 1] === 5 && face) face[all[at + 2] & 0x80 ? 'in' : 'out'] = all[at + 2] & 15;
    }
    yield [CONTROL, 0, 64, setup(0, 9, head[5], 0, 0)];
    const control = found.find(f => f.kind === 2), serial = found.find(f => f.kind === 10), hid = found.find(f => f.kind === 3);
    if (serial && control) {
      yield [CONTROL, 0, 64, Buffer.concat([setup(0x21, 0x20, 0, control.number, 7), Buffer.from([0, 0xc2, 1, 0, 0, 0, 8])])];   // 115200 baud, 8 bits. The number changes nothing
      yield [CONTROL, 0, 64, setup(0x21, 0x22, 3, control.number, 0)];   // the Serial Monitor is open
      this.serial = serial;
    }
    if (hid) {
      yield* get(0x81, REPORT << 8, hid.number, hid.size);
      yield [CONTROL, 0, 64, setup(0x21, 10, 0, hid.number, 0)];   // only when something is new
      this.hid = hid;
      const hex = s => Buffer.from(s).toString('hex') || '-';
      this.chip.say(`h + ${hex(name)} ${hex(maker)} ${device.readUInt16LE(8)} ${device.readUInt16LE(10)}`);
    }
  }
  /** Something for the device, or else the question for news, one place after the other. */
  poll() {
    if (this.serial && this.out.length) { const data = this.out[0].subarray(0, 64); this.asked = 'work'; this.out[0] = this.out[0].subarray(64); if (!this.out[0].length) this.out.shift(); return void this.ask(OUT, this.serial.out, 64, data); }
    if (this.hid?.out && this.lights !== null) { const data = Buffer.from([1, this.lights]); this.lights = null; this.asked = 'work'; return void this.ask(OUT, this.hid.out, 64, data); }
    const places = [this.hid, this.serial].filter(f => f?.in);
    if (!places.length) return;
    this.from = places[this.turn++ % places.length]; this.asked = this.ask(IN, this.from.in) ? 'news' : null;
  }
  news(done) {
    if (done === -1) { this.ask(FORGET); this.chip.x.chip_usb_done(); }   // it has nothing new
    else if (!(done & 7)) {
      const data = this.chip.read(done >> 3);
      if (this.from === this.serial) { if (data.length) this.chip.text(data); }
      else if (data.length) this.chip.say(`h ${data[0]} ${data.subarray(1).toString('hex')}`);
    }
    this.asked = null; this.poll();
  }
  /** Text for the serial port of the device. False: it has none, so somebody else must take it. */
  type(data) { if (!this.serial) return false; this.out.push(Buffer.from(data)); return true; }
}
