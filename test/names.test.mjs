// Names in the home network: the messages of the Domain Name System, and what the boards say to each other. See server/names.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addressOf, find, forget, heard, live, nameOf, network, readDns, services, told, writeDns } from '../server/names.mjs';

const hex = s => Buffer.from(s).toString('hex');
/** A board with this name at this address, and a web server. */
function board(name, ip, more = []) { const b = {}; live(b, ip); told(b, [hex(name), hex(''), ...more]); return b; }

test('a message can be written and read again', () => {
  const m = readDns(writeDns({ id: 7, answer: true, questions: [{ name: 'lamp.local', type: 1 }], records: [{ name: 'lamp.local', type: 1, ttl: 10, data: '192.168.4.20' }, { name: '_http._tcp.local', type: 12, ttl: 10, data: 'My lamp._http._tcp.local' }, { name: 'x._http._tcp.local', type: 33, ttl: 10, data: { port: 80, host: 'lamp.local' } }, { name: 'x._http._tcp.local', type: 16, ttl: 10, data: [['path', '/a=b'], ['on', '']] }] }));
  assert.equal(m.id, 7); assert.equal(m.answer, true); assert.deepEqual(m.questions, [{ name: 'lamp.local', type: 1 }]);
  assert.deepEqual(m.records.map(r => r.data), ['192.168.4.20', 'My lamp._http._tcp.local', { port: 80, host: 'lamp.local' }, [['path', '/a=b'], ['on', '']]]);
});

test('broken messages do no harm', () => {
  const good = writeDns({ id: 1, questions: [{ name: 'a.local', type: 1 }] });
  for (let n = 0; n < good.length; n++) assert.equal(readDns(good.subarray(0, n)), null, `the first ${n} bytes`);
  const circle = Buffer.concat([Buffer.from([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]), Buffer.from([0xc0, 12, 0, 1, 0, 1])]);
  assert.equal(readDns(circle), null);
  for (let i = 0; i < 3000; i++) { const b = Buffer.from(good); for (let k = 0; k < 4; k++) b[Math.floor(Math.random() * b.length)] = Math.floor(Math.random() * 256); readDns(b); }
});

test('boards find each other by name, by address and by service', () => {
  const a = board('Lamp', '192.168.4.20', [`${hex('_http._tcp')}:80:${hex('path\0/x\0')}`]), b = board('door', '192.168.4.21');
  assert.equal(find(b, 'lamp.local').board, a); assert.equal(find(b, 'LAMP').ip, '192.168.4.20'); assert.equal(find(b, '192.168.4.20').board, a);
  assert.equal(find(a, 'lamp.local'), null, 'a board does not find itself'); assert.equal(find(b, 'nobody.local'), null);
  const [s] = services(b, '_http._tcp');
  assert.deepEqual([s.host, s.port, s.text], ['Lamp', 80, [['path', '/x']]]);
  forget(a);
  assert.equal(find(b, 'lamp.local'), null); assert.equal(addressOf(a), '');
  forget(b);
});

test('two boards with one name: the higher address keeps it', () => {
  const said = [], made = n => ({ renamed: to => said.push(`${n} ${to}`) }), a = made('a'), b = made('b'), c = made('c');
  live(a, '192.168.4.20'); told(a, [hex('esp32'), '']); live(b, '192.168.4.21'); told(b, [hex('ESP32'), '']);
  told(c, [hex('esp32'), '']); assert.deepEqual(said, ['a esp32-2'], 'c is not in the network yet');
  live(c, '192.168.4.22');
  assert.deepEqual(said, ['a esp32-2', 'b ESP32-3']); assert.deepEqual([a, b, c].map(nameOf), ['esp32-2', 'ESP32-3', 'esp32']);
  told(a, [hex('esp32'), '', `${hex('_http._tcp')}:80:`]); assert.equal(nameOf(a), 'esp32-2', 'one more service changes nothing'); assert.equal(said.length, 2);
  [a, b, c].forEach(forget);
});

test('a test has a network of its own', () => {
  const a = board('lamp', '192.168.4.20'), b = { room: 'test 1' }, c = { room: 'test 1' };
  live(b, '192.168.4.21'); told(b, [hex('lamp'), hex('')]); live(c, '192.168.4.22');
  assert.equal(nameOf(b), 'lamp', 'the lamp outside has the same name, and nobody minds'); assert.equal(nameOf(a), 'lamp');
  assert.equal(find(c, 'lamp').board, b); assert.deepEqual(network(a), []); assert.deepEqual(network(c).map(n => n.board), [b]);
  for (const x of [a, b, c]) forget(x);
});

test('real chips hear each other, and hear when a board has their name', async () => {
  const heardBy = { a: [], b: [] }, a = { hears: m => heardBy.a.push(readDns(m)) }, b = { hears: m => heardBy.b.push(readDns(m)) }, say = (who, name, ip) => heard(who, writeDns({ answer: true, records: [{ name: `${name}.local`, type: 1, ttl: 120, data: ip }] }));
  live(a, '192.168.1.20'); await say(a, 'room', '192.168.1.20'); live(b, '192.168.1.21'); await say(b, 'door', '192.168.1.21'); await say(a, 'room', '192.168.1.20');
  assert.equal(heardBy.a[0].records[0].name, 'door.local'); assert.equal(heardBy.b.at(-1).records[0].data, '192.168.1.20');
  const usual = board('room', '192.168.4.22'); await new Promise(r => setTimeout(r, 900));
  assert.equal(heardBy.a.filter(m => m.records[0].data === '192.168.4.22').length, 4, 'so often, until it takes another name');
  await say(a, 'room-2', '192.168.1.20'); assert.equal(nameOf(a), 'room-2'); assert.equal(find(b, 'room.local').ip, '192.168.4.22'); assert.equal(find(b, 'room-2.local').ip, '192.168.1.20');
  [a, b, usual].forEach(forget);
});

test('real firmware asks and answers with real messages', async () => {
  const usual = board('lamp', '192.168.4.20', [`${hex('_http._tcp')}:80:`]), chip = {};
  live(chip, '192.168.1.21');
  // It says its name and its service ...
  assert.equal(await heard(chip, writeDns({ answer: true, records: [{ name: 'door.local', type: 1, ttl: 120, data: '192.168.1.21' }, { name: '_http._tcp.local', type: 12, ttl: 120, data: 'door._http._tcp.local' }, { name: 'door._http._tcp.local', type: 33, ttl: 120, data: { port: 8080, host: 'door.local' } }] })), null);
  assert.equal(nameOf(chip), 'door'); assert.equal(find(usual, 'door.local').ip, '192.168.1.21'); assert.equal(services(usual, '_http._tcp')[0].port, 8080);
  // ... asks for a name and for a service ...
  const one = readDns(await heard(chip, writeDns({ questions: [{ name: 'lamp.local', type: 1 }] })));
  assert.deepEqual(one.records.map(r => r.data), ['192.168.4.20']);
  const all = readDns(await heard(chip, writeDns({ questions: [{ name: '_http._tcp.local', type: 12 }] })));
  assert.deepEqual(all.records.map(r => r.type).sort((x, y) => x - y), [1, 12, 16, 33]);
  assert.equal(await heard(chip, writeDns({ questions: [{ name: 'door.local', type: 1 }] })), null, 'nobody else has this name');
  assert.equal(await heard(chip, Buffer.from('nonsense')), null);
  // ... and says goodbye.
  await heard(chip, writeDns({ answer: true, records: [{ name: 'door.local', type: 1, ttl: 0, data: '192.168.1.21' }] }));
  assert.equal(nameOf(chip), '');
  forget(usual); forget(chip);
});
