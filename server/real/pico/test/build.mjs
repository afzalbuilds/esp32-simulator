// Compiles the sketches of these tests for both chips: node server/real/pico/test/build.mjs <folder> [sketch] ...
// ARDUINO_CLI says where arduino-cli is. ARDUINO_DIRECTORIES_DATA says where the package rp2040:rp2040 is (default: engine/arduino).
import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../../../..'), [folder, ...wanted] = process.argv.slice(2);
if (!folder) { console.error('node server/real/pico/test/build.mjs <folder> [sketch] ...'); process.exit(1); }
const data = process.env.ARDUINO_DIRECTORIES_DATA || join(root, 'engine', 'arduino'), boards = { rp2040: 'rpipico', rp2350: 'rpipico2' };
const build = (sketch, chip) => new Promise(done => execFile(process.env.ARDUINO_CLI || 'arduino-cli',
  ['compile', '-j', '3', '--libraries', join(root, 'libraries'), '--build-property', `tools.ctags.pattern="${process.execPath}" "${join(root, 'server/real/functions.mjs')}" "{source_file}"`, '-b', `rp2040:rp2040:${boards[chip]}${['wireless', 'wifi'].includes(sketch) ? 'w' : ''}:flash=${chip === 'rp2040' ? 2097152 : 4194304}_65536${sketch === 'tasks' ? ',os=freertos' : ''}`, '--build-path', join(resolve(folder), `${sketch}-${chip}`), join(here, 'sketches', sketch)],
  { env: { ...process.env, ARDUINO_DIRECTORIES_DATA: data, ARDUINO_DIRECTORIES_USER: process.env.ARDUINO_DIRECTORIES_USER || join(data, 'user'), ARDUINO_BUILD_CACHE_PATH: join(resolve(folder), `cache-${chip}`), ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false' }, maxBuffer: 1 << 26 },
  (e, out, err) => { console.log(`${e ? 'FAILED' : 'ok    '}  ${sketch} for ${chip}${e ? `\n${err.slice(-3000)}` : ''}`); if (e) process.exitCode = 1; done(); }));
for (const sketch of wanted.length ? wanted : readdirSync(join(here, 'sketches'))) await Promise.all(Object.keys(boards).map(chip => build(sketch, chip)));
