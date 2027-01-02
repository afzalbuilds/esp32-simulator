// node guard.mjs <program> <arguments …>: starts a program for the simulator. When the simulator stops the build, or when somebody kills the simulator, this program here notices it: its input
// ends. Then it ends the other one with all its compilers. Without that, they would go on alone, and write into files that the next build needs.
import { spawn } from 'node:child_process';
import { endAll } from './launch.mjs';

const [file, ...args] = process.argv.slice(2), child = spawn(file, args, { stdio: ['ignore', 'inherit', 'inherit'], detached: process.platform !== 'win32', windowsHide: true });
let ending;
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => {});   // Ctrl+C reaches everybody in the terminal. The simulator decides
child.on('error', e => { console.error(e.message); process.exit(127); });
process.stdin.on('error', () => {}).on('close', () => { if (child.pid) ending = endAll(child.pid).then(() => process.exit(1)); }).resume();
child.on('exit', code => { if (!ending) process.exit(code ?? 1); });
