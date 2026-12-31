// A test bench for the worker pico.mjs: it takes the place of the server, and has a very small circuit. No page, no arduino-cli.
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { MessageChannel, Worker } from 'node:worker_threads';
import { symbols } from '../../elf.mjs';
import { WATCHED } from '../watched.mjs';

const pause = ms => new Promise(done => setTimeout(done, ms));

export class Board {
  /** kind: rp2040 or rp2350. chip, rom: the files of build.mjs. firmware: the .bin without its ending. folder: for the flash memory, it stays between two boards. other(message): what is no line and no text */
  constructor(options) { Object.assign(this, { i2c: {}, spi: null, wires: {}, addr2line: '', slower: 1 }, options, { lines: [], text: '', levels: {}, modes: {}, pwm: {}, ended: false }); }
  async start({ upload = false, before = [] } = {}) {
    mkdirSync(this.folder, { recursive: true });
    const bell = new Int32Array(new SharedArrayBuffer(4)), { port1, port2 } = new MessageChannel();
    const job = { kind: this.kind, chip: this.chip, rom: this.rom, firmware: this.firmware, flash: join(this.folder, 'flash.bin'), files: this.folder, megabytes: this.megabytes, upload, addr2line: this.addr2line, slower: this.slower, log: this.log, wireless: this.wireless, number: this.number,
      symbols: await symbols(`${this.firmware}.elf`, Object.keys(WATCHED)) };
    this.port = port1; this.bell = bell;
    port1.on('message', m => typeof m === 'string' ? m.split('\n').filter(Boolean).forEach(l => this.line(l)) : m.text ? this.text += Buffer.from(m.text).toString('latin1') : this.other?.(m));
    this.worker = new Worker(new URL('../../pico.mjs', import.meta.url), { workerData: { job, bell, port: port2 }, transferList: [port2] });
    this.worker.on('error', e => { this.error = e; });
    this.send(...before, 'G');
    return this;
  }
  send(...lines) { this.post({ lines: lines.join('\n') }); }
  post(message) { this.port.postMessage(message); Atomics.add(this.bell, 0, 1); Atomics.notify(this.bell, 0); }
  type(text) { this.post({ uart: 'usb', data: Buffer.from(text) }); }
  line(line) {
    this.lines.push(line);
    const [kind, a, b, c, ...more] = line.split(' ');
    if (kind === 'k') this.send(`K ${a}`);
    else if (kind === 'W' || kind === 'w') { this.levels[a] = +b; delete this.pwm[a]; if (this.wires[a] !== undefined) this.send(`D ${this.wires[a]} ${b}`); }
    else if (kind === 'M') this.modes[a] = +b;
    else if (kind === 'P') this.pwm[a] = { share: +b, hz: +c };
    else if (kind === 'Q' && b === 'i2c') {   // sda scl hertz address data count time
      const [scl, , address, data, count] = more, part = this.i2c[`${c} ${scl} ${(+address).toString(16)}`];
      if (part && data !== '-') part.write?.(Buffer.from(data, 'hex'));
      this.send(`J ${a} ${part ? 0 : 2} ${part && +count ? Buffer.from(part.read(+count)).toString('hex') : ''}`);
    } else if (kind === 'Q' && b === 'spi') this.send(`J ${a} ${Buffer.from(this.spi(Buffer.from(more[3], 'hex'), [c, more[0], more[1]].join(' '))).toString('hex')}`);
    else if (kind === 'Q') this.send(`J ${a}`);
  }
  /** Waits until this is true, or until the text of the board fits. */
  async until(ready, ms = 8000) {
    for (const from = Date.now(); ; await pause(5)) {
      if (this.error) throw this.error;
      const fit = () => ready instanceof RegExp ? ready.exec(this.text) : ready();
      let r = fit();
      if (r?.index + r?.[0]?.length === this.text.length) { await new Promise(ok => setTimeout(ok, 60)); r = fit(); }   // the text comes in pieces: the last number may have more digits
      if (r) return r;
      if (Date.now() - from > ms) throw new Error(`Nothing after ${ms / 1000} s: ${ready}. The text: ${JSON.stringify(this.text.slice(-300))}. The lines: ${this.lines.slice(-12).join(' | ').slice(0, 900)}`);
    }
  }
  /** One letter for the sketch, and its answer. */
  async ask(letter, answer) { this.text = ''; this.type(letter); return this.until(answer); }
  hints() { return this.lines.filter(l => l.startsWith('H ')).map(l => l.slice(2)); }
  async stop() { await this.worker.terminate(); this.port.close(); }
  forget() { rmSync(this.folder, { recursive: true, force: true }); }
}
