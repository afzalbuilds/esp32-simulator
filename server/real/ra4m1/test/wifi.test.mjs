// The Wi-Fi of the Uno R4 WiFi: the real program with the library WiFiS3 on the emulated chip, and our second chip (modem.mjs) with the real bridge
// of the simulator. Nothing here goes into the internet. First: build.mjs in this folder, sketch "wifi".
//   RA4M1_SKETCHES=<folder with the built sketches> node --test server/real/ra4m1/test/wifi.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { openBridge } from '../../../netbridge.mjs';
import { Sockets } from '../../sockets.mjs';
import { Modem, VERSION, timeAnswer } from '../modem.mjs';
import { R4 } from './bench.mjs';

const chip = join(resolve(process.env.RA4M1_CHIP || 'server/real/ra4m1'), 'chip-ra4m1.wasm'), firmware = join(resolve(process.env.RA4M1_SKETCHES || '.cache/ra4m1/sketches'), 'wifi-unor4wifi', 'wifi.ino');
const skip = !existsSync(chip) ? 'the emulated chip is not built' : !existsSync(`${firmware}.bin`) ? 'the sketch is not built' : false, hex = s => Buffer.from(s).toString('hex');
const router = (change = {}) => { const r = { on: 1, internet: 1, rssi: -52, ssid: 'Simulator-WiFi', password: '12345678', ...change }; return `N ${r.on} ${r.internet} ${r.rssi} s${hex(r.ssid)} p${hex(r.password)}`; };

/** A board with its second chip and a bridge. servers: as in session.mjs. b.line_(line): the simulator says something. b.said(regex): what the modem said. */
async function world(f, servers = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'r4-wifi-')), state = { internet: true }, said = [];
  const bridge = openBridge(() => state.internet, () => {}, (name, port) => servers[`${name}:${port}`]); await bridge.ready;
  const b = new R4({ kind: 'unor4wifi', chip, firmware, folder, addr2line: '' });
  const sockets = new Sockets({ port: bridge.port, token: bridge.token, names: Object.keys(servers).map(n => n.split(':')[0]), say: l => said.push(l) });
  const modem = new Modem({ sockets, send: data => b.post({ uart: 'modem', data }), say: l => said.push(l), number: 1 });
  Object.assign(b, { modem, bridge, state, said, line_: l => modem.lines(l), other: m => { if (m.modem !== undefined) modem.hear(m.modem && Buffer.from(m.modem)); } });
  b.saw = (what, ms) => b.until(() => said.find(l => what.test(l)), ms);
  b.join = async (name = 'Simulator-WiFi', password = '12345678') => +(await b.ask(`b${name}\n${password}\n`, /begin (\d+) (\d+) ms/).catch(e => { throw new Error(`${e.message} ${said.join(' | ')}`); }))[1];
  try { modem.lines(router()); await b.start(); await b.until(/ready/); await f(b); } finally { modem.reset(); await b.stop(); bridge.close(); rmSync(folder, { recursive: true, force: true }); }
}
const listen = server => new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server.address().port)));

test('the version of the second chip is the one that the library wants, and the time server counts from 1900', () => {
  const header = 'engine/arm/packages/arduino/hardware/renesas_uno/1.6.0/libraries/WiFiS3/src/WiFi.h';
  if (existsSync(header)) assert.equal(/WIFI_FIRMWARE_LATEST_VERSION "([\d.]+)"/.exec(readFileSync(header, 'utf8'))[1], VERSION);
  const question = Buffer.alloc(48, 7); question[0] = 0xe3;
  const a = timeAnswer(question, 1700000000500);
  assert.deepEqual([a[0], a[1], a.readUInt32BE(40) - 2208988800, a.readUInt32BE(44), a.subarray(24, 32).equals(question.subarray(40))], [0x24, 2, 1700000000, 2 ** 31, true]);
});

