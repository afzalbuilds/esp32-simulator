#!/usr/bin/env node
// Start: node simulator.mjs      Options: --port 8032   --no-open
import { spawn } from 'node:child_process';
import { compiler } from './server/build.mjs';
import { serve } from './server/http.mjs';

const args = process.argv.slice(2), wanted = args.includes('--port') ? Number(args[args.indexOf('--port') + 1]) : 8032;
if (Number(process.versions.node.split('.')[0]) < 22) { console.error(`This simulator needs Node.js 22 or newer. You have ${process.versions.node}. Get it from https://nodejs.org`); process.exit(1); }
if (!compiler) {
  console.error(`The C++ compiler is missing. Install it with:\n\n  ${{ darwin: 'xcode-select --install', win32: 'winget install -e --id MartinStorsjo.LLVM-MinGW.UCRT' }[process.platform] || 'sudo apt install g++'}\n\nThen close this terminal, open a new one, and start the simulator again.`);
  process.exit(1);
}
let server;
for (let port = wanted; !server; port++) {
  try { server = await serve(port); } catch (e) { if (e.code !== 'EADDRINUSE' || port > wanted + 20) { console.error(`Cannot start: ${e.message}`); process.exit(1); } }
}
const address = `http://127.0.0.1:${server.address().port}/`;
console.log(`The simulator is running: ${address}\nStop it with Ctrl+C.`);
if (!args.includes('--no-open')) {
  const [program, ...rest] = { darwin: ['open'], win32: ['cmd', '/c', 'start', '""'] }[process.platform] || ['xdg-open'];
  spawn(program, [...rest, address], { stdio: 'ignore', detached: true, windowsHide: true, windowsVerbatimArguments: true }).on('error', () => {}).unref();   // no browser found: the address is above
}
