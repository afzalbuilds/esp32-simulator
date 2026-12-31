// Uploads a sketch to a simulated board whose chip has no emulated boot loader: the Arduino Uno R3, the Nano, the boards with an RA4M1, and the
// Raspberry Pi Pico boards. A real one gets its program in three different ways, and two of them are not a serial port: a Pico shows a folder on
// the computer. Here all of them get it in the same way, with two orders that belong to the simulator (line.mjs):
//   PROGRAM {"board": "pico-w", "sizes": [n, m], "sha256": "..."}    the answer is empty, or it says why not. Then come n and m bytes as data
//   PROGRAM without a text                                          the answer comes when the board has the program: empty, or what is wrong
// The first file is the program, as a real board gets it. The second one is the .elf file. Nothing of it goes into the chip: the simulator finds the
// names of functions in it, for the Wi-Fi of a Pico W and for the message after a crash.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOARD, Client, PROGRAM } from './line.mjs';

const busy = 'Another program uses the port of the board, for example a Serial Monitor. Close it first.';
/** Which board is at this address? "" when it does not say it. */
export async function boardAt(address) {
  const client = await Client.open(address).catch(e => { throw e.code ? e : new Error(busy); });
  try { return String(await client.ask(BOARD)); } finally { await client.close(); }
}
/** What the Arduino IDE has built: [the program, the .elf file]. */
export function files(folder, name) {
  const read = end => { const file = join(folder, name + end); return existsSync(file) ? readFileSync(file) : null; }, program = read('.bin') || read('.hex'), elf = read('.elf');
  if (!program || !elf) throw new Error(`The file ${name}${program ? '.elf' : '.bin'} is missing. Please build the sketch again.`);
  return [program, elf];
}
/** say(text) tells the person what happens. */
export async function sendProgram(address, board, [program, elf], say = () => {}) {
  const client = await Client.open(address).catch(e => { throw e.code ? e : new Error(busy); }), ask = async text => { const wrong = String(await client.wait(PROGRAM, 60000, ...Buffer.from(text))); if (wrong) throw new Error(wrong); };
  try {
    say(`Uploading ${program.length} bytes...`);
    await ask(JSON.stringify({ board, sizes: [program.length, elf.length], sha256: createHash('sha256').update(program).update(elf).digest('hex') }));
    client.write(program); client.write(elf);
    await ask('');
    say('Done. The board starts the new sketch.');
  } finally { await client.close(); }
}