describe('the Wi-Fi of the Uno R4 WiFi', { concurrency: 3, skip }, () => {
  test('join, address, signal, search, leave, and end', () => world(async b => {
    assert.match(b.text, /firmware 0\.6\.0 good\r\nstatus 0\./);
    const [, r, ms] = await b.ask('bSimulator-WiFi\n12345678\n', /begin (\d+) (\d+) ms/, 12000); assert.equal(+r, 3); assert.ok(+ms > 900 && +ms < 5000, `${ms} ms`);
    await b.ask('i', /signal -52\./); assert.match(b.text, /name Simulator-WiFi\r\naddress 192\.168\.1\.20 192\.168\.1\.1 255\.255\.255\.0 192\.168\.1\.1\.\r\nmac 025A5E000001\.\r\nrouter 025A5E00FF01\./);
    assert.ok(b.said.includes('L 3 192.168.1.20'));
    await b.ask('s', /found 1\./); assert.match(b.text, /network Simulator-WiFi -52 6 2\./);
    await b.ask('d', /disconnect 1 6\./); await b.ask('e', /end 0\./); assert.ok(b.said.includes('L 254'));
    assert.deepEqual(b.said.filter(l => l[0] === 'H'), []);
  }));
  test('a wrong password: WiFi.begin() gives up after 10 seconds, and a hint says why', () => world(async b => {
    const [, r, ms] = (b.type('bSimulator-WiFi\nwrong-password\n'), await b.until(/begin (\d+) (\d+) ms/, 20000)); assert.equal(+r, 4); assert.ok(+ms >= 10000 && +ms < 11000, `${ms} ms`);
    assert.ok(b.said.includes('L 4') && b.said.some(l => /^H The Wi-Fi password in the sketch is not/.test(l)));
  }));
  test('a wrong name: the same, with another hint', () => world(async b => {
    b.text = ''; b.type('bHome\n12345678\n'); assert.equal((await b.until(/begin (\d+)/, 20000))[1], '4');
    assert.ok(b.said.includes('L 1') && b.said.some(l => /^H There is no Wi-Fi network with the name "Home"/.test(l)));
  }));
  test('the router goes away and comes back: the board joins it again, and Bluetooth says at once that it is not there', () => world(async b => {
    assert.equal(await b.join(), 3);
    b.line_(router({ on: 0 })); await b.ask('S', /status 5\./); await b.ask('s', /found 0\./);
    b.line_(router()); await b.until(() => b.said.filter(l => /^L 3 /.test(l)).length === 2); await b.ask('S', /status 3\./);
    await b.ask('B', /bluetooth 0 at once\./); assert.ok(b.said.some(l => /^H The simulator does not have the Bluetooth/.test(l)));
  }));
  test('a page with 20000 bytes, a server that refuses, a name, and no internet', async () => {
    const body = Buffer.from(Array.from({ length: 20000 }, (_, i) => i * 7 % 256)), server = http.createServer((q, a) => { a.writeHead(200, { 'Content-Length': body.length }); a.end(body); }), port = await listen(server);
    try { await world(async b => {
      assert.equal(await b.join(), 3);
      b.text = ''; b.type('cdata.example\n80\n/big\n'); const [, count, sum] = await b.until(/got (\d+) bytes, sum (\d+), first HTTP\/1\.1 200 OK/, 20000), head = +count - 20000; assert.ok(head > 50 && head < 400, count); assert.ok(+sum > body.reduce((n, x) => n + x, 0));
      await b.ask('hdata.example\n', /host 1 10\.0\.2\.100\./);
      b.text = ''; b.type('cclosed.example\n80\n/\n'); assert.match((await b.until(/connect (\d) (\d+) ms/))[0], /^connect 0 \d{1,3} ms/); await b.saw(/^H Connection to closed\.example:80 failed: the server refused/);
      b.state.internet = false; b.line_(router({ internet: 0 })); await b.ask('cdata.example\n80\n/\n', /connect 0/); await b.ask('hsomewhere.example\n', /host 0 0\.0\.0\.0\./);
    }, { 'data.example:80': { host: '127.0.0.1', port }, 'closed.example:80': { host: '127.0.0.1', port: 1 } }); } finally { server.close(); }
  });
  test('a server of the sketch: three visitors, one after the other', () => world(async b => {
    assert.equal(await b.join(), 3); await b.ask('w', /serving\./); await b.saw(/^O 80$/);
    const door = net.createServer({ pauseOnConnect: true }, s => b.line_(`c 80 ${b.bridge.visitor(s, null)}`)), port = await listen(door);
    try {
      for (let i = 1; i <= 3; i++) { const r = await fetch(`http://127.0.0.1:${port}/turn${i}`); assert.equal(r.status, 200); assert.equal(await r.text(), '<p>Hello from the R4</p>'); await b.until(new RegExp(`visitor GET /turn${i} HTTP`)); }
      // Browsers often open one more connection and say nothing on it. The sketch must not wait for it.
      const quiet = net.connect(port, '127.0.0.1'); await b.until(() => b.modem.server(80).waiting.length === 1);
      const all = await Promise.all([4, 5, 6].map(i => fetch(`http://127.0.0.1:${port}/turn${i}`).then(r => r.text()))); assert.deepEqual(new Set(all), new Set(['<p>Hello from the R4</p>']));
      quiet.destroy(); await b.until(() => !b.modem.server(80).waiting.length && !b.modem.clients.size);
    } finally { door.close(); }
  }));
  test('UDP: the time from the internet, and a message to another board with its answer', () => world(async b => {
    assert.equal(await b.join(), 3); b.text = ''; b.type('t'); const [, seconds] = await b.until(/time 48 (\d+) 123\./); assert.ok(Math.abs(+seconds - Date.now() / 1000) < 5, seconds);
    b.line_('d = 192.168.1.21'); b.type('u192.168.1.21\n4000\nhello\n');
    await b.saw(new RegExp(`^d 4210 192\\.168\\.1\\.21 4000 ${hex('hello')}$`)); b.line_(`d 4210 192.168.1.21 4000 - ${hex('good day')}`); await b.until(/answer 8 good day from 192\.168\.1\.21\./);
  }));
  test('an own network, and the phone in it', () => world(async b => {
    await b.ask('aMyBoard\nsecret-word\n', /own 7 192\.168\.4\.1 7\./); await b.saw(new RegExp(`^A s${hex('MyBoard')} p${hex('secret-word')}$`));
    b.line_('j'); await b.saw(/^j 192\.168\.4\.1$/); await b.ask('S', /status 8\./);
    await b.ask('aMyBoard\nshort\n', /own 9 /); assert.ok(b.said.some(l => /^H WiFi\.beginAP\(\): the password needs 8/.test(l)));
  }));
  test('accept() and a text for all visitors, peek(), an address of its own, getTime(), and a hint for ping()', () => world(async b => {
    await b.ask('f', /fixed\./); assert.equal(await b.join(), 3); await b.ask('i', /signal/); assert.match(b.text, /address 192\.168\.1\.77 /); assert.ok(b.said.includes('L 3 192.168.1.77'));
    const [, seconds] = await b.ask('g', /clock (\d+)\./); assert.ok(Math.abs(+seconds - Date.now() / 1000) < 5, seconds);
    await b.ask('p', /ping -4\./); assert.ok(b.said.some(l => /^H WiFi\.ping\(\) is not simulated/.test(l)));
    await b.ask('x', /open\./); await b.saw(/^O 80$/);
    const door = net.createServer({ pauseOnConnect: true }, s => b.line_(`c 80 ${b.bridge.visitor(s, null)}`)), port = await listen(door), got = ['', ''], calls = [];
    try {
      for (const i of [0, 1]) { const c = net.connect(port, '127.0.0.1'); calls.push(c); c.on('error', () => {}).on('data', d => { got[i] += d; }); await new Promise(ok => c.once('connect', ok)); }
      await b.until(/to all 9\./); await b.until(() => got.every(t => t === 'good day\n')); for (const c of calls) c.write('ok'); await b.until(/peek ook\./);
    } finally { for (const c of calls) c.destroy(); door.close(); }
  }));
  test('setHostname() of this version of the library waits for 10 seconds, and then the board goes on', () => world(async b => {
    b.type('H'); const [, ms] = await b.until(/hostname (\d+) ms/, 20000); assert.ok(+ms >= 10000 && +ms < 11000, `${ms} ms`); assert.equal(await b.join(), 3);
  }));
  test('TLS: a server that nobody knows is refused, and the same one works with the right certificate, also with setCACert() in the sketch', { skip: (() => { try { execFileSync('openssl', ['version']); return false; } catch { return 'openssl is not on this computer'; } })() }, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'r4-tls-'));
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k'), '-out', join(dir, 'c'), '-days', '2', '-subj', '/CN=safe.example', '-addext', 'subjectAltName=DNS:safe.example', '-addext', `nsComment=${'long '.repeat(80)}`], { stdio: 'ignore' });
    const cert = readFileSync(join(dir, 'c')), server = https.createServer({ key: readFileSync(join(dir, 'k')), cert }, (q, a) => a.end('secret page')), port = await listen(server);
    try { await world(async b => {
      assert.equal(await b.join(), 3);
      await b.ask('Csafe.example\n443\n/\n', /connect 0/); await b.saw(/^H Connection to safe\.example:443 failed: /);
      b.text = ''; b.type('Ctrusted.example\n443\n/\n'); await b.until(/first HTTP\/1\.1 200 OK, last .*page\./s, 15000);
      b.text = ''; b.type(`ksafe.example\n443\n${cert.toString().trim()}`); await b.until(/connect 1 \d+ ms[^]*first HTTP\/1\.1 200 OK, last .*page\./, 20000);
    }, { 'safe.example:443': { host: '127.0.0.1', port }, 'trusted.example:443': { host: '127.0.0.1', port, ca: cert, servername: 'safe.example' } }); } finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
  });
});
