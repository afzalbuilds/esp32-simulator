// Builds the chip of the Uno R4 boards: node server/real/ra4m1/build.mjs <folder>. One file comes out: chip-ra4m1.wasm.
// It needs clang with the target wasm32, and wasm-ld (CLANG and WASM_LD say where they are). Nothing else: all of the source is in this folder and in pico/.
import { execFileSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), [folder] = process.argv.slice(2);
if (!folder) { console.error('node server/real/ra4m1/build.mjs <folder>'); process.exit(1); }
const out = resolve(folder), object = join(out, 'chip-ra4m1.o'), wasm = join(out, 'chip-ra4m1.wasm');
mkdirSync(out, { recursive: true });
const run = (program, args) => execFileSync(program, args, { stdio: 'inherit' });
// -ffp-contract=off: a multiplication and an addition are two steps with two roundings, as in the real chip
run(process.env.CLANG || 'clang', ['--target=wasm32', '-O2', '-w', '-nostdlib', '-ffreestanding', '-fno-math-errno', '-ffp-contract=off', '-mbulk-memory', '-msign-ext', '-mnontrapping-fptoint', '-c', join(here, 'chip.c'), '-o', object]);
run(process.env.WASM_LD || 'wasm-ld', ['--no-entry', '--strip-all', '--export-memory', '--allow-undefined', '-z', 'stack-size=65536', '--stack-first', object, '-o', wasm]);
console.log(`chip-ra4m1.wasm: ${Math.round(statSync(wasm).size / 1024)} KB`);
