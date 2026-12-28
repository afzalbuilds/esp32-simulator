// Real hardware mode with the chip: a finished firmware comes through the port of the board, as from the Arduino IDE. "npm test -- --real" runs
// this too. It needs the ESP32 package of the Arduino IDE, see docs/REAL-HARDWARE.md. The port without the chip: port.test.mjs
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, dirname } from 'node:path';
import { after, before, test } from 'node:test';
import { folderOf, getFile } from '../server/files.mjs';
import { Client, RTS_OFF, RTS_ON } from '../server/ide/line.mjs';
import { pieces, upload } from '../server/ide/loader.mjs';
import { prepareSecrets } from '../server/secrets.mjs';

const free = createServer().listen(0, '127.0.0.1'), number = await new Promise(ok => free.once('listening', () => ok(free.address().port))); await new Promise(ok => free.close(ok));
process.env.SIMULATOR_PORTS = `${number}-${number}`;   // only one address, and nobody uses it now
const { Session } = await import('../server/session.mjs'), project = 't-port', sleep = ms => new Promise(ok => setTimeout(ok, ms)), open = [];
/** It says its name again and again, keeps a number in a file, and repeats what it hears. */
const sketch = name => `#include <LittleFS.h>
void setup() {
  Serial.begin(115200);
  LittleFS.begin(true);
  File f = LittleFS.open("/name.txt", "w"); f.print("${name}"); f.close();
  Serial.println("\\nsketch ${name} starts");
}
void loop() {
  static unsigned long last = 0;
  if (millis() - last > 300) { last = millis(); Serial.println("sketch ${name} runs"); }
  if (Serial.available()) Serial.printf("sketch ${name} heard: %s\\n", Serial.readStringUntil('\\n').c_str());
}
`;
function board(id, name = project) { const s = new Session(id, name); s.real = s.placeholders = true; s.listeners_ = 1; s.showed = []; s.on('event', e => { const now = e.type === 'state' ? e.port?.upload ?? 'off' : null; if (now !== null && now !== s.showed.at(-1)) s.showed.push(now); }); open.push(s); return s; }
async function until(s, what, right, ms = 60000) { for (const end = Date.now() + ms; !right(); await sleep(10)) if (Date.now() > end) throw new Error(`waited too long: ${what}. The board says: ${s.log.slice(-600)} Hints: ${s.hints}`); }
const says = (s, text) => until(s, text, () => s.log.includes(text));
const clean = () => { for (const store of [project, 't-port-maker']) for (const end of ['', '.bin', '.txt']) rmSync(folderOf(store) + end, { recursive: true, force: true }); };
let b, firmware;
before(async () => {
  await prepareSecrets(); clean();
  const maker = board('maker', 't-port-maker'), r = await maker.run({ 'sketch.ino': sketch('B') }, { start: false }); assert.ok(r.ok, JSON.stringify(r.errors));   // it takes the place of the Arduino IDE
  firmware = pieces(dirname(r.binary), basename(r.binary));
  b = board('window-1'); await b.openPort();
});
after(async () => { for (const s of open) await s.close(); clean(); });

test('a new board without a sketch gets one through its port, and starts it', async () => {
  const said = [];
  await upload(b.port.address, firmware, t => said.push(t));
  await says(b, 'sketch B runs'); assert.equal(said.at(-1), 'Done. The board starts the new sketch.');
  assert.match(b.log, /waiting for download/); assert.ok(b.hints.some(h => h.includes('runs another firmware now')), String(b.hints));
  await until(b, 'the page shows the end of the upload', () => b.showed.at(-1) === ''); assert.ok(b.showed.includes('runs'), String(b.showed));
});

test('a Serial Monitor at the port, and the button EN of the board', async () => {
  let text = ''; const m = await Client.open(b.port.address, { data: d => { text += d; } });
  await until(b, 'the text of the sketch', () => text.includes('sketch B runs')); m.write(Buffer.from('hello\n')); await until(b, 'the answer', () => text.includes('sketch B heard: hello')); assert.ok(b.log.includes('sketch B heard: hello'), 'the page shows it, too');
  text = ''; b.log = ''; await b.restart(); await until(b, 'the new start', () => text.includes('sketch B starts')); assert.ok(!m.gone, 'the program keeps the port');
  text = ''; await m.control(RTS_ON); await until(b, 'the board is off', () => b.status === 'stopped'); await m.control(RTS_OFF); await until(b, 'the board is on', () => text.includes('sketch B starts')); await m.close();
});

test('Start in the page brings the own sketch back, and an upload replaces it again. The files of the board stay readable', async () => {
  b.log = ''; const r = await b.run({ 'sketch.ino': sketch('A') }); assert.ok(r.ok, JSON.stringify(r.errors)); await says(b, 'sketch A runs');
  b.log = ''; await upload(b.port.address, firmware); await says(b, 'sketch B runs'); assert.ok(!b.log.includes('sketch A'));
  b.stop(); await b.ended; assert.equal(String(await getFile(b.store, 'littlefs', '/name.txt')), 'B', 'the tab Files shows what the new sketch wrote');
  b.log = ''; const c = await Client.open(b.port.address); await c.control(RTS_ON); await c.control(RTS_OFF); await says(b, 'sketch B runs'); await c.close();   // a board that is off starts with the program at its port
});

test('an upload that breaks: the board waits. EN ends that, and the next upload is good', async () => {
  await assert.rejects(upload(b.port.address, [{ ...firmware[3], data: Buffer.from(firmware[3].data).reverse() }], t => { if (t.includes('30 %')) b.port.drop(); }));
  await until(b, 'the page shows it', () => b.showed.at(-1) === 'waits'); b.log = ''; await b.restart(); await says(b, 'rst:0x'); await until(b, 'the board does not wait any more', () => b.showed.at(-1) === '');
  await upload(b.port.address, firmware); await says(b, 'sketch B runs');
});

test('an upload also works when the computer has much to do', async () => {
  process.env.SIM_CHIP_SLOWER = '3'; b.log = '';
  try { await b.run({ 'sketch.ino': sketch('A') }); b.log = ''; await upload(b.port.address, firmware); await says(b, 'sketch B runs'); } finally { delete process.env.SIM_CHIP_SLOWER; }
});

test('a window that is loaded again gets the same address, and the port ends with real hardware mode', async () => {
  const { address } = b.port, again = board('window-2');
  await assert.rejects(again.openPort(), /are in use/); assert.equal(b.port.address, address, 'a window that is open keeps its port');
  b.listeners_ = 0; await again.openPort(); assert.equal(b.port, null); assert.equal(again.port.address, address);
  const c = await Client.open(again.port.address); again.real = false; await again.run({ 'sketch.ino': 'void setup() {}\nvoid loop() { delay(10); }\n' }); assert.equal(again.port, null); await until(again, 'the program loses the port', () => c.gone);
});
