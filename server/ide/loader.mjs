// Writes a finished firmware into the flash memory of a board, through its port. On the other end works the program that is built into every
// ESP32, the same one as on a real board. Espressif describes how to talk to it, and this file was written from there:
// https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/serial-protocol.html
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import { Client, DTR_OFF, DTR_ON, RTS_OFF, RTS_ON } from './line.mjs';

const SYNC = 0x08, SPI_SET_PARAMS = 0x0b, SPI_ATTACH = 0x0d, CHANGE_BAUDRATE = 0x0f, FLASH_DEFL_BEGIN = 0x10, FLASH_DEFL_DATA = 0x11, SPI_FLASH_MD5 = 0x13;
const BLOCK = 1024, SECTOR = 4096, FAST = 460800;   // the chip takes 1024 bytes at once. When they come faster, it loses some
const END = 0xc0, ESCAPE = 0xdb;
const wrongs = { 5: 'it did not understand the message', 6: 'it could not do that', 7: 'some bytes were wrong on the way', 8: 'the flash memory was not written right', 9: 'the flash memory cannot be read', 11: 'the data cannot be unpacked' };
const sleep = ms => new Promise(ok => setTimeout(ok, ms));
const words = (...n) => { const b = Buffer.alloc(4 * n.length); n.forEach((v, i) => b.writeUInt32LE(v >>> 0, 4 * i)); return b; };
const hex = n => `0x${n.toString(16).padStart(8, '0')}`;

/** A board that waits for an upload. */
class Loader {
  constructor(client) { Object.assign(this, { client, packet: null, escaped: false, answers: [], bell: null }); }
  /** Every message is between two bytes 0xC0. Text between the messages does not count. */
  hear(bytes) {
    for (const b of bytes) {
      if (b === END) { if (this.packet?.length) { this.answers.push(Buffer.from(this.packet)); this.packet = null; this.bell?.(); } else this.packet = []; }
      else if (this.packet && b === ESCAPE) this.escaped = true;
      else if (this.packet) { this.packet.push(this.escaped ? { 0xdc: END, 0xdd: ESCAPE }[b] ?? b : b); this.escaped = false; }
    }
  }
  async answer(command, ms) {
    for (const end = Date.now() + ms; ;) {
      for (let a; (a = this.answers.shift());) if (a[0] === 1 && a[1] === command) return a;
      const left = end - Date.now();
      if (left <= 0 || this.client.gone) return null;
      await new Promise(ok => { const timer = setTimeout(ok, left); this.bell = () => { clearTimeout(timer); ok(); }; });
    }
  }
  send(command, data, check = 0) {
    const head = Buffer.alloc(8), out = [END];
    head[1] = command; head.writeUInt16LE(data.length, 2); head.writeUInt32LE(check, 4);
    for (const b of Buffer.concat([head, data])) if (b === END) out.push(ESCAPE, 0xdc); else if (b === ESCAPE) out.push(ESCAPE, 0xdd); else out.push(b);
    this.client.write(Buffer.from([...out, END]));
  }
  /** Sends a command and waits until the chip has done it. Returns the data of the answer: the last four bytes only say if it was good. */
  async do(command, data, { check = 0, ms = 5000 } = {}) {
    this.send(command, data, check);
    const a = await this.answer(command, ms);
    if (!a) throw new Error('The board gives no answer.');
    const body = a.subarray(8), state = body.subarray(-4);
    if (state[0]) throw Object.assign(new Error(`The board stopped the upload: ${wrongs[state[1]] || `error ${state[1]}`}.`), { lost: state[1] === 5 || state[1] === 7 });
    return body.subarray(0, -4);
  }
  async begin() {
    await this.client.control(DTR_OFF); await this.client.control(RTS_ON);    // EN is LOW: the chip is off
    await sleep(100);
    await this.client.control(DTR_ON); await this.client.control(RTS_OFF);    // it starts, and GPIO 0 is LOW: it waits for an upload
    await this.client.control(DTR_OFF);
    // On a slow computer, the emulated chip needs some seconds for its start. After 2 seconds we ask less often, because the chip answers every question.
    for (const from = Date.now(); Date.now() - from < 20000;) {
      this.send(SYNC, Buffer.from([7, 7, 0x12, 0x20, ...Array(32).fill(0x55)]));
      if (await this.answer(SYNC, Date.now() - from < 2000 ? 100 : 500)) { await sleep(50); this.answers = []; return; }   // it answers eight times
    }
    throw new Error('The board does not begin with the upload. Is the simulator running, and is the port of the board switched on there?');
  }
  async speed(baud) { await this.do(CHANGE_BAUDRATE, words(baud, 0)); await this.client.baud(baud); }
  sum(at, size) { return this.do(SPI_FLASH_MD5, words(at, size, 0, 0), { ms: 60000 }).then(String); }
  /** What is already there stays there, for example the program that starts the sketch. Returns false when there was nothing to do. */
  async write(at, data, progress = () => {}) {
    const md5 = createHash('md5').update(data).digest('hex');
    if (await this.sum(at, data.length) === md5) return false;
    const small = deflateSync(data, { level: 9 }), count = Math.ceil(small.length / BLOCK);
    await this.do(FLASH_DEFL_BEGIN, words(Math.ceil(data.length / SECTOR) * SECTOR, count, BLOCK, at), { ms: 60000 });
    for (let n = 0; n < count; n++) {
      const piece = small.subarray(n * BLOCK, (n + 1) * BLOCK);
      for (let again = 0; ; again++) {   // when bytes got lost on the way, the chip has not used the block, and it can come again
        try { await this.do(FLASH_DEFL_DATA, Buffer.concat([words(piece.length, n, 0, 0), piece]), { check: piece.reduce((sum, b) => sum ^ b, 0xef), ms: 30000 }); break; }
        catch (e) { if (!e.lost || again === 3) throw e; await sleep(50); this.answers = []; }
      }
      progress(Math.floor((n + 1) / count * 100));
    }
    if (await this.sum(at, data.length) !== md5) throw new Error('The flash memory has something else now than it should have. Please try it again.');
    return true;
  }
  async end() { await this.client.control(RTS_ON); await sleep(100); await this.client.control(RTS_OFF); }   // the chip starts the new program
}

