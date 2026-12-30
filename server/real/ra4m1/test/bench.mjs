// A test bench for the worker ra4m1.mjs: it takes the place of the server, and has a very small circuit. The bench of the Pico does the most.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { MessageChannel, Worker } from 'node:worker_threads';
import { symbols } from '../../elf.mjs';
import { Board } from '../../pico/test/bench.mjs';
import { WATCHED } from '../watched.mjs';

export class R4 extends Board {
  /** kind: unor4wifi, minima or nanor4. chip: the file of build.mjs. firmware: the .bin without its ending. folder: for the EEPROM, it stays between two boards. job: more for the worker */
  async start({ before = [] } = {}) {
    mkdirSync(this.folder, { recursive: true });
    const bell = new Int32Array(new SharedArrayBuffer(4)), { port1, port2 } = new MessageChannel();
    const job = { kind: this.kind, chip: this.chip, firmware: this.firmware, flash: join(this.folder, 'flash.bin'), files: this.folder, addr2line: this.addr2line, slower: this.slower,
      symbols: await symbols(`${this.firmware}.elf`, Object.keys(WATCHED)), ...this.job };
    this.port = port1; this.bell = bell;
    port1.on('message', m => typeof m === 'string' ? m.split('\n').filter(Boolean).forEach(l => this.line(l)) : m.text ? this.text += Buffer.from(m.text).toString('latin1') : this.other?.(m));
    this.worker = new Worker(new URL('../../ra4m1.mjs', import.meta.url), { workerData: { job, bell, port: port2, ...this.data }, transferList: [port2] });
    this.worker.on('error', e => { this.error = e; });
    this.send(...before, 'G');
    return this;
  }
}
