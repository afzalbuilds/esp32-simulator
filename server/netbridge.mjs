// The sketch talks to the simulator over TCP connections that stay inside of this computer. The first line says what it wants:
//   password channel                                                       pins, sensors, hints: see runtime/src/sim.h
//   password tcp|tls|tls-insecure host-in-hex port certificate-in-hex|- limit limit [certificate key]    a connection to the internet
//   password accept number address                                         takes a visitor of a server in the sketch: see openDoor()
//   password visit port address                                            another board, or the phone of the page, comes to a server in the sketch
// The limits are milliseconds: for the connection, and then for the encryption. The last two show the server who the board is.
// The answer to the last two is "ok", "no reason" or "certificate reason". After "ok" the bytes go through unchanged.
// The password is new for every run. Without it, other programs and web pages get nothing.
import { randomBytes } from 'node:crypto';
import net from 'node:net';
import { Transform } from 'node:stream';
import tls from 'node:tls';
import { translator } from './visitor.mjs';

const words = {
  ENOTFOUND: 'the name of the server was not found', ECONNREFUSED: 'the server refused the connection', ETIMEDOUT: 'no answer from the server',
  EHOSTUNREACH: 'the server cannot be reached', ENETUNREACH: 'this computer has no network', CERT_HAS_EXPIRED: 'the certificate of the server is too old',
  UNABLE_TO_GET_ISSUER_CERT: 'the certificate in the sketch does not fit this server', UNABLE_TO_GET_ISSUER_CERT_LOCALLY: 'the certificate in the sketch does not fit this server',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'the certificate in the sketch does not fit this server', SELF_SIGNED_CERT_IN_CHAIN: 'the certificate in the sketch does not fit this server',
  ERR_TLS_CERT_ALTNAME_INVALID: 'the certificate belongs to another server'
};

const badCertificate = /^(CERT_|UNABLE_TO_|SELF_SIGNED|DEPTH_ZERO|ERR_TLS_CERT)/;

/** Everything comes later, by the milliseconds that late() says at that moment. */
function delayed(from, late) {
  const due = new WeakMap(), slow = new Transform({ transform(piece, _, done) { const ms = (due.get(piece) || 0) - Date.now(); if (ms > 0) setTimeout(() => done(null, piece), ms); else done(null, piece); } });
  from.on('data', piece => { const ms = late(); if (ms) due.set(piece, Date.now() + ms); });
  return from.pipe(slow).on('error', () => {});
}

/** Goes to a server of a sketch, through the bridge of its board. from: the address of the visitor. */
export const dial = ({ port, token }, door, from) => { const s = net.connect(port, '127.0.0.1'); s.write(`${token} visit ${door} ${from}\n`); s.setNoDelay(true); return s; };

/** elsewhere(name, port): only the tests use it. It sends a name to a small server on this computer. late: how slow the internet is, see faults.mjs
 *  near(name, port): the bridge of another board that is meant, { port, token, from }, or 'refused'. visited(port, number, address): somebody came with "visit", yes or no.
 *  names(): names of this board in its network, every: all names lead to it. */
