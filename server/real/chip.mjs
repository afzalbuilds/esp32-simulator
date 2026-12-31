// Real hardware mode. For the server this program is a sketch like any other: the same lines on the channel (they are explained in
// runtime/src/sim.h), and Serial on stdin and stdout. Inside is an emulated chip, and it runs the real firmware: see core.mjs for the
// ESP32 family, avr.mjs for the Arduino Uno R3 and the Nano, and pico.mjs for the Raspberry Pi Pico boards.
// Here is only what has to do with the outside: the channel, Serial, and the connections to the internet.
import { writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { MessageChannel, Worker } from 'node:worker_threads';
import { boardOf } from '../../parts/boards/index.mjs';
import { CrashReader } from './crash.mjs';
import { FlashFiles } from './flashfs.mjs';
import { Router } from './pico/router.mjs';
import { Modem } from './ra4m1/modem.mjs';
import { Sockets } from './sockets.mjs';

const job = JSON.parse(process.env.SIM_CHIP), server = +process.env.SIM_PORT, token = process.env.SIM_TOKEN;
const bell = new Int32Array(new SharedArrayBuffer(4)), { port1: chip, port2 } = new MessageChannel();
const tell = m => { chip.postMessage(m); Atomics.add(bell, 0, 1); Atomics.notify(bell, 0); };

const channel = connect(server, '127.0.0.1', () => channel.write(`${token} channel\nR\n`));
let rest = '';
channel.setNoDelay(true);
channel.setEncoding('utf8');
channel.on('data', d => { const end = d.lastIndexOf('\n'); if (end < 0) { rest += d; return; } let lines = rest + d.slice(0, end); rest = d.slice(end + 1); if (modem || router) lines = (modem || router).lines(lines); else if (/^[yd] /m.test(lines)) lines = lines.split('\n').filter(l => l[0] === 'y' ? void sockets.neighbour(l) : l[0] === 'd' ? void message(l) : true).join('\n'); if (lines) tell({ lines }); });
const message = line => { const datagram = sockets.datagram(line); if (datagram) tell({ datagram }); };
channel.on('error', () => {});
channel.on('close', () => process.exit(0));   // Stop, or the simulator is gone. The flash memory is already in its file

const { chip: about, usb } = boardOf({ props: { model: job.model } }), CORES = { avr: './avr.mjs', rp2: './pico.mjs', ra4m1: './ra4m1.mjs' }, core = CORES[about.arch] || './core.mjs';   // another kind of chip has another emulator
const monitor = usb ? 'usb' : 0;   // where the Serial Monitor is
process.stdin.on('data', d => tell({ uart: monitor, data: d }));
process.stdin.on('error', () => {});
process.stdout.on('error', () => {});
/** The second chip has loaded a new sketch over Wi-Fi. This program ends, and the server starts the board again with it: see updated() in session.mjs. */
const renew = program => { writeFileSync(`${job.flash}.program`, program); channel.end('X update\n', () => process.exit(1)); };
const sockets = new Sockets({ port: server, token, tell: event => tell({ net: event }), say: line => channel.write(`${line}\n`), names: job.names });
const modem = job.kind === 'unor4wifi' ? new Modem({ sockets, send: data => tell({ uart: 'modem', data }), say: line => channel.write(`${line}\n`), number: job.number, renew }) : null;   // the second chip of the Uno R4 WiFi
const router = job.wireless ? new Router({ sockets, send: tell, say: line => channel.write(`${line}\n`), number: job.number }) : null;   // a Pico W sends whole Ethernet frames

const hint = text => { const say = () => channel.write(`H ${text}\n`); if (channel.connecting) channel.once('connect', say); else say(); };
const files = job.use && new FlashFiles({ flash: job.flash, firmware: job.firmware, fresh: job.upload, place: job.files, use: job.use, hint });
job.images = files ? await files.before().catch(e => files.give(`The tab Files does not work for this board now: ${e.path?.startsWith(job.files) ? `this computer cannot read or write "${e.path.slice(job.files.length + 1)}"` : e.message}. The files on the board stay as they are. EN tries it again.`)) : [];
const worker = new Worker(new URL(core, import.meta.url), { workerData: { job, bell, port: port2 }, transferList: [port2] });
const crashes = job.rom && !about.core ? new CrashReader({ firmware: job.firmware, rom: job.rom, source: job.source, addr2line: job.addr2line, hint }) : null;   // the other chips say it themselves
let held = null;   // text that waits for its speed: the line with the speed goes another way than the text
chip.on('message', m => {
  if (typeof m === 'string') { channel.write(m); if (/^B /m.test(m)) { held ||= []; setTimeout(() => { if (held) process.stdout.write(Buffer.concat(held)); held = null; }, 5); } }
  else if (m.text) { if (!job.port) crashes?.read(typeof m.text === 'string' ? m.text : Buffer.from(m.text).toString('latin1')); if (held) held.push(Buffer.from(m.text)); else process.stdout.write(m.text); }
  else if (m.stack) crashes.more = m.stack;
  else if (m.modem !== undefined) modem.hear(m.modem && Buffer.from(m.modem));
  else if (m.air) router.take(m.air);
  else if (m.ops) sockets.take(m.ops);
  else if (m.took) sockets.took(m);
  else if (m.visit) sockets.visit(m);
  else if (m.asked) sockets.asked(m.asked);
  else if (m.told) sockets.told(m);
  else if (m.flash) files?.changed(...m.flash);
  else if (m.ours !== undefined) crashes.addr2line = m.ours ? job.addr2line : '';   // another firmware has other lines
  else if (m.end) channel.end(() => process.exit(1));
});
worker.on('error', e => { channel.write(`H The emulated chip did not start: ${String(e.message).replace(/\s+/g, ' ').slice(0, 400)}\n`); channel.end(() => process.exit(1)); });
