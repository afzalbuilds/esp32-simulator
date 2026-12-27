// The addresses between the browser and a web page of the board, see server/visitor.mjs.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { translator } from '../server/visitor.mjs';

const doors = [{ port: 80, address: 8080 }, { port: 81, address: 8081 }], sleep = ms => new Promise(r => setTimeout(r, ms));
/** Sends pieces through one direction and returns everything that comes out. */
async function through(stream, pieces, wait = 0) {
  const out = [];
  stream.on('data', d => out.push(d));
  for (const p of pieces) { stream.write(Buffer.from(p, 'latin1')); await sleep(wait); }
  await new Promise(r => { stream.once('end', r); stream.end(); });
  return Buffer.concat(out).toString('latin1');
}
/** What the browser gets for this answer of the board. */
async function answer(pieces, { accept = 'text/html,*/*', host = 'localhost:8080', wait = 0 } = {}) {
  const t = translator('192.168.4.1', doors[0], () => doors);
  await through(t.toBoard, [`GET / HTTP/1.1\r\nHost: ${host}\r\nAccept: ${accept}\r\n\r\n`]);
  return through(t.toBrowser, pieces, wait);
}
const bodyOf = text => text.slice(text.indexOf('\r\n\r\n') + 4), script = /<script>\/\* Added by the simulator[^]*?<\/script>/;

test('the board gets the address that it knows', async () => {
  const ask = (door, pieces, wait) => through(translator('192.168.4.1', door, () => doors).toBoard, pieces, wait);
  assert.equal(await ask(doors[0], ['GET /a HTTP/1.1\r\nHost: localh', 'ost:8080\r\nOrigin: http://localhost:8080\r\nReferer: http://localhost:8080/x\r\nX: 1\r\n\r\nrest'], 5),
    'GET /a HTTP/1.1\r\nHost: 192.168.4.1\r\nOrigin: http://192.168.4.1\r\nReferer: http://192.168.4.1/x\r\nX: 1\r\n\r\nrest');
  assert.match(await ask(doors[1], ['GET / HTTP/1.1\r\nhost: localhost:8081\r\nOrigin: http://elsewhere.org\r\n\r\n']), /host: 192\.168\.4\.1:81\r\nOrigin: http:\/\/elsewhere\.org/);
});
test('other kinds of connections go through unchanged', async () => {
  const t = translator('192.168.4.1', doors[0], () => doors), all = Array.from({ length: 256 }, (_, i) => String.fromCharCode(i)).join('');
  assert.equal(await through(t.toBoard, ['hello\n', 'ON\n\nOFF', all], 2), `hello\nON\n\nOFF${all}`);
  assert.equal(await through(t.toBrowser, [all, 'HTTP/1.1 200 OK\r\n\r\n']), `${all}HTTP/1.1 200 OK\r\n\r\n`);
  const slow = translator('192.168.4.1', doors[0], () => doors), out = [];
  slow.toBoard.on('data', d => out.push(String(d)));
  slow.toBoard.write('ON');   // could be the start of a request, so it waits, but not long
  await sleep(150);
  assert.deepEqual(out, ['ON']);
});
test('a redirect to the board leads to the door on this computer', async () => {
  const to = place => `HTTP/1.1 302 Found\r\nLocation: ${place}\r\nContent-Length: 0\r\n\r\n`;
  assert.equal(await answer([to('http://192.168.4.1/wifi')]), to('http://localhost:8080/wifi'));
  assert.equal(await answer([to('http://192.168.4.1:81/')], { host: '127.0.0.1:9080' }), to('http://127.0.0.1:9081/'));   // a container with other ports
  assert.equal(await answer([to('http://192.168.4.10/')]), to('http://192.168.4.10/'));
  assert.equal(await answer([to('/there')]), to('/there'));
});
test('a page gets the script, and its length stays right', async () => {
  const page = '<!DOCTYPE html><html><head><title>Light</title></head><body>ä</body></html>';
  for (const pieces of [[`HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nContent-Length: ${page.length}\r\n\r\n${page}`], [`HTTP/1.1 200 OK\r\ncontent-type: text/html\r\nContent-Length: ${page.length}\r\n\r\n`, page.slice(0, 9), page.slice(9)]]) {
    const got = await answer(pieces, { wait: 3 });
    assert.equal(+/content-length: (\d+)/i.exec(got)[1], bodyOf(got).length);
    assert.match(bodyOf(got), /^<!DOCTYPE html><html><head><script>/);
    assert.equal(bodyOf(got).replace(script, ''), page);
  }
  // No length, and lines that come one after the other. The script must not wait for ever.
  const lines = ['HTTP/1.1 200 OK\r\n', 'Content-type:text/html\r\n', 'Connection: close\r\n', '\r\n', '<!DOCTYPE HTML>\r\n', '<html>\r\n', '<p>one</p>', '<p>two</p></html>'];
  assert.equal(bodyOf(await answer(lines, { wait: 130 })).replace(script, ''), lines.slice(4).join(''));
  // In pieces: each one begins with its size.
  const chunks = ['<!DOCTYPE html><html><head>', '<title>x</title></head>', '<body></body></html>'], sent = `HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nTransfer-Encoding: chunked\r\n\r\n${chunks.map(c => `${c.length.toString(16)}\r\n${c}\r\n`).join('')}0\r\n\r\n`;
  for (const wait of [0, 5]) {
    let rest = bodyOf(await answer(wait ? sent.match(/[^]{1,40}/g) : [sent], { wait })), text = '';
    for (let size; (size = parseInt(rest, 16)) > 0;) { const at = rest.indexOf('\r\n') + 2; text += rest.slice(at, at + size); rest = rest.slice(at + size + 2); }
    assert.match(text, script); assert.equal(text.replace(script, ''), chunks.join('')); assert.equal(rest, '0\r\n\r\n');
  }
});
test('only pages for a browser are changed', async () => {
  const send = (type, body, more = '') => `HTTP/1.1 200 OK\r\nContent-Type: ${type}\r\n${more}Content-Length: ${body.length}\r\n\r\n${body}`, page = '<html><head></head></html>';
  assert.equal(await answer([send('text/html', page)], { accept: '*/*' }), send('text/html', page));   // fetch(), curl, a program
  for (const [type, body, more] of [['text/plain', page], ['text/html', '23.5'], ['image/png', '\x89PNG\r\n\r\n<head>'], ['text/html', page, 'Content-Encoding: gzip\r\n']]) assert.equal(await answer([send(type, body, more)]), send(type, body, more));
});
