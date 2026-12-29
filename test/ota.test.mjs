// A new sketch over Wi-Fi: the files .bin of the usual way, and what the window "Send the sketch over Wi-Fi" asks the server.
// The sketches update, update-rules, update-server and ota in test/sketches test the board itself.
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

process.env.SIMULATOR_DATA = mkdtempSync(join(tmpdir(), 'simulator-data-'));
const { pack, take } = await import('../server/programs.mjs'), { closeBoards, serve } = await import('../server/http.mjs');

test('a .bin file stands for a program of this computer, and nothing else starts one', () => {
  const program = join(process.env.SIMULATOR_DATA, 'program'); writeFileSync(program, 'x');
  const file = pack(program, { chip: 'esp32c3', name: 'lamp' }), head = file.subarray(0, 128), size = file.length;
  assert.equal(take(head, size, 'esp32c3').name, 'lamp');
  assert.match(take(head, size, 'esp32').why, /made for a board with the chip ESP32-C3, and this board has the ESP32\./);
  assert.match(take(head, size - 1, 'esp32c3').why, /not complete/);
  const changed = text => { const b = Buffer.from(head); b.write(text, 32 + 'Tuts ESP32 Simulator'.length + 1, 'latin1'); return take(b, size, 'esp32c3'); };
  assert.match(changed('0'.repeat(40)).why, /another computer, or long ago/);
  for (const bad of ['../../../../../../../../../../bin/program', '..', '/', '']) assert.ok(!changed(`${bad}\0`).binary, bad);
  assert.match(take(Buffer.alloc(128, 'a'), size, 'esp32').why, /not a program for this board/);
});

test('the page sends a sketch only to a board that waits for one, and only for the same kind of board', async t => {
  const server = await serve(0), address = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { server.close(); server.closeAllConnections(); await closeBoards(); });
  const go = async (what, more = {}) => (await fetch(`${address}/api/do`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: what, session: 'one', ...more }) })).json();
  const circuit = model => ({ parts: [{ id: 'board', type: 'board', x: 0, y: 0, ...(model ? { props: { model } } : {}) }], wires: [] });
  const sketch = version => ({ 'sketch.ino': `#include <ArduinoOTA.h>\n#include <WiFi.h>\nvoid setup() { Serial.begin(115200); WiFi.begin("Simulator-WiFi", "12345678"); while (WiFi.status() != WL_CONNECTED) delay(50);\n  ArduinoOTA.setHostname("roof"); ArduinoOTA.setPassword("tea"); ArduinoOTA.begin(); Serial.println("version ${version}"); }\nvoid loop() { ArduinoOTA.handle(); delay(5); }\n` });
  const events = await fetch(`${address}/api/events?session=one&project=ota-test`), reader = events.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = '', wake = () => {};
  (async () => { for (;;) { const { value, done } = await reader.read(); if (done) return; text += value; wake(); } })().catch(() => {});
  const says = async words => { for (const end = Date.now() + 90000; !text.includes(words);) { assert.ok(Date.now() < end, `"${words}" did not come: ${text.slice(-500)}`); await new Promise(ok => { wake = ok; setTimeout(ok, 200); }); } };
  assert.deepEqual((await go('waiting')).boards, []);
  await go('run', { project: 'ota-test', files: sketch(1), circuit: circuit() });
  await says('version 1');
  let boards; for (let i = 0; i < 50 && !boards?.length; i++) { ({ boards } = await go('waiting')); await new Promise(ok => setTimeout(ok, 100)); }
  assert.deepEqual(boards.map(b => [b.host, b.locked, b.own]), [['roof', true, true]]);
  const send = more => go('sendSketch', { name: 'ota-test', files: sketch(2), circuit: circuit(), ip: boards[0].ip, ...more });
  assert.match((await send({ ip: '192.168.4.99' })).error, /does not wait/);
  assert.match((await send({ circuit: circuit('XIAO ESP32C3') })).error, /This sketch is for the XIAO ESP32C3, but roof\.local is the ESP32 DevKit V1/);
  assert.equal((await send({ files: { 'sketch.ino': 'void setup() { nonsense; }\nvoid loop() {}\n' } })).errors[0].line, 1);
  const none = await send({}); assert.match(none.error || JSON.stringify(none), /wants a password/); assert.match((await send({ password: 'coffee' })).error, /password is wrong/);
  assert.deepEqual(await send({ password: 'tea' }), { ok: true });
  await says('version 2');
  await reader.cancel();
});
