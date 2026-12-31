// Sends a sketch over Wi-Fi to a board whose sketch uses ArduinoOTA, as the Arduino IDE does it with a "network port".
// 1. With UDP: "0 port size md5". The board says "OK", or with a password "AUTH number". Then it wants proof that we know the password.
//    A Raspberry Pi Pico has an older login: its number has 32 letters, and it wants MD5.
// 2. The board opens a connection to our port and fetches the program. After every piece it says how many bytes it was, at the end "OK".
import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { listen, offer } from './datagrams.mjs';
import { offers } from './names.mjs';

const PIECE = 1460, hash = kind => text => createHash(kind).update(text).digest('hex'), sha = hash('sha256'), md5 = hash('md5');
/** All boards that wait for a sketch: { board, host, ip, port, locked: it wants a password }. */
export const waiting = () => offers('_arduino._tcp').map(({ text, ...o }) => ({ ...o, locked: text.auth_upload === 'yes' }));

/** Sends the program. Without an error, the board has it and starts again. patience: more than 1 for a slow computer. */
export async function send({ board, host, port }, image, password = '', patience = 1) {
  let heard = [], wake = () => {};
  const udp = listen(data => { heard.push(data.toString()); wake(); }), silent = `${host}.local does not answer. Its sketch must call ArduinoOTA.handle() again and again in loop(), without a long delay().`;
  const reply = async ms => { for (const end = Date.now() + ms * patience; !heard.length && Date.now() < end;) await new Promise(ok => { const t = setTimeout(ok, 100); wake = () => { clearTimeout(t); ok(); }; }); return heard.shift(); };
  let visitor = null, taken = () => {};
  const server = createServer(s => { s.setNoDelay(true); s.on('error', () => {}); visitor = s; taken(); }).listen(0, '127.0.0.1');
  await new Promise(ok => server.once('listening', ok));
  const shut = offer(server.address().port);
  try {
    const message = Buffer.from(`0 ${server.address().port} ${image.length} ${createHash('md5').update(image).digest('hex')}\n`);
    let answer;
    for (let i = 0; i < 10 && !answer; i++) { udp.send(board, port, message); answer = await reply(1000); }
    if (!answer) throw new Error(silent);
    if (answer.startsWith('AUTH ')) {
      if (!password) { udp.send(board, port, Buffer.from('200 no no\n')); throw new Error(`${host}.local wants a password: the one in ArduinoOTA.setPassword() of the sketch that runs there.`); }
      const number = answer.slice(5).trim(), old = number.length === 32, sum = old ? md5 : sha, own = sum(randomBytes(32)), both = `${number}:${own}`, key = old ? md5(password) : pbkdf2Sync(sha(password), both, 10000, 32, 'sha256').toString('hex');
      heard = [];
      udp.send(board, port, Buffer.from(`200 ${own} ${sum(`${key}:${both}`)}\n`));
      answer = await reply(10000);
      if (!answer) throw new Error(silent);
    }
    if (answer !== 'OK') throw new Error(/Authentication/.test(answer) ? `The password is wrong. ${host}.local did not take the sketch.` : `${host}.local says: ${answer}`);
    if (!visitor) await new Promise((ok, no) => { taken = ok; setTimeout(() => no(new Error(`${host}.local did not fetch the sketch. Has its board room for a second program? See the Partition Scheme, or the Flash Size of a Raspberry Pi Pico.`)), 10000 * patience).unref(); });
    let said = '', next = () => {}, closed = false;
    visitor.setEncoding('utf8');
    visitor.on('data', d => { said += d; next(); }); visitor.on('close', () => { closed = true; next(); });
    const news = async ms => { if (said || closed) return; await new Promise(ok => { const t = setTimeout(ok, ms * patience); next = () => { clearTimeout(t); ok(); }; }); if (!said && !closed) throw new Error(`${host}.local stopped in the middle. The old sketch still runs there.`); };
    let end = '';
    for (let at = 0; at < image.length && !closed; at += PIECE) { visitor.write(image.subarray(at, at + PIECE)); await news(10000); end = said; said = ''; }   // as espota.py: one piece, one answer
    while (!/OK|[a-z]{3}/.test(end) && !closed) { await news(60000); end += said; said = ''; }
    end += said;
    if (!end.includes('OK')) throw new Error(`${host}.local did not take the sketch: ${end.replace(/^\d+/, '').trim() || 'the connection ended'}. The old sketch still runs there.`);
  } finally { shut(); udp.close(); visitor?.destroy(); server.close(); }
}
