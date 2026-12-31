// The Arduino IDE asks this program which simulated boards have a port now, as it asks other programs for the USB ports. The questions and
// answers are described at https://arduino.github.io/arduino-cli/latest/pluggable-discovery-specification/
// The simulator writes a small note for every open port into the folder "ports" of the kind of board, see server/real/platform.mjs. This program
// only reads these notes. It uses no network. Every kind of board has this program in its folder, but the Arduino IDE starts only one of them, so
// each one looks into all of these folders.
import { readdirSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const all = new URL('../', import.meta.url), say = answer => process.stdout.write(`${JSON.stringify(answer)}\n`);
const good = (eventType, more) => say({ eventType, message: 'OK', ...more });
/** Does the simulator still run that has written the note? */
const runs = number => { try { process.kill(number, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function ports() {
  const list = at => { try { return readdirSync(at).sort(); } catch { return []; } };   // no simulator has made the folder yet
  return list(all).map(kind => new URL(`${kind}/ports/`, all)).flatMap(folder => list(folder).filter(f => f.endsWith('.json')).map(f => new URL(f, folder))).flatMap(f => {
    try {
      const { address, name, board, process: number } = JSON.parse(readFileSync(f, 'utf8'));
      return runs(number) ? [{ address, label: name, protocol: 'simulator', protocolLabel: 'Tuts Simulator', properties: { simulated: board, name } }] : [];
    } catch { return []; }   // half written: the next look is a moment later
  });
}

let timer = null, shown = new Map();
function look() {
  const now = new Map(ports().map(p => [p.address, p]));
  for (const [address, { protocol }] of shown) if (!now.has(address)) say({ eventType: 'remove', port: { address, protocol } });
  for (const [address, port] of now) if (JSON.stringify(port) !== JSON.stringify(shown.get(address))) say({ eventType: 'add', port });
  shown = now;
}
const stop = () => { clearInterval(timer); shown.clear(); };
const answers = {
  HELLO: () => good('hello', { protocolVersion: 1 }), START: () => good('start'), LIST: () => say({ eventType: 'list', ports: ports() }),
  START_SYNC: () => { stop(); good('start_sync'); look(); timer = setInterval(look, 500); },
  STOP: () => { stop(); good('stop'); }, QUIT: () => { good('quit'); process.exit(0); }
};
createInterface({ input: process.stdin }).on('line', line => {
  const [word] = line.trim().split(' ');
  if (Object.hasOwn(answers, word)) answers[word](); else if (word) say({ eventType: 'command_error', error: true, message: `Unknown command ${word}` });
}).on('close', () => process.exit(0));   // the Arduino IDE is gone
