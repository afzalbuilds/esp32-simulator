// Builds the chip of the Pico boards: node server/real/pico/build.mjs <rp2350js-c.h> <folder>
// It needs clang with the target wasm32, and wasm-ld (CLANG and WASM_LD say where they are). The first file is the C version of the
// emulator rp2350js: prepare.mjs says which one, and stops when it is another. Two files come out: chip-pico.wasm and rom-rp2350.bin.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { prepare, rom2350 } from './prepare.mjs';

const here = dirname(fileURLToPath(import.meta.url)), [source, folder] = process.argv.slice(2);
if (!folder) { console.error('node server/real/pico/build.mjs <rp2350js-c.h> <folder>'); process.exit(1); }
const out = resolve(folder), clang = process.env.CLANG || 'clang', ld = process.env.WASM_LD || 'wasm-ld';
mkdirSync(out, { recursive: true });
const text = readFileSync(source, 'utf8');
writeFileSync(join(out, 'rp2350js-changed.h'), prepare(text));
writeFileSync(join(out, 'rom-rp2350.bin'), rom2350(text));
const run = (program, args) => execFileSync(program, args, { stdio: 'inherit' });
// -ffp-contract=off: the emulator calculates as JavaScript does, with every step rounded
run(clang, ['--target=wasm32', '-O2', '-w', '-nostdlib', '-ffreestanding', '-fno-math-errno', '-ffp-contract=off', '-mbulk-memory', '-msign-ext', '-mnontrapping-fptoint', '-I', out, '-c', join(here, 'chip.c'), '-o', join(out, 'chip-pico.o')]);
run(ld, ['--no-entry', '--strip-all', '--export-memory', '--allow-undefined', '-z', 'stack-size=262144', '--stack-first', join(out, 'chip-pico.o'), '-o', join(out, 'chip-pico.wasm')]);
console.log(`chip-pico.wasm: ${Math.round(statSync(join(out, 'chip-pico.wasm')).size / 1024)} KB`);