/** pieces: [{ at, data, name }]. say(text) tells the person what happens. */
export async function upload(address, pieces, say = () => {}, fast = FAST) {
  let loader;
  const client = await Client.open(address, { data: d => loader?.hear(d), closed: () => loader?.bell?.() }).catch(e => { throw e.code ? e : new Error('Another program uses the port of the board, for example a Serial Monitor. Close it first.'); });
  loader = new Loader(client);
  try {
    say('Connecting...');
    await loader.begin();
    await loader.do(SPI_ATTACH, words(0, 0));
    await loader.do(SPI_SET_PARAMS, words(0, 4 << 20, 65536, SECTOR, 256, 0xffff));
    await loader.speed(fast);
    for (const { at, data, name } of pieces) {
      let last = -10;
      const done = await loader.write(at, data, share => { if (share >= last + 10) { last = share - share % 10; say(`Writing ${name} at ${hex(at)}... ${last} %`); } });
      if (!done) say(`${name} at ${hex(at)} is already there.`);
    }
    await loader.end();
    say('Done. The board starts the new sketch.');
  } finally { await client.close(); }
}

/** What the Arduino IDE has built, and where it goes. In the place behind the table is a note about updates: empty means that the first program starts. */
export function pieces(folder, name) {
  const read = end => { const file = join(folder, name + end); if (!existsSync(file)) throw new Error(`The file ${name}${end} is missing. Please build the sketch again.`); return readFileSync(file); };
  return [{ at: 0x1000, name: 'the start program', data: read('.bootloader.bin') }, { at: 0x8000, name: 'the partition table', data: read('.partitions.bin') },
    { at: 0xe000, name: 'an empty note about updates', data: Buffer.alloc(0x2000, 0xff) }, { at: 0x10000, name: 'the sketch', data: read('.bin') }];
}
