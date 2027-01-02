// A student comes from version 0.2.0 with the folders that docs/INSTALL.md names, or with the same storage in Docker. Nothing in them may get lost.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, test } from 'node:test';

const folder = mkdtempSync(join(tmpdir(), 'simulator-update-'));
Object.assign(process.env, { SIMULATOR_DATA: folder, SIMULATOR_CACHE: join(folder, '.cache') });
const { home, root } = await import('../server/build.mjs'), { flash } = await import('../server/files.mjs'), { list, open } = await import('../server/http.mjs'), { Session } = await import('../server/session.mjs');
after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));

const sketch = `#include <LittleFS.h>
#include <MyLamp.h>
#include <Preferences.h>
#include <SD.h>
#include "arduino_secrets.h"
#include "tools.h"

unsigned add(fs::FS &place, const char *name) {
  File f = place.open(name, FILE_APPEND);
  f.print('x');
  f.close();
  f = place.open(name);
  unsigned size = f.size();
  f.close();
  return size;
}

void setup() {
  Serial.begin(115200);
  Preferences p;
  p.begin("demo");
  int n = p.getInt("n") + 1;
  p.putInt("n", n);
  String name = p.getString("name", "nobody");
  p.putString("name", "Ada");
  LittleFS.begin(true);
  SD.begin(5);
  unsigned inFlash = add(LittleFS, "/starts.txt"), onCard = add(SD, "/log.csv");
  Serial.printf("start %d of %s, %u in the flash, %u on the card, %s, %s, %u letters in the key\\n", n, name.c_str(), inFlash, onCard, hello, lampName(), (unsigned)strlen(SECRET_LAMP_KEY));
}

void loop() { delay(10); }
`;
const circuit = { title: 'old-work', about: '', parts: [{ id: 'board', type: 'board', x: 360, y: 60, input: { boot: false } }, { id: 'card1', type: 'sd', x: 740, y: 90 }],
  wires: [['cs', 'D5', 'green'], ['sck', 'D18', 'yellow'], ['miso', 'D19', 'orange'], ['mosi', 'D23', 'blue'], ['gnd', 'GND.2', 'black'], ['vcc', 'VIN', 'red']].map(([from, to, color]) => ({ from: `card1.${from}`, to: `board.${to}`, color })) };
/** What a student has in the folders of 0.2.0. */
const own = {
  'projects/old-work/sketch.ino': sketch, 'projects/old-work/circuit.json': `${JSON.stringify(circuit, null, 2)}\n`, 'projects/old-work/tools.h': 'const char *hello = "a file of its own";\n', 'projects/old-work/data/page.html': '<h1>My lamp</h1>\n',
  'secrets/arduino_secrets.h': '#define SECRET_LAMP_KEY "for-all-projects"\n', 'secrets/old-work.h': '#define SECRET_LAMP_KEY "only-for-this-one"\n',
  'libraries/MyLamp/library.properties': 'name=MyLamp\nversion=1.0.0\n', 'libraries/MyLamp/src/MyLamp.h': '#pragma once\nconst char *lampName();\n', 'libraries/MyLamp/src/MyLamp.cpp': '#include "MyLamp.h"\nconst char *lampName() { return "a library of its own"; }\n'
};
/** What version 0.2.0 wrote when this project ran there two times. */
const saved = {
  '.cache/flash/old-work.txt': 'demo n 4 02000000\ndemo name 8 416461\n', '.cache/flash/old-work/data.txt': '974ccbbcc08e21c36a04644597bd9e72977b5dcb',
  '.cache/flash/old-work/littlefs/page.html': '<h1>My lamp</h1>\n', '.cache/flash/old-work/littlefs/starts.txt': 'xx', '.cache/flash/old-work/spiffs/page.html': '<h1>My lamp</h1>\n', '.cache/flash/old-work/sd-card1/log.csv': 'xx'
};
const put = files => { for (const [name, text] of Object.entries(files)) { const file = join(folder, name); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); } };
async function start() {
  const s = new Session('update', 'old-work'), { files, circuit } = await open('projects', 'old-work');
  let log = '';
  s.on('event', e => { if (e.type === 'serial') log += e.text; });
  s.source = join(home, 'projects', 'old-work'); s.setCircuit(circuit);
  try {
    const r = await s.run(files);
    assert.ok(r.ok, JSON.stringify(r.errors));
    for (const end = Date.now() + 20000; !log.includes('in the key\n');) { assert.ok(Date.now() < end, `waited too long: ${log} ${s.hints}`); await new Promise(r => setTimeout(r, 10)); }
    return log;
  } finally { await s.close(); }
}

test('a project of version 0.2.0 opens, starts, finds its key and its library, and knows what it saved', async () => {
  put(own); put(saved);
  assert.deepEqual((await list('projects')).map(p => p.name), ['old-work']);
  const p = await open('projects', 'old-work');
  assert.equal(p.files['sketch.ino'], sketch); assert.ok(p.files['tools.h']); assert.deepEqual(p.circuit, circuit);
  const log = await start();
  assert.match(log, /start 3 of Ada, 3 in the flash, 3 on the card, a file of its own, a library of its own, 17 letters in the key/);
  assert.doesNotMatch(log, /Copied to the board/);   // or the files of the project would replace those that the sketch wrote
  for (const [name, text] of Object.entries(own)) assert.equal(readFileSync(join(folder, name), 'utf8'), text, name);
});

test('the guide names every folder that a student must take along', () => {
  const update = /^## Update\r?\n([^]*?)^## /m.exec(readFileSync(join(root, 'docs/INSTALL.md'), 'utf8'))[1];
  for (const place of ['projects', 'secrets', 'libraries', 'engine', relative(home, flash).replaceAll('\\', '/')]) assert.ok(update.includes(`\`${place}\``), `docs/INSTALL.md, "Update": the folder ${place} is missing`);
});
