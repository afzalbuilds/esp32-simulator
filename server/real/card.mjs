// Real hardware mode: a memory card, as the pins see it. It speaks the SPI protocol of SD cards: commands of 6 bytes, blocks of 512 bytes.
import { Disk } from './fat.mjs';

const MS = 240000;
const crc7 = bytes => { let crc = 0; for (let v of bytes) for (let b = 0; b < 8; b++, v <<= 1) crc = crc << 1 ^ ((crc << 1 ^ v) & 0x80 ? 0x89 : 0); return (crc & 127) << 1 | 1; };
const table = Uint16Array.from({ length: 256 }, (_, i) => { let c = i << 8; for (let b = 0; b < 8; b++) c = c & 0x8000 ? c << 1 ^ 0x1021 : c << 1; return c; });
const crc16 = bytes => { let crc = 0; for (const v of bytes) crc = (crc << 8 ^ table[(crc >> 8 ^ v) & 255]) & 0xffff; return [crc >> 8, crc & 255]; };
const READY = 0, IDLE = 1, UNKNOWN = 4;

export class Card {
  constructor(folder, gb, hint) { Object.assign(this, { folder, gb, hint, disk: null, on: false, state: IDLE, wakes: 0, big: gb > 2, wrote: false, dirty: 0, last: 0 }); this.select(); }
  /** The CS pin went LOW: a new conversation. */
  select() { this.out = []; this.at = 0; this.command = []; this.next = -1; this.write = -1; this.block = null; this.many = false; }
  say(...bytes) { this.out = bytes; this.at = 0; }
  send(data) { return [0xff, 0xfe, ...data, ...crc16(data)]; }
  /** Bytes go in and out at the same time. */
  transfer(data, count) {
    const n = Math.max(data.length, count), back = Buffer.alloc(n, 0xff);
    for (let i = 0; i < n; i++) back[i] = this.byte(i < data.length ? data[i] : 0xff);
    return back.subarray(0, count);
  }
  byte(v) {
    if (this.at >= this.out.length && this.next >= 0) this.say(...this.send(this.disk.read(this.next++)));
    const out = this.at < this.out.length ? this.out[this.at++] : 0xff;
    if (this.block) {   // a block from the sketch, and two bytes for its checksum
      this.block[this.got++] = v;
      if (this.got === 514) { this.disk.write(this.write++, this.block.subarray(0, 512)); this.wrote = true; this.block = null; this.say(0x05, 0, 0); if (!this.many) this.write = -1; }
    } else if (this.write >= 0 && !this.command.length && (v === 0xfe || v === 0xfc)) { this.block = Buffer.alloc(514); this.got = 0; }
    else if (this.many && v === 0xfd) { this.many = false; this.write = -1; this.say(0xff, 0, 0); }
    else if (this.command.length || (v & 0xc0) === 0x40) { this.command.push(v); if (this.command.length === 6) { const c = this.command; this.command = []; this.run(c[0] & 63, c.slice(1, 5).reduce((a, b) => a * 256 + b)); } }
    return out;
  }
  run(command, value) {
    const special = this.special, block = this.big ? value : value >>> 9, inside = block < this.disk?.size;
    this.special = false; this.next = -1; this.write = -1;
    const say = (...rest) => this.say(0xff, this.state, ...rest);
    if (command === 0) {   // the start. Files that are new in the folder come onto the disk now, but not while the folder does not have everything of the disk
      if (this.save()) this.disk = new Disk(this.folder, this.gb, this.hint);
      this.on = true; this.state = IDLE; this.wakes = 0; return say();
    }
    if (!this.on) return;
    if (special && command === 41) { if (++this.wakes > 1) this.state = READY; return say(); }
    if (special && [13, 23, 42].includes(command)) return say(...command === 13 ? [0, ...this.send(Buffer.alloc(64))] : []);
    if (special && command === 51) return say(...this.send(Buffer.from([2, 0x35, 0, 0, 0, 0, 0, 0])));
    if (command === 1) { this.state = READY; return say(); }
    if (command === 8) return say(0, 0, value >>> 8 & 15, value & 255);
    if (command === 9) return say(...this.send(this.about()));
    if (command === 10) { const id = [...Buffer.from('\x03SIMCARD\x10\x00\x00\x00\x01\x01\x9c', 'latin1')]; return say(...this.send(Buffer.from([...id, crc7(id)]))); }
    if (command === 12) return this.say(0xff, 0xff, this.state, 0);
    if (command === 13) return say(0);
    if (command === 17 && inside) return say(...this.send(this.disk.read(block)));
    if (command === 18 && inside) { say(); this.next = block; return; }
    if ((command === 24 || command === 25) && inside) { say(); this.write = block; this.many = command === 25; return; }
    if (command === 55) { this.special = true; return say(); }
    if (command === 58) return say(this.state === READY ? this.big ? 0xc0 : 0x80 : 0, 0xff, 0x80, 0);
    if ([16, 32, 33, 38, 59].includes(command)) return say();
    this.say(0xff, this.state | ([17, 18, 24, 25].includes(command) ? 0x40 : UNKNOWN));
  }
  /** What the card says about its size. */
  about() {
    const n = this.disk.size, b = this.big ? [0x40, 0x0e, 0, 0x32, 0x5b, 0x59, 0, n / 1024 - 1 >> 16 & 63, n / 1024 - 1 >> 8 & 255, n / 1024 - 1 & 255, 0x7f, 0x80, 0x0a, 0x40, 0] : (c => [0, 0x26, 0, 0x32, 0x5b, 0x5a, 0x80 | c >> 10, c >> 2 & 255, (c & 3) << 6 | 0x2d, 0xb7, 0xff, 0x80, 0x0a, 0x80, 0])(n / 1024 - 1 & 4095);
    return Buffer.from([...b, crc7(b)]);
  }
  /** Some milliseconds after the last change, the files are in the folder too. */
  tick(now) {
    if (this.wrote) { this.wrote = false; this.dirty ||= now; this.last = now; }
    if (this.dirty && (now - this.last > 10 * MS || now - this.dirty > 300 * MS)) this.save(now);
  }
  /** False: something is not in the folder yet. Then tick() tries it again, every two seconds. */
  save(now) {
    const good = this.disk?.save() !== false;
    if (good) this.dirty = 0; else if (now) this.dirty = this.last = now + 2000 * MS; else this.dirty ||= 1;
    return good;
  }
}
