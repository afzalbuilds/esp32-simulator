// The Cortex-M4 of this folder against the Cortex-M33 of the emulator rp2350js: thousands of small random programs have to end with the same registers and memory.
//   RP2350JS=<folder with rp2350js-changed.h> node --test server/real/ra4m1/test/core.test.mjs
// The folder is the one that server/real/pico/build.mjs made. The test needs clang for this computer. Without them it is skipped.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const here = dirname(fileURLToPath(import.meta.url)), other = resolve(process.env.RP2350JS || '.cache/pico'), clang = process.env.CLANG || 'clang', run = promisify(execFile);
const can = () => { try { execFileSync(clang, ['--version'], { stdio: 'ignore' }); return true; } catch { return false; } };
const why = !existsSync(join(other, 'rp2350js-changed.h')) ? 'the other emulator is not there' : !can() ? 'there is no clang' : false;

test('random programs end in the same way on both processors', { skip: why }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'r4-core-')), program = join(folder, 'same');
  try {
    // Two files, because both chips use the same names
    await Promise.all(['ours', 'same'].map(f => run(clang, ['-O1', '-w', '-ffp-contract=off', '-I', other, '-c', join(here, `${f}.c`), '-o', join(folder, `${f}.o`)])));
    await run(clang, [join(folder, 'ours.o'), join(folder, 'same.o'), '-lm', '-o', program]);
    const { stdout } = await run(program, ['20000', '1']).catch(e => e), [, all, ended, , different] = /(\d+) programs, (\d+) ran to the end, (\d+) stopped at a mistake on both, (\d+) different/.exec(stdout) || [];
    assert.equal(all, '20000', stdout.slice(-500)); assert.equal(different, '0', stdout.slice(0, 2000)); assert.ok(+ended > 15000, `only ${ended} ran to the end`);
  } finally { rmSync(folder, { recursive: true, force: true }); }
});
