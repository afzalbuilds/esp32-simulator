// Compiles the sketches of these tests for the three boards: node server/real/ra4m1/test/build.mjs <folder> [sketch] ... "pins" or "pins:minima"
// ARDUINO_CLI says where arduino-cli is. ARDUINO_DIRECTORIES_DATA says where the package arduino:renesas_uno is (default: engine/arduino-r4).
// ARDUINO_SERVO: the folder of the library Servo of Arduino (1.2.2 or newer), which does not come with the package.
import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), root = resolve(here, '../../../..'), [folder, ...wanted] = process.argv.slice(2);
if (!folder) { console.error('node server/real/ra4m1/test/build.mjs <folder> [sketch] ...'); process.exit(1); }
const data = process.env.ARDUINO_DIRECTORIES_DATA || join(root, 'engine', 'arduino-r4'), servo = process.env.ARDUINO_SERVO;
const all = readdirSync(join(here, 'sketches')), only = { matrix: ['unor4wifi'], wifi: ['unor4wifi'] };      // these need parts of one board
const jobs = (wanted.length ? wanted : all).flatMap(w => { const [sketch, board] = w.split(':'); return (board ? [board] : only[sketch] || ['unor4wifi', 'minima', 'nanor4']).map(b => [sketch, b]); });
const build = ([sketch, board]) => new Promise(done => execFile(process.env.ARDUINO_CLI || 'arduino-cli',
  ['compile', '-j', '2', '--libraries', process.env.ARDUINO_LIBRARIES || join(root, 'libraries'), ...servo ? ['--library', servo] : [], '--build-property', `tools.ctags.pattern="${process.execPath}" "${join(root, 'server/real/functions.mjs')}" "{source_file}"`, '-b', `arduino:renesas_uno:${board}`, '--build-path', join(resolve(folder), `${sketch}-${board}`), join(here, 'sketches', sketch)],
  { env: { ...process.env, ARDUINO_DIRECTORIES_DATA: data, ARDUINO_DIRECTORIES_USER: process.env.ARDUINO_DIRECTORIES_USER || join(data, 'user'), ARDUINO_BUILD_CACHE_PATH: join(resolve(folder), `cache-${board}`), ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false' }, maxBuffer: 1 << 26 },
  (e, out, err) => { console.log(`${e ? 'FAILED' : 'ok    '}  ${sketch} for ${board}${e ? `\n${err.slice(-3000)}` : ''}`); if (e) process.exitCode = 1; done(); }));
// Each board has its own line: two of them never write into the same cache
await Promise.all(['unor4wifi', 'minima', 'nanor4'].map(async board => { for (const job of jobs.filter(j => j[1] === board)) await build(job); }));