export function openBridge(online, channel, elsewhere = () => null, cover = null, all = () => [], late = () => 0, { near = () => null, visited = () => false, names = () => ({}) } = {}) {
  const open = new Set(), inside = new Set(), token = randomBytes(16).toString('hex'), visitors = new Map();   // inside: visitors that the sketch has taken
  let number = 0;
  const server = net.createServer(sketch => {
    let head = Buffer.alloc(0);
    sketch.setNoDelay(true);
    sketch.on('error', () => {});
    const read = chunk => {
      head = Buffer.concat([head, chunk]);
      const end = head.indexOf(10);
      if (end < 0) { if (head.length > 200000) sketch.destroy(); return; }
      sketch.off('data', read);
      sketch.pause();
      const [password, kind, host, port, ca, connectMs, handshakeMs, cert, key] = head.subarray(0, end).toString().split(' '), rest = head.subarray(end + 1);
      if (password !== token) return sketch.destroy();
      if (kind === 'channel') { if (rest.length) sketch.unshift(rest); return channel(sketch); }
      if (kind === 'visit') { if (rest.length) sketch.unshift(rest); const id = visitor(sketch, null); if (!visited(+host, id, port)) sketch.destroy(); return; }
      const list = kind === 'accept' ? inside : open;
      list.add(sketch);
      sketch.on('close', () => list.delete(sketch));
      if (kind === 'accept') {
        const visitor = visitors.get(host);
        visitors.delete(host);
        if (!visitor || visitor.socket.destroyed) return sketch.end('no visitor\n');
        const { socket, door } = visitor;
        sketch.write('ok\n');
        if (!door) { socket.pipe(sketch).pipe(socket); sketch.on('close', () => { if (!sketch.readableEnded) socket.destroySoon(); }); socket.on('close', () => sketch.end()); return; }   // no browser, so nothing is translated
        const { toBoard, toBrowser } = translator(port || '192.168.4.1', door, all, names);
        for (const s of [toBoard, toBrowser]) s.on('error', () => {});
        socket.pipe(toBoard).pipe(sketch);
        (cover ? sketch.pipe(cover()).on('error', () => {}) : sketch).pipe(toBrowser).pipe(socket);
        sketch.on('close', () => { if (!sketch.readableEnded) socket.destroySoon(); }); socket.on('close', () => sketch.end());   // after a normal end, the last bytes still go out
        return;
      }
      const name = Buffer.from(host || '', 'hex').toString(), no = (why, code) => sketch.end(`${badCertificate.test(code) ? 'certificate' : 'no'} ${why}\n`);
      const board = near(name, +port);
      if (board === 'refused') return no(words.ECONNREFUSED);
      if (board && kind !== 'tcp') return no('the other board has no encryption. Between boards, use http:// and WiFiClient');
      if (!board && !online()) return no('the board has no internet');
      const other = elsewhere(name, +port), options = { host: name, port: +port, ...other };
      const remote = board?.local ? net.connect(board.local, '127.0.0.1') : board ? dial(board, +port, board.from) : kind === 'tcp' ? net.connect(options) : tls.connect({ ...options, servername: net.isIP(name) ? undefined : name, minVersion: 'TLSv1.2', allowPartialTrustChain: true,
        rejectUnauthorized: kind !== 'tls-insecure', ...(ca && ca !== '-' ? { ca: Buffer.from(ca, 'hex').toString() } : {}), ...(key ? { cert: Buffer.from(cert, 'hex').toString(), key: Buffer.from(key, 'hex').toString() } : {}), ...other });
      let ready = false, timer, answers;
      const limit = ms => { clearTimeout(timer); if (ms > 0 && ms < 2 ** 31) timer = setTimeout(() => remote.destroy(Object.assign(new Error('no answer'), { code: 'ETIMEDOUT' })), ms); };
      limit(+(connectMs ?? 10000));
      remote.once('connect', () => limit(+(handshakeMs ?? 0)));
      remote.once(kind === 'tcp' ? 'connect' : 'secureConnect', () => {
        const go = () => {
          if (ready || sketch.destroyed) return;
          ready = true; clearTimeout(timer);
          if (remote.destroyed) return no('the server closed the connection');
          sketch.write('ok\n');
          if (rest.length) remote.write(rest);
          sketch.pipe(remote); answers = delayed(remote, late); answers.pipe(sketch);
        };
        if (late()) setTimeout(go, late()); else go();
      });
      remote.on('error', e => { clearTimeout(timer); if (ready) sketch.destroy(); else { ready = true; no(words[e.code] || String(e.message).split('\n')[0].slice(0, 160), e.code); } });
      remote.on('close', () => { clearTimeout(timer); if (answers) answers.end(); else if (ready) sketch.end(); });   // the last bytes still arrive
      sketch.on('close', () => { clearTimeout(timer); remote.destroy(); });
    };
    sketch.on('data', read);
  });
  server.listen(0, '127.0.0.1');
  /** Somebody wants to talk to a server of the sketch. The sketch gets the number and comes back with "accept". door: null when it is no browser */
  function visitor(socket, door) {
    const id = String(++number);
    socket.setNoDelay(true);
    socket.on('error', () => {});
    visitors.set(id, { socket, door });
    setTimeout(() => { if (visitors.delete(id)) socket.destroy(); }, 20000).unref();
    return id;
  }
  return {
    token,
    get port() { return server.address().port; },
    ready: new Promise((ok, no) => { server.once('listening', ok); server.once('error', no); }),
    visitor,
    /** Ends the connections to the internet, and with `too` also the visitors of the board. */
    cut(too = true) {
      for (const s of open) s.destroy();
      if (too) { for (const s of inside) s.destroy(); for (const v of visitors.values()) v.socket.destroy(); visitors.clear(); }
    },
    close() { this.cut(); server.close(); }
  };
}

/** A web server in the sketch gets an address on this computer: its own port if that is one of 8080 to 8089, or else the first free one of these. */
export async function openDoor(host, wanted, visit) {
  const all = Array.from({ length: 10 }, (_, i) => 8080 + i);
  for (const port of all.includes(wanted) ? [wanted, ...all.filter(p => p !== wanted)] : all) {
    const server = net.createServer({ pauseOnConnect: true }, visit);
    try {
      await new Promise((ok, no) => { server.once('error', no); server.listen(port, host, ok); });
      return { port, close: () => server.close() };
    } catch (e) { if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e; }
  }
  return null;
}
