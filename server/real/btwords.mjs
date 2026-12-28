// Real hardware mode, Bluetooth: how numbers, addresses and names look in the air and in the lines of the server.
export const u16 = v => [v & 255, v >> 8 & 255];
export const hex = b => Buffer.from(b).toString('hex'), orDash = s => s || '-', bytes = s => Buffer.from(!s || s === '-' ? '' : s, 'hex');
const turned = b => Buffer.from(b).reverse();   // in the air the last byte comes first
export const addressBytes = text => turned(Buffer.from(text.replaceAll(':', ''), 'hex')), addressText = b => hex(turned(b)).replace(/(..)(?=.)/g, '$1:');

/** Every service and every value has a number: 2, 4 or 16 bytes. The short ones are official, and stand for a long one with this end. */
const BASE = '-0000-1000-8000-00805f9b34fb';
export const uuidText = b => { const h = hex(turned(b)); return h.length < 32 ? h.padStart(8, '0') + BASE : h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5'); };
export const uuidBytes = text => turned(Buffer.from(text.endsWith(BASE) ? text.slice(text.startsWith('0000') ? 4 : 0, 8) : text.replaceAll('-', ''), 'hex'));
export const official = number => number.toString(16).padStart(8, '0') + BASE;

/** One connection. Everything goes in pieces. A whole message has its length and its channel in front (L2CAP). */
export class Link {
  /** closing: the line that tells the server that this board ends the connection */
  constructor(bluetooth, handle, id, closing, biggest) { Object.assign(this, { bluetooth, handle, id, closing, biggest, sent: 0, turn: 0, rest: null }); }
  send(channel, data) {
    const all = Buffer.concat([Buffer.from([...u16(data.length), ...u16(channel)]), Buffer.from(data)]);
    for (let at = 0; at < all.length; at += this.biggest) { const piece = all.subarray(at, at + this.biggest); this.bluetooth.send([2, ...u16(this.handle | (at ? 1 : 2) << 12), ...u16(piece.length)], piece); }
  }
  /** A piece from the firmware. */
  piece(first, data) {
    this.rest = first ? Buffer.from(data) : Buffer.concat([this.rest || Buffer.alloc(0), data]);
    if (this.rest.length < 4 || this.rest.length < 4 + this.rest.readUInt16LE(0)) return;
    const message = this.rest.subarray(4, 4 + this.rest.readUInt16LE(0)), channel = this.rest.readUInt16LE(2);
    this.rest = null;
    this.message(channel, message);
  }
  line() {}
}
