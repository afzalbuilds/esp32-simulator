// The sketch talks to the simulator over TCP connections that stay inside of this computer. The first line says what it wants:
//   password channel                                                       pins, sensors, hints: see runtime/src/sim.h
//   password tcp|tls|tls-insecure host-in-hex port certificate-in-hex|- limit limit    a connection to the internet
// The limits are milliseconds: for the connection, and then for the encryption.
// The answer to the second one is "ok", "no reason" or "certificate reason". After "ok" the bytes go through unchanged.
// The password is new for every run. Without it, other programs and web pages get nothing.
import { randomBytes } from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';

const words = {
  ENOTFOUND: 'the name of the server was not found', ECONNREFUSED: 'the server refused the connection', ETIMEDOUT: 'no answer from the server',
  EHOSTUNREACH: 'the server cannot be reached', ENETUNREACH: 'this computer has no network', CERT_HAS_EXPIRED: 'the certificate of the server is too old',
  UNABLE_TO_GET_ISSUER_CERT: 'the certificate in the sketch does not fit this server', UNABLE_TO_GET_ISSUER_CERT_LOCALLY: 'the certificate in the sketch does not fit this server',
  UNABLE_TO_VERIFY_LEAF_SIGNATURE: 'the certificate in the sketch does not fit this server', SELF_SIGNED_CERT_IN_CHAIN: 'the certificate in the sketch does not fit this server',
  ERR_TLS_CERT_ALTNAME_INVALID: 'the certificate belongs to another server'
};

const badCertificate = /^(CERT_|UNABLE_TO_|SELF_SIGNED|DEPTH_ZERO|ERR_TLS_CERT)/;

/** elsewhere(name, port): only the tests use it. It sends a name to a small server on this computer. */
export function openBridge(online, channel, elsewhere = () => null) {
  const open = new Set(), token = randomBytes(16).toString('hex');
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
      const [password, kind, host, port, ca, connectMs, handshakeMs] = head.subarray(0, end).toString().split(' '), rest = head.subarray(end + 1);
      if (password !== token) return sketch.destroy();
      if (kind === 'channel') { if (rest.length) sketch.unshift(rest); return channel(sketch); }
      open.add(sketch);
      sketch.on('close', () => open.delete(sketch));
      const name = Buffer.from(host || '', 'hex').toString(), no = (why, code) => sketch.end(`${badCertificate.test(code) ? 'certificate' : 'no'} ${why}\n`);
      if (!online()) return no('the board has no internet');
      const other = elsewhere(name, +port), options = { host: name, port: +port, ...other };
      const remote = kind === 'tcp' ? net.connect(options) : tls.connect({ ...options, servername: net.isIP(name) ? undefined : name, minVersion: 'TLSv1.2', allowPartialTrustChain: true,
        rejectUnauthorized: kind !== 'tls-insecure', ...(ca && ca !== '-' ? { ca: Buffer.from(ca, 'hex').toString() } : {}), ...other });
      let ready = false, timer;
      const limit = ms => { clearTimeout(timer); if (ms > 0 && ms < 2 ** 31) timer = setTimeout(() => remote.destroy(Object.assign(new Error('no answer'), { code: 'ETIMEDOUT' })), ms); };
      limit(+(connectMs ?? 10000));
      remote.once('connect', () => limit(+(handshakeMs ?? 0)));
      remote.once(kind === 'tcp' ? 'connect' : 'secureConnect', () => {
        ready = true; clearTimeout(timer);
        sketch.write('ok\n');
        if (rest.length) remote.write(rest);
        sketch.pipe(remote); remote.pipe(sketch);
      });
      remote.on('error', e => { clearTimeout(timer); if (ready) sketch.destroy(); else { ready = true; no(words[e.code] || String(e.message).split('\n')[0].slice(0, 160), e.code); } });
      remote.on('close', () => { clearTimeout(timer); if (ready) sketch.end(); });   // the last bytes still arrive
      sketch.on('close', () => { clearTimeout(timer); remote.destroy(); });
    };
    sketch.on('data', read);
  });
  server.listen(0, '127.0.0.1');
  return {
    token,
    get port() { return server.address().port; },
    ready: new Promise((ok, no) => { server.once('listening', ok); server.once('error', no); }),
    cut() { for (const s of open) s.destroy(); },
    close() { this.cut(); server.close(); }
  };
}
