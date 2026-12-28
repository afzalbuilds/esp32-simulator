// The Serial Monitor of the Arduino IDE gets the text of a simulated board from this program. The questions and answers are described at
// https://arduino.github.io/arduino-cli/latest/pluggable-monitor-specification/
//   OPEN 127.0.0.1:50000 rfc2217://127.0.0.1:8090     the first address is a door of the Arduino IDE, the second one is the board
import { connect } from 'node:net';
import { createInterface } from 'node:readline';
import { Client } from './line.mjs';

const say = answer => process.stdout.write(`${JSON.stringify(answer)}\n`);
const good = (eventType, more) => say({ eventType, message: 'OK', ...more }), bad = (eventType, message) => say({ eventType, error: true, message });
const speeds = ['300', '1200', '2400', '4800', '9600', '19200', '38400', '57600', '74880', '115200', '230400', '250000', '460800', '500000', '921600', '1000000', '2000000'];
let baud = '115200', board = null, ide = null;

function close() { const all = [board, ide]; board = ide = null; all[0]?.close(); all[1]?.destroy(); }
/** The board or the Arduino IDE has gone, and nobody has asked for it. */
function lost(message) { if (!board && !ide) return; close(); say({ eventType: 'port_closed', message }); }
async function open(door, address) {
  if (board) throw new Error('The port is open already.');
  const at = door.lastIndexOf(':'), text = [];
  const mine = await Client.open(address, { baud: +baud, data: d => { if (ide) ide.write(d); else text.push(Buffer.from(d)); }, closed: () => { if (board === mine) lost('The port of the simulated board was closed.'); } });
  const theirs = connect(+door.slice(at + 1), door.slice(0, at));
  try { await new Promise((ok, no) => { theirs.once('connect', ok); theirs.once('error', no); }); } catch (e) { mine.close(); throw e; }
  board = mine; ide = theirs;
  for (const t of text) ide.write(t);
  ide.on('data', d => board?.write(d)); ide.on('error', () => {}); ide.on('close', () => { if (ide === theirs) lost('The Arduino IDE has closed the connection.'); });
}
const reason = e => e.code === 'ECONNREFUSED' ? 'The port is closed. Start the simulator, and switch on the port of the board there.' : e.message;
const answers = {
  HELLO: () => good('hello', { protocolVersion: 1 }),
  DESCRIBE: () => good('describe', { port_description: { protocol: 'simulator', configuration_parameters: { baudrate: { label: 'Baudrate', type: 'enum', value: speeds, selected: baud } } } }),
  CONFIGURE: async ([name, value]) => {
    if (name !== 'baudrate' || !speeds.includes(value)) throw new Error(`invalid value for parameter ${name}: ${value}`);
    baud = value; await board?.baud(+value); good('configure');
  },
  OPEN: async ([door, address]) => { await open(door, address); good('open'); },
  CLOSE: () => { if (!board) throw new Error('The port is not open.'); close(); good('close'); },
  QUIT: () => { close(); good('quit'); process.exit(0); }
};
let last = Promise.resolve();   // one after the other
createInterface({ input: process.stdin }).on('line', line => {
  const [word, ...more] = line.trim().split(' ');
  if (Object.hasOwn(answers, word)) last = last.then(() => answers[word](more)).catch(e => bad(word.toLowerCase(), reason(e))); else if (word) bad('command_error', `Unknown command ${word}`);
}).on('close', () => process.exit(0));
