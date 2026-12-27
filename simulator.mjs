#!/usr/bin/env node
// Start: node simulator.mjs      Options: --port 8032   --no-open
// Compile all examples now, so that they start faster later: node simulator.mjs --prepare
// Install Arduino libraries: node simulator.mjs --install "DHT sensor library" "Adafruit SSD1306@2.5.15"    --install examples: all that the examples use (tests: only for the tests)
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { compiler } from './server/build.mjs';
import { serve, version } from './server/http.mjs';

const args = process.argv.slice(2), wanted = args.includes('--port') ? Number(args[args.indexOf('--port') + 1]) : 8032;
if (Number(process.versions.node.split('.')[0]) < 22) { console.error(`This simulator needs Node.js 22 or newer. You have ${process.versions.node}. Get it from https://nodejs.org`); process.exit(1); }
if (args[0] === '--install') {
  const { install } = await import('./server/libraries.mjs');
  const list = folder => readFileSync(new URL(`./${folder}/libraries.txt`, import.meta.url), 'utf8').split(/\r?\n/).map(l => l.replace(/#.*/, '').trim()).filter(Boolean);
  if (args.length < 2) console.log('Which library? For example: node simulator.mjs --install "DHT sensor library"');
  // These lists are complete. Without them, everything that a library needs is installed, too.
  for (const [name, alone] of args.slice(1).flatMap(n => ['examples', 'tests'].includes(n) ? list(n === 'tests' ? 'test' : n).map(l => [l, true]) : [[n, false]])) {
    try { const done = await install(name, undefined, { alone }); console.log(done.length ? `Installed: ${done.join(', ')}` : `Already there: ${name}`); } catch (e) { console.error(e.message); process.exitCode = 1; }
  }
  process.exit();
}
if (!compiler) {
  console.error(`The C++ compiler is missing. Install it with:\n\n  ${{ darwin: 'xcode-select --install', win32: 'winget install -e --id MartinStorsjo.LLVM-MinGW.UCRT' }[process.platform] || 'sudo apt install g++'}\n\nThen close this terminal, open a new one, and start the simulator again.`);
  process.exit(1);
}
if (args[0] === '--prepare') {
  const { open } = await import('./server/http.mjs'), { Session } = await import('./server/session.mjs'), { prepareSecrets } = await import('./server/secrets.mjs');
  await prepareSecrets();
  for (const name of readdirSync(new URL('./examples', import.meta.url)).filter(n => /^\d/.test(n)).sort()) {
    const { files, circuit } = await open('examples', name), s = new Session('prepare', name);
    s.setCircuit(circuit);
    const r = await s.run(files, { start: false });
    s.close();
    if (!r.ok) process.exitCode = 1;
    console.log(r.ok ? `${name}: ${r.seconds.toFixed(1)} s` : `${name}: ${r.errors.slice(0, 3).map(e => `${e.file}:${e.line} ${e.text}`).join(' | ')}`);
  }
  process.exit();
}
let server;
for (let port = wanted; !server; port++) {
  try { server = await serve(port); } catch (e) { if (e.code !== 'EADDRINUSE' || port > wanted + 20) { console.error(`Cannot start: ${e.message}`); process.exit(1); } }
}
const address = `http://127.0.0.1:${server.address().port}/`;
console.log(process.env.SIMULATOR_HOST ? `The simulator ${version} is running. Open http://localhost:${server.address().port} in your browser, or the port that you chose.` : `The simulator is running: ${address}\nStop it with Ctrl+C.`);
if (!args.includes('--no-open')) {
  const [program, ...rest] = { darwin: ['open'], win32: ['cmd', '/c', 'start', '""'] }[process.platform] || ['xdg-open'];
  spawn(program, [...rest, address], { stdio: 'ignore', detached: true, windowsHide: true, windowsVerbatimArguments: true }).on('error', () => {}).unref();   // no browser found: the address is above
}
