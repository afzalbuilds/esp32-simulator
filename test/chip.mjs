// Real hardware mode with the chip: Start, Stop and EN at bad moments, and what then happens to the files of the board.
// "npm test -- --real" runs this too. It needs the ESP32 package of the Arduino IDE, see docs/REAL-HARDWARE.md.
import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { folderOf, getFile, putFile } from '../server/files.mjs';
import { prepareSecrets } from '../server/secrets.mjs';
import { Session } from '../server/session.mjs';

const project = 't-chip', sleep = ms => new Promise(ok => setTimeout(ok, ms)), open = [], source = mkdtempSync(join(tmpdir(), 'simulator-'));
/** The chips that run now. */
const chips = new Set(), spawn = childProcess.spawn;
childProcess.spawn = (...a) => { const c = spawn(...a); if (a[1]?.some(x => String(x).endsWith('chip.mjs'))) { chips.add(c); c.on('close', () => chips.delete(c)); } return c; };
syncBuiltinESMExports();

/** It counts its starts in one file, and shows another one, which the person writes. */
const sketch = name => `#include <LittleFS.h>
String textOf(const char *path) { File f = LittleFS.open(path); return f ? f.readString() : String("nothing"); }
void setup() {
  Serial.begin(115200);
  LittleFS.begin(true);
  int n = textOf("/starts.txt").toInt() + 1;
  File f = LittleFS.open("/starts.txt", "w"); f.print(n); f.close();
  Serial.printf("sketch ${name}, start %d, note: %s.\\n", n, textOf("/note.txt").c_str());
}
void loop() { delay(10); }
`;
function board(id) {
  const s = new Session(id, project); s.real = s.placeholders = true; open.push(s);
  return { s, read: path => getFile(s.store, 'littlefs', path).then(String), put: (path, text) => putFile(s.store, 'littlefs', path, Buffer.from(text)),
    async until(text, ms = 60000) { for (const end = Date.now() + ms; !s.log.includes(text);) { if (Date.now() > end) throw new Error(`waited too long for "${text}". The board says: ${s.log} Hints: ${s.hints}`); await sleep(5); } },
    async run(name) { s.log = ''; const r = await s.run({ 'sketch.ino': sketch(name) }); assert.ok(r.ok || r.cancelled, JSON.stringify(r.errors)); return r; },
    async en() { s.log = ''; await s.restart(); } };
}
/** A board as new: without the files in its folder, and without the image of its flash memory, where they would come back from. */
const clean = () => { for (const store of [project, `${project}.2`]) for (const end of ['', '.bin', '.txt']) rmSync(folderOf(store) + end, { recursive: true, force: true }); };
await prepareSecrets(); clean();
const b = board('window-1');
after(async () => { for (const s of open) await s.close(); clean(); rmSync(source, { recursive: true, force: true }); });

test('EN two times: the file of the person arrives, whenever the second one comes', async () => {
  await b.run('A'); await b.until('sketch A, start 1, note: nothing.');
  for (const wait of [0, 60, 120, 160, 200, 230, 260, 300, 400]) {
    await b.put('/note.txt', `after ${wait} ms`);
    await b.en(); await sleep(wait); await b.en(); await b.until(`note: after ${wait} ms.`);
    assert.equal(await b.read('/note.txt'), `after ${wait} ms`);
  }
});

test('Stop: the folder has what the sketch wrote in its last moment, and after that the person decides', async () => {
  for (const wait of [0, 40, 100, 200, 400]) {
    await b.en(); await b.until('note: '); await sleep(wait); b.s.stop(); await b.s.ended;
    assert.equal(await b.read('/starts.txt'), /start (\d+)/.exec(b.s.log)[1]);
    await b.put('/starts.txt', '100'); await b.en(); await b.until('start 101, ');
  }
});

test('Stop, or Stop and Start, while the files of the project go to the board', async () => {
  mkdirSync(join(source, 'data'));
  for (let i = 0; i < 150; i++) writeFileSync(join(source, 'data', `page-${i}.txt`), `page ${i}\n`.repeat(20));
  b.s.source = source;
  const atCopy = work => b.s.on('event', function hear(e) { if (e.type === 'build') { b.s.off('event', hear); setImmediate(work); } });
  atCopy(() => b.s.stop());
  assert.equal((await b.run('A')).cancelled, true); assert.equal(b.s.status, 'stopped'); await b.s.ended; assert.equal(chips.size, 0);
  let second; atCopy(() => { b.s.stop(); second = b.run('A'); });
  writeFileSync(join(source, 'data', 'note.txt'), 'from the project');
  assert.equal((await b.run('A')).cancelled, true); await second; await b.until('note: from the project.'); assert.equal(chips.size, 1);
  b.s.source = null; b.s.stop(); await b.s.ended; assert.equal(chips.size, 0);
});

test('EN just after Start: the board runs the new sketch', async () => {
  for (const [name, wait] of [['B', 0], ['A', 120]]) {
    await b.run(name); await sleep(wait); await b.en(); await b.until('note: ');
    assert.match(b.s.log, new RegExp(`sketch ${name}, `));
  }
});

test('another window takes the memory of a stopped board, and EN still starts the own sketch', async () => {
  b.s.stop(); await b.s.ended;
  const other = board('window-2'); await other.run('B'); await other.until('sketch B, '); assert.equal(other.s.store, project);
  await b.en(); await b.until('sketch A, start 1, note: nothing.'); assert.equal(b.s.store, `${project}.2`);
});
