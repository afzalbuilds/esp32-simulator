// How fast is the emulated chip on this computer? node server/real/ra4m1/test/speed.mjs <chip-ra4m1.wasm> <program.bin> [seconds]
// It runs the program without a circuit, and as fast as it can. 1.0 is a real board. The simulator needs more than 1.
// It counts the time of the processor, so other programs on this computer do not change the number much.
import { readFileSync } from 'node:fs';
const [chip, program, seconds = 5] = process.argv.slice(2), none = () => 0;
const env = Object.fromEntries(['pin', 'spi', 'serial', 'find', 'read', 'before', 'due', 'usb', 'watched', 'write', 'analog', 'unknown'].map(n => [n, none]));
const x = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(chip)), { env: { ...env, volts: () => -1 } }).exports;
new Uint8Array(x.memory.buffer).fill(0xff, x.place(0), x.place(0) + 0x40000).set(readFileSync(program), x.place(0) + 0x4000);
x.restart(0);
const SECOND = 240e6, go = to => { while (x.now() < to) { const t = x.run(Math.min(to, x.now() + 480000)); if (t < 0) x.restart(1); } };
go(SECOND / 2);                       // the engine of JavaScript gets faster in the first moment
const from = process.cpuUsage(); go(SECOND / 2 + seconds * SECOND);
const { user, system } = process.cpuUsage(from);
console.log(`${(seconds * 1e6 / (user + system)).toFixed(1)} x the speed of a real board${x.state(0) ? `, and the program made ${x.state(0)} mistakes` : ''}`);
