// Real hardware mode, Bluetooth LE: the phone pairs with the board, so that they can encrypt their messages. The way is "LE legacy pairing"
// without a code ("Just Works"), from the Bluetooth Core Specification 5.3, volume 3 part H. A sketch that insists on a code refuses this phone.
import { createCipheriv, randomBytes } from 'node:crypto';
import { u16 } from './btwords.mjs';

const CHANNEL = 6, REQUEST = 1, RESPONSE = 2, CONFIRM = 3, RANDOM = 4, FAILED = 5, KEY = 6, ASKED = 11;
/** AES-128. In the air and in the specification of Bluetooth the last byte comes first, in AES it is the other way round. */
export const encrypt = (key, block) => { const c = createCipheriv('aes-128-ecb', Buffer.from(key).reverse(), null).setAutoPadding(false); return Buffer.concat([c.update(Buffer.from(block).reverse()), c.final()]).reverse(); };
const xor = (a, b) => Buffer.from(a.map((v, i) => v ^ b[i])), NO_CODE = Buffer.alloc(16);

export class Pairing {
  constructor(link) { this.link = link; this.done = false; this.running = false; }
  start() {
    if (this.running || this.done) return;
    this.running = true;
    this.request = Buffer.from([REQUEST, 3, 0, 1, 16, 0, 1]);   // no keyboard and no display, please remember me, a key of 16 bytes
    this.link.send(CHANNEL, this.request);
  }
  /** Both sides prove with this value that they had chosen their random number before they saw the other one. */
  proof(random) {
    const { peer, bluetooth } = this.link, first = Buffer.concat([Buffer.from([peer.type, 0]), this.request, this.response]), second = Buffer.concat([bluetooth.own, peer.address, Buffer.alloc(4)]);
    return encrypt(NO_CODE, xor(encrypt(NO_CODE, xor(random, first)), second));
  }
  heard(m) {
    const { link } = this;
    if (m[0] === ASKED && !link.central) this.start();                       // the board wants it
    else if (m[0] === REQUEST) link.send(CHANNEL, [FAILED, 5]);              // the board asks another board: that is not possible here
    else if (m[0] === FAILED) this.end(false);
    else if (!this.running) return;
    else if (m[0] === RESPONSE) { this.response = Buffer.from(m); this.random = randomBytes(16); link.send(CHANNEL, [CONFIRM, ...this.proof(this.random)]); }
    else if (m[0] === CONFIRM) { this.promise = Buffer.from(m.subarray(1)); link.send(CHANNEL, [RANDOM, ...this.random]); }
    else if (m[0] === RANDOM) {
      const other = Buffer.from(m.subarray(1));
      if (!this.proof(other).equals(this.promise)) { link.send(CHANNEL, [FAILED, 4]); return this.end(false); }
      this.secret = encrypt(NO_CODE, Buffer.concat([this.random.subarray(0, 8), other.subarray(0, 8)]));
      link.bluetooth.event(0x3e, [5, ...u16(link.handle), ...new Uint8Array(10)]);   // the radio asks the firmware for the same key
    }
    else if (m[0] === KEY) this.end(true);                                   // a key for the next time. This phone does not keep it
  }
  /** The key of the firmware. From now on everything is encrypted, in the real world. */
  key(key) {
    if (!this.secret) return;
    const good = !!key && this.secret.equals(key);
    this.link.bluetooth.event(0x08, [good ? 0 : 6, ...u16(this.link.handle), good ? 1 : 0]);
    if (!good || !(this.response[6] & 1)) this.end(good);
  }
  end(good) { if (!this.running) return; this.running = false; this.done = good; this.link.paired(); }
}
