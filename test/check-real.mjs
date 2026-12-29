// Compiles the examples with the official ESP32 core, so that they also fit a real board. Needs arduino-cli
// (it is inside of the Arduino IDE) and an installed "esp32" core. The libraries come from the folder "libraries". Nothing is uploaded to a board.
//   npm run check-real [-- 01-blink ...]
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { copyFile, mkdir } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { boardOf, builtAs, fqbnOf } from '../parts/boards/index.mjs';
import { home, root } from '../server/build.mjs';

const cli = [process.env.ARDUINO_CLI, '/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli', '/opt/homebrew/bin/arduino-cli', '/usr/local/bin/arduino-cli', '/usr/bin/arduino-cli'].find(p => p && existsSync(p));
if (!cli) { console.error('arduino-cli was not found. Install the Arduino IDE, or set ARDUINO_CLI.'); process.exit(1); }
const wanted = process.argv.slice(2), names = readdirSync(join(root, 'examples')).filter(n => existsSync(join(root, 'examples', n, 'sketch.ino')) && (!wanted.length || wanted.includes(n)));
let bad = 0;
async function compile(name) {
  const part = JSON.parse(readFileSync(join(root, 'examples', name, 'circuit.json'))).parts.find(p => p.type === 'board'), board = builtAs(boardOf(part), part?.props?.usb, readFileSync(join(root, 'examples', name, 'sketch.ino'), 'utf8'));
  const from = join(root, 'examples', name), id = name.replace(/\W/g, '_'), dir = join(root, '.cache', 'real', id);
  await mkdir(dir, { recursive: true });
  for (const f of readdirSync(from).filter(f => /\.(ino|h|cpp)$/.test(f))) await copyFile(join(from, f), join(dir, f === 'sketch.ino' ? `${id}.ino` : f));
  if (/arduino_secrets\.h/.test(readdirSync(from).filter(f => /\.(ino|h)$/.test(f)).map(f => readFileSync(join(from, f), 'utf8')).join())) await copyFile(join(root, 'secrets.example.h'), join(dir, 'arduino_secrets.h'));
  const r = await new Promise(done => execFile(cli, ['compile', '--fqbn', fqbnOf(board), '--build-path', join(root, '.cache', 'real-build', id), '--warnings', 'default', '--jobs', String(Math.ceil(availableParallelism() / 4)), ...(existsSync(join(home, 'libraries')) ? ['--libraries', join(home, 'libraries')] : []), dir], { maxBuffer: 32 << 20 }, (e, out, err) => done({ ok: !e, out, err })));
  if (!r.ok) bad++;
  const problem = /(?:error|warning): .*/.exec(r.err)?.[0];
  console.log(r.ok ? `ok      ${name}: ${/Sketch uses \d+ bytes \(\d+%\)/.exec(r.out)?.[0] || ''}${problem ? ` (${problem})` : ''}` : `FAILED  ${name}: ${problem || r.err.trim().split('\n').pop()}`);
}
const list = [...names];
await compile(list.shift());   // the first one also compiles the core of the ESP32, and the others use that
await Promise.all([1, 2, 3].map(async () => { while (list.length) await compile(list.shift()); }));
process.exit(bad ? 1 : 0);
