// Messages with UDP in the home network, between the boards in all windows. Nothing here goes into the real network.
// This computer has an address there, too: 2 at the end. The simulator uses it to send a sketch over Wi-Fi, see ota.mjs.
import { addressOf, network } from './names.mjs';

const listeners = new Map();   // ports of this computer: port → function(data, { ip, port })
const doors = new Map();       // servers of this computer that a board may call: port → the real port
export const computer = board => addressOf(board).replace(/\d+$/, '2');
const toAll = ip => +ip.split('.')[0] >= 224 || /^192\.168\.\d+\.255$/.test(ip);
/** Is there a simulated board with this address, or is it this computer? If not, it can be a real device in the real network. */
export const known = (board, ip) => ip === computer(board) || network(board).some(n => n.ip === ip);
/** The board sends this message. from: the port of its sketch. */
export function send(board, from, ip, port, data) {
  const own = addressOf(board), group = +ip.split('.')[0] >> 4 === 14 ? ip : '-';
  if (!own) return;
  if (ip === computer(board)) return listeners.get(port)?.(data, { ip: own, port: from });
  for (const n of network(board)) if (toAll(ip) || n.ip === ip) n.board.gets?.(port, own, from, group, data);
}
/** This computer waits for messages at a free port. Returns { port, send(board, port, data), close }. */
export function listen(hear) {
  let port;
  do port = 50000 + Math.floor(Math.random() * 10000); while (listeners.has(port));
  listeners.set(port, hear);
  return { port, send: (board, to, data) => board.gets(to, computer(board), port, '-', data), close: () => listeners.delete(port) };
}
/** A board may open a connection to this port of the computer. Only while the function is not called that this returns. */
export function offer(port) { doors.set(port, port); return () => doors.delete(port); }
export const offered = (board, ip, port) => addressOf(board) && ip === computer(board) ? doors.get(port) : undefined;
