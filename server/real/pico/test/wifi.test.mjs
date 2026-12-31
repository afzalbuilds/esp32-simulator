// The Wi-Fi of the Pico W and the Pico 2 W: the real program with the library WiFi on the emulated chip, our wireless chip (wifi.mjs) and our router
// (router.mjs) with the real bridge of the simulator. Nothing here goes into the internet. First: build.mjs in this folder, sketch "wifi".
//   PICO_SKETCHES=<folder with the built sketches> node --test server/real/pico/test/wifi.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, test } from 'node:test';
import { readDns, writeDns } from '../../../names.mjs';
import { openBridge } from '../../../netbridge.mjs';
import { Sockets } from '../../sockets.mjs';
import { Router } from '../router.mjs';
import { Board } from './bench.mjs';

const chip = resolve(process.env.PICO_CHIP || 'server/real/pico'), sketches = resolve(process.env.PICO_SKETCHES || '.cache/pico/sketches'), hex = s => Buffer.from(s).toString('hex');
const router = (change = {}) => { const r = { on: 1, internet: 1, rssi: -52, ssid: 'Simulator-WiFi', password: '12345678', ...change }; return `N ${r.on} ${r.internet} ${r.rssi} s${hex(r.ssid)} p${hex(r.password)}`; };
const pause = ms => new Promise(done => setTimeout(done, ms));

/** A board with its router and a bridge. servers: as in session.mjs. b.line_(line): the simulator says something. b.said: the lines for the simulator. */
async function world(kind, f, servers = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'pico-wifi-')), state = { internet: true }, said = [];
  const bridge = openBridge(() => state.internet, () => {}, (name, port) => servers[`${name}:${port}`]); await bridge.ready;
  const b = new Board({ kind, chip: join(chip, 'chip-pico.wasm'), rom: join(chip, `rom-${kind}.bin`), firmware: join(sketches, `wifi-${kind}`, 'wifi.ino'), folder, wireless: true, number: 1 });
  const sockets = new Sockets({ port: bridge.port, token: bridge.token, names: Object.keys(servers).map(n => n.split(':')[0]), say: l => said.push(l) });
  const air = new Router({ sockets, send: m => b.post(m), say: l => said.push(l), number: 1 }), line = b.line.bind(b);
  Object.assign(b, { air, bridge, state, said, line_: l => { const rest = air.lines(l); if (rest) b.send(rest); }, other: m => { if (m.air) air.take(m.air); }, line: l => { if (/^[HLAOo] /.test(l) || l === 'A') said.push(l); line(l); } });
  b.saw = (what, ms) => b.until(() => said.find(l => what.test(l)), ms).catch(e => { throw new Error(`${e.message} The router: ${said.join(' | ').slice(-900)}`); });
  b.hint = what => assert.ok(said.some(l => l.startsWith('H ') && what.test(l)), `no hint like ${what}: ${said.filter(l => l[0] === 'H').join(' | ')}`);
  b.join = async (name = 'Simulator-WiFi', password = '12345678') => +(await b.ask(`b${name}\n${password}\n`, /begin (\d+) (\d+) ms/).catch(e => { throw new Error(`${e.message} ${said.join(' | ')}`); }))[1];
  b.door = async port => { const s = net.createServer({ pauseOnConnect: true }, s => b.line_(`c ${port} ${bridge.visitor(s, null)}`)); const at = await listen(s); return { at, url: `http://127.0.0.1:${at}`, close: () => s.close() }; };
  try { await b.start({ before: [router()] }); air.lines(router()); await b.until(/ready/); await f(b); } finally { await b.stop(); bridge.close(); rmSync(folder, { recursive: true, force: true }); }
}
const listen = server => new Promise(ok => server.listen(0, '127.0.0.1', () => ok(server.address().port)));

