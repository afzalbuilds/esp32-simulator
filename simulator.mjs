#!/usr/bin/env node
// Start: node simulator.mjs      Options: --port 8032   --no-open
// Compile all examples now, so that they start faster later: node simulator.mjs --prepare
// For AI agents, over the input and output of this program (see docs/MCP.md): node simulator.mjs --mcp      Option: --no-page
// Test projects and write a report (see docs/TESTING.md): node simulator.mjs --test my-lamp ../sketches --junit report.xml      Option: --real
// Install Arduino libraries: node simulator.mjs --install "DHT sensor library" "Adafruit SSD1306@2.5.15"    --install examples: all that the examples use (tests: only for the tests)
// Get what real hardware mode needs, see docs/REAL-HARDWARE.md: node simulator.mjs --install real      For another board: --install real "XIAO ESP32S3"
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { compiler, noCompiler } from './server/build.mjs';
import { serve, version } from './server/http.mjs';
import { places } from './server/queue.mjs';

const args = process.argv.slice(2), wanted = args.includes('--port') ? Number(args[args.indexOf('--port') + 1]) : 8032;
if (Number(process.versions.node.split('.')[0]) < 22) { console.error(`This simulator needs Node.js 22 or newer. You have ${process.versions.node}. Get it from https://nodejs.org`); process.exit(1); }
if (places.wrong) { console.error(places.wrong); process.exit(1); }
if (args[0] === '--install' && args[1] === 'real') { const { inTerminal } = await import('./server/real/install.mjs'); process.exit(await inTerminal(args.slice(2)) ? 0 : 1); }
if (args[0] === '--install') {
  const { install } = await import('./server/libraries.mjs');
  const list = place => readFileSync(place, 'utf8').split(/\r?\n/).map(l => l.replace(/#.*/, '').trim()).filter(Boolean);
  if (args.length < 2) console.log('Which library? For example: node simulator.mjs --install "DHT sensor library"');
  // Our own lists are complete. For all others, everything that a library needs is installed, too. A file has one name in each line.
  const wanted = n => ['examples', 'tests'].includes(n) ? list(new URL(`./${n === 'tests' ? 'test' : n}/libraries.txt`, import.meta.url)).map(l => [l, true]) : n.endsWith('.txt') && existsSync(n) ? list(n).map(l => [l, false]) : [[n, false]];
  for (const [name, alone] of args.slice(1).flatMap(wanted)) {
    try { const done = await install(name, undefined, { alone }); console.log(done.length ? `Installed: ${done.join(', ')}` : `Already there: ${name}`); } catch (e) { console.error(e.message); process.exitCode = 1; }
  }
  process.exit();
}
if (args.includes('--mcp')) await (await import('./server/mcp.mjs')).overStdio({ page: !args.includes('--no-page') });   // for AI agents. It ends together with the program that started it
if (!compiler && args[0] !== '--test') { console.error(noCompiler); process.exit(1); }
if (args[0] === '--test') process.exit(await (await import('./server/testing.mjs')).testCommand(args.slice(1), { version }).catch(e => { console.error(e.message); return 2; }));
if (args[0] === '--prepare') {
  const { open } = await import('./server/http.mjs'), { Session } = await import('./server/session.mjs'), { prepareSecrets } = await import('./server/secrets.mjs');
  const { boardIn, onlyReal } = await import('./parts/boards/index.mjs'), { state } = await import('./server/real/install.mjs');
  await prepareSecrets();
  for (const name of readdirSync(new URL('./examples', import.meta.url)).filter(n => /^\d/.test(n)).sort()) {
    const { files, circuit } = await open('examples', name), board = boardIn(circuit);
    // The boards without an ESP32 need the package of their maker. The Docker image and a new computer do not have it, and that is no mistake.
    if (onlyReal(board) && !(await state(board.chipId)).ready) { console.log(`${name}: left out, the package for the ${board.name} is not here`); continue; }
    const s = new Session('prepare', name);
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
if (process.env.SIMULATOR_COMPILERS) console.log(`At most ${places.most} ${places.most === 1 ? 'compiler works' : 'compilers work'} at the same time.`);
if (!args.includes('--no-open')) {
  const [program, ...rest] = { darwin: ['open'], win32: ['cmd', '/c', 'start', '""'] }[process.platform] || ['xdg-open'];
  spawn(program, [...rest, address], { stdio: 'ignore', detached: true, windowsHide: true, windowsVerbatimArguments: true }).on('error', () => {}).unref();   // no browser found: the address is above
}