for (const [kind, name] of [['rp2040', 'Pico W'], ['rp2350', 'Pico 2 W']]) {
  const skip = !existsSync(join(chip, 'chip-pico.wasm')) ? 'the emulated chip is not built' : !existsSync(join(sketches, `wifi-${kind}`, 'wifi.ino.bin')) ? 'the sketch is not built' : false;
  describe(`the Wi-Fi of the ${name}`, { concurrency: 3, skip }, () => {
    test('join, address, signal, search, the light, and leave', () => world(kind, async b => {
      assert.match(b.text, /status 0\./);
      const [, r, ms] = await b.ask('bSimulator-WiFi\n12345678\n', /begin (\d+) (\d+) ms/, 12000); assert.equal(+r, 3); assert.ok(+ms > 1000 && +ms < 6000, `${ms} ms`);
      await b.ask('i', /signal -52 6\./); assert.match(b.text, /name Simulator-WiFi\.\s+address 192\.168\.1\.20 +192\.168\.1\.1 +255\.255\.255\.0 +192\.168\.1\.1\s+mac 02:5a:5e:00:00:01\.\s+router 025a5e00ff01\./);
      assert.ok(b.said.includes('L 6') && b.said.includes('L 3 192.168.1.20'), b.said.join(' | '));
      await b.ask('1', /light 1\./); assert.equal(b.levels[64], 1); await b.ask('0', /light 0\./); assert.equal(b.levels[64], 0);
      await b.ask('s', /found 1\./); assert.match(b.text, /network Simulator-WiFi -52 6 4\./);
      await b.ask('p192.168.1.1\n', /ping (\d+)\./);
      await b.ask('d', /disconnect \d 0\./); await b.saw(/^L 254$/); assert.equal(b.said.filter(l => l[0] === 'L').at(-1), 'L 254');
      assert.deepEqual(b.said.filter(l => l[0] === 'H'), []);
    }));
    test('a wrong password: WiFi.begin() gives up, and a hint says why', () => world(kind, async b => {
      b.type('bSimulator-WiFi\nwrong-password\n'); const [, r] = await b.until(/begin (\d+) (\d+) ms/, 40000); assert.equal(+r, 4);
      assert.ok(b.said.includes('L 4')); b.hint(/The Wi-Fi password in the sketch is not the password of the router/);
    }));
    test('a wrong name: the same, with another hint', () => world(kind, async b => {
      b.type('bHome\n12345678\n'); assert.equal((await b.until(/begin (\d+)/, 40000))[1], '4');
      assert.ok(b.said.includes('L 1')); b.hint(/There is no Wi-Fi network with the name "Home"/);
    }));
    test('the router goes away and comes back: the sketch has to call WiFi.begin() again, and a hint says that', () => world(kind, async b => {
      assert.equal(await b.join(), 3);
      b.line_(router({ on: 0 })); await b.saw(/^L 5$/); await b.ask('S', /status 0\./); await b.ask('s', /found 0\./); b.hint(/has to call WiFi\.begin\(\) again/);
      b.line_(router({ rssi: -88 })); await pause(1500); await b.ask('S', /status 0\./);
      assert.equal(await b.join(), 3); await b.ask('i', /signal -88/); assert.equal(b.said.filter(l => /^L 3 /.test(l)).length, 2);
    }));
    test('a page with 50000 bytes, a server that refuses, a name, HTTPClient, and no internet', async () => {
      const body = Buffer.from(Array.from({ length: 50000 }, (_, i) => i * 7 % 256)), server = http.createServer((q, a) => { if (q.url === '/big') { a.writeHead(200, { 'Content-Length': body.length }); a.end(body); } else a.end('hello from a server'); }), port = await listen(server);
      try { await world(kind, async b => {
        assert.equal(await b.join(), 3);
        b.text = ''; b.type('cdata.example\n80\n/big\n'); const [, count, sum] = await b.until(/got (\d+) bytes, sum (\d+), first HTTP\/1\.1 200 OK.*\n/s, 20000), head = +count - 50000; assert.ok(head > 50 && head < 400, count); assert.ok(+sum > body.reduce((n, x) => n + x, 0) && +sum < body.reduce((n, x) => n + x, 0) + head * 128, sum);
        await b.ask('hdata.example\n', /host 1 10\.0\.2\.100 /);
        await b.ask('ghttp://data.example/\n', /GET 200 hello from a server\./); await b.ask('Rhttp://data.example/\n', /twenty 20\./);
        b.text = ''; b.type('cclosed.example\n80\n/\n'); assert.match((await b.until(/connect (\d) (\d+) ms/))[0], /^connect 0 \d{1,3} ms/); await b.saw(/^H Connection to closed\.example:80 failed: the server refused/);
        b.state.internet = false; b.line_(router({ internet: 0 })); await b.ask('hsomewhere.example\n', /host 0 /); b.hint(/did not find the address of somewhere\.example: the board has no internet/);
        await b.ask('S', /status 3\./);
      }, { 'data.example:80': { host: '127.0.0.1', port }, 'closed.example:80': { host: '127.0.0.1', port: 1 } }); } finally { server.close(); }
    });
    test('WebServer and WiFiServer: visitors one after the other and at the same time, and a page with 30000 bytes', () => world(kind, async b => {
      assert.equal(await b.join(), 3); await b.ask('w', /serving\./); await b.saw(/^O 80$/); await b.ask('v', /listening\./); await b.saw(/^O 8080$/);
      const door = await b.door(80), other = await b.door(8080);
      try {
        for (let i = 0; i < 3; i++) { const r = await fetch(door.url); assert.equal(r.status, 200); assert.equal(await r.text(), '<p>Hello from the Pico</p>'); }
        assert.equal(await (await fetch(`${door.url}/led?on=1`)).text(), 'on'); assert.equal(b.levels[64], 1);
        assert.equal(await (await fetch(`${door.url}/big`)).text(), '0123456789'.repeat(3000));
        const quiet = net.connect(door.at, '127.0.0.1'); quiet.on('error', () => {}); await pause(200);   // browsers often open one more connection and say nothing on it
        const all = await Promise.all([1, 2, 3].map(() => fetch(door.url).then(r => r.text()))); assert.deepEqual(new Set(all), new Set(['<p>Hello from the Pico</p>'])); quiet.destroy();
        const s = net.connect(other.at, '127.0.0.1'); s.write('good day\r\n'); let got = ''; s.on('data', d => { got += d; }); await b.until(() => got === 'you said good day\n'); await b.until(/visitor good day/);
        await b.ask('W', /stopped\./); await b.saw(/^o 80$/);
        await b.until(() => !b.air.home.tcp.size, 5000); assert.deepEqual(b.said.filter(l => l[0] === 'H'), []);
      } finally { door.close(); other.close(); }
    }));
    test('UDP: the time from the internet, messages to another board, long ones too, and a group', () => world(kind, async b => {
      assert.equal(await b.join(), 3); const [, ok, seconds] = await b.ask('t', /time (\d) (\d+)\./); assert.equal(ok, '1'); assert.ok(Math.abs(+seconds - Date.now() / 1000) < 5, seconds);
      b.line_('d = 192.168.1.21'); b.text = ''; b.type('u192.168.1.21\n4000\nhello\n');
      await b.saw(new RegExp(`^d 4210 192\\.168\\.1\\.21 4000 ${hex('hello')}$`)); b.line_(`d 4210 192.168.1.21 4000 - ${hex('good day')}`); await b.until(/answer 8 good day from 192\.168\.1\.21 4000\./);
      b.text = ''; b.type('U192.168.1.21\n4001\n'); const said = await b.saw(/^d 4211 192\.168\.1\.21 4001 /), data = said.split(' ')[4]; assert.equal(data.length, 8000); b.line_(`d 4211 192.168.1.21 4001 - ${data}`); await b.until(/long 1 4000 4000\./);
      await b.ask('j239.1.2.3\n', /joined\./); b.line_(`d 5000 192.168.1.21 4002 239.1.2.3 ${hex('for all')}`); await b.until(/group 7 for all\./);
    }));
    test('an own network, the phone in it with an address from the sketch, and a page', () => world(kind, async b => {
      const [, ip] = await b.ask('aMyBoard\nsecret-word\n', /own 3 (192\.168\.\d+\.1) 3\./); await b.saw(new RegExp(`^A s${hex('MyBoard')} p${hex('secret-word')}$`));
      await b.ask('G', /guests 0\./); await b.ask('w', /serving\./); await b.saw(/^O 80$/);
      const door = await b.door(80);
      try {
        assert.equal(await (await fetch(door.url)).text(), '<p>Hello from the Pico</p>');   // the browser does not wait for the phone
        b.line_('j'); await b.saw(new RegExp(`^j ${ip}$`)); await b.ask('G', /guests 1\./);
        assert.equal(await (await fetch(door.url)).text(), '<p>Hello from the Pico</p>');
      } finally { door.close(); }
      await b.ask('E', /own network off 1\./); await b.saw(/^A$/); assert.deepEqual(b.said.filter(l => l[0] === 'H'), []);
      await b.ask('aMyBoard\nshort\n', /own \d+ /); b.hint(/WiFi\.beginAP\(\): the password needs 8/);
    }));
    test('an own network and the router at the same time', () => world(kind, async b => {
      const [, ip] = await b.ask('ABoth\nsecret-word\n', /both 1 (192\.168\.\d+\.1)\./); await b.join(); await b.saw(/^L 3 192\.168\.1\.20$/);
      b.line_('j'); await b.saw(new RegExp(`^j ${ip}$`)); await b.ask('w', /serving\./); await b.saw(/^O 80$/);
      const door = await b.door(80), phone = net.createServer({ pauseOnConnect: true }, s => b.line_(`c 80 ${b.bridge.visitor(s, null)} 192.168.4.2`)), port = await listen(phone);
      try { for (const url of [door.url, `http://127.0.0.1:${port}`]) assert.equal(await (await fetch(url)).text(), '<p>Hello from the Pico</p>'); } finally { door.close(); phone.close(); }
    }));
    test('an address of its own, a name for the router, WiFiMulti, and the wireless chip off and on', () => world(kind, async b => {
      await b.ask('H', /hostname my-board\./); await b.ask('f', /fixed\./); assert.equal(await b.join(), 3); await b.ask('i', /signal/); assert.match(b.text, /address 192\.168\.1\.77 /); await b.saw(/^L 3 192\.168\.1\.77$/);
      await b.ask('p192.168.1.1\n', /ping (\d+)\./); b.said.length = 0;
      await b.ask('d', /disconnect \d 0\./); await b.ask('m', /multi 3 Simulator-WiFi\./); await b.saw(/^L 3 192\.168\.1\.77$/); b.said.length = 0;
      await b.ask('P', /power 1 \d 1 3\./); await b.saw(/^L 254$/); await b.saw(/^L 3 192\.168\.1\.77$/);
    }));
    test('names in the home network: the board says its name, answers a question, and finds another board', () => world(kind, async b => {
      assert.equal(await b.join(), 3); await b.ask('npico\n', /named 1\./);
      const says = f => b.until(() => b.said.some(l => l.startsWith('y ') && f(readDns(Buffer.from(l.split(' ')[2], 'hex')))), 8000);
      await says(m => m?.answer && m.records.some(r => r.name === 'pico.local' && r.data === '192.168.1.20'));
      b.said.length = 0; b.line_(`y 0 ${writeDns({ questions: [{ name: 'pico.local', type: 1 }], id: 0 }).toString('hex')}`); await says(m => m?.answer && m.records.some(r => r.name === 'pico.local'));
      b.said.length = 0; b.text = ''; b.type('qhttp\n'); await says(m => !m?.answer && m.questions.some(q => q.name === '_http._tcp.local'));
      const lamp = 'lamp._http._tcp.local';
      b.line_(`y 0 ${writeDns({ answer: true, alone: true, records: [{ name: '_http._tcp.local', type: 12, data: lamp }, { name: lamp, type: 33, data: { port: 80, host: 'lamp.local' } }, { name: lamp, type: 16, data: [] }, { name: 'lamp.local', type: 1, data: '192.168.1.21' }] }).toString('hex')}`);
      await b.until(/services 1 lamp\.local 192\.168\.1\.21 80\./); assert.ok(!b.said.some(l => l[0] === 'd'));
    }));
    test('TLS inside of the sketch: setInsecure(), the right certificate, and a wrong one is refused', { skip: (() => { try { execFileSync('openssl', ['version']); return false; } catch { return 'openssl is not on this computer'; } })() }, async () => {
      const dir = mkdtempSync(join(tmpdir(), 'pico-tls-')), make = n => execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, `k${n}`), '-out', join(dir, `c${n}`), '-days', '2', '-subj', '/CN=safe.example', '-addext', 'subjectAltName=DNS:safe.example'], { stdio: 'ignore' });
      make(1); make(2);
      const [cert, wrong] = [1, 2].map(n => readFileSync(join(dir, `c${n}`))), server = https.createServer({ key: readFileSync(join(dir, 'k1')), cert }, (q, a) => a.end('secret page')), port = await listen(server);
      try { await world(kind, async b => {
        assert.equal(await b.join(), 3);
        b.text = ''; b.type('Csafe.example\n443\n/\n'); await b.until(/connect 1 \d+ ms[^]*first HTTP\/1\.1 200 OK, last .*page\./, 20000);
        b.text = ''; b.type(`ksafe.example\n443\n${cert.toString().trim()}`); await b.until(/connect 1 \d+ ms[^]*first HTTP\/1\.1 200 OK, last .*page\./, 20000);
        b.text = ''; b.type(`ksafe.example\n443\n${wrong.toString().trim()}`); await b.until(/connect 0 \d+ ms[^]*tls (?!0 )-?\d+ .*\./, 20000);
      }, { 'safe.example:443': { host: '127.0.0.1', port } }); } finally { server.close(); rmSync(dir, { recursive: true, force: true }); }
    });
  });
}
