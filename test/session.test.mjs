// Mistakes that beginners make, hidden keys, and two boards at the same time.
import assert from 'node:assert/strict';
import { createSocket } from 'node:dgram';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { build, cache, home } from '../server/build.mjs';
import { Phone } from '../server/phone.mjs';
import { loadSecrets, prepareSecrets } from '../server/secrets.mjs';
import { Session } from '../server/session.mjs';
import { findFunctions, toCpp } from '../server/sketch.mjs';
import { Board, runSteps } from '../server/steps.mjs';

await prepareSecrets();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const open = [];
afterEach(() => { for (const s of open.splice(0)) s.close(); });   // also after a failed test, or the run would never end
function board(name) {
  const s = new Session(name, name), all = { log: '', events: [] };
  open.push(s);
  s.on('event', e => { all.events.push(e); if (e.type === 'serial') all.log += e.text; });
  const until = async (ok, ms = 8000) => { for (const end = Date.now() + ms; !ok();) { if (Date.now() > end) throw new Error(`waited too long. Log: ${all.log.slice(-200)} Hints: ${s.hints}`); await sleep(10); } };
  return { s, all, until, run: code => s.run(typeof code === 'string' ? { 'sketch.ino': code } : code) };
}

test('functions get prototypes, and line numbers stay right', () => {
  const code = 'int a;\nvoid setup() { hello(1); }\n/* void no() {} */\nvoid loop() {}\nvoid hello(int x) { if (x) { a = 1; } }\n';
  assert.deepEqual(findFunctions(code).map(f => f.prototype), ['void setup();', 'void loop();', 'void hello(int x);']);
  assert.match(toCpp('s.ino', code), /#line 5 "s\.ino"\nvoid hello\(int x\);/);
});

test('a missing semicolon is reported with its line', async () => {
  const b = board('t-semicolon'), r = await b.run('void setup() {\n  Serial.begin(9600)\n}\nvoid loop() {}\n');
  b.s.close();
  assert.equal(r.ok, false);
  assert.equal(r.errors[0].file, 'sketch.ino');
  assert.equal(r.errors[0].line, 2);
  assert.match(r.errors[0].text, /expected ';'/);
});

test('int variables in a list of small numbers are a warning, not an error, as on the real board', async () => {
  const b = board('t-narrow'), sketch = `// ${Date.now()}\nvoid setup() {\n  int r = 10, g = 20;\n  uint8_t color[] = { r, g };\n  Serial.begin(115200);\n  Serial.println(color[1]);\n}\nvoid loop() { delay(10); }\n`;
  for (const time of ['first', 'second']) {   // the second time nothing is compiled, but the warning must come again
    const r = await b.run(sketch);
    assert.ok(r.ok, JSON.stringify(r.errors));
    assert.equal(r.warnings[0]?.line, 4, `${time} start`);
  }
  await b.until(() => b.all.log.includes('20'));
  b.s.close();
});

test('a missing library is named', async () => {
  const b = board('t-library'), r = await b.run('#include <NoSuchLibrary.h>\nvoid setup() {}\nvoid loop() {}\n');
  b.s.close();
  assert.match(r.errors[0].text, /"NoSuchLibrary\.h" was not found/);
});

test('strlcpy() and strlcat() for Windows do the same as the real ones', async () => {
  const b = board('t-strlcpy');
  const r = await b.run(`template <class F> void show(F copy, F join) {
  for (size_t size : {0, 1, 3, 4, 8}) { char a[9] = "########", c[9] = "ab"; size_t n = copy(a, "cats", size), m = join(c, "cats", size); a[8] = 0; Serial.printf("%u %s %u %s, ", (unsigned)n, a, (unsigned)m, c); }
}
void setup() { Serial.begin(115200); using F = size_t (*)(char *, const char *, size_t); show<F>(boardStrlcpy, boardStrlcat); Serial.println("end"); }
void loop() { delay(10); }`);
  assert.ok(r.ok, JSON.stringify(r.errors)); await b.until(() => b.all.log.includes('end'));
  assert.ok(b.all.log.includes('4 ######## 4 ab, 4  5 ab, 4 ca 6 ab, 4 cat 6 abc, 4 cats 6 abcats, end'), b.all.log);   // both return the length that they wanted to make
});

test('a simulator that answers late does not blame the wires', async () => {
  const b = board('t-late'), wires = [{ from: 'board.D5', to: 'board.D4' }];
  b.s.setCircuit({ parts: [{ id: 'board', type: 'board', x: 0, y: 0 }], wires });
  const r = await b.run({ 'sketch.ino': 'void setup() { Serial.begin(115200); pinMode(4, INPUT); Serial.println("go"); delay(400); pinMode(5, OUTPUT); digitalWrite(5, HIGH); digitalRead(4); delay(1500); Serial.printf("later %d\\n", digitalRead(4)); }\nvoid loop() { delay(10); }\n' });
  assert.ok(r.ok, JSON.stringify(r.errors));
  await b.until(() => b.all.log.includes('go')); for (const end = Date.now() + 1200; Date.now() < end;);   // now the simulator does nothing, as on a very busy computer
  await b.until(() => b.all.log.includes('later')); assert.match(b.all.log, /later 1/); assert.deepEqual(b.s.hints, []);
});

// TFT_eSPI reads a file of the sketch with the pins and the size of the display. A student corrects a wrong pin there.
test('a library that reads a settings file of the sketch sees each change of it, also when the file is gone', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'simulator-library-')), lamp = join(folder, 'Small_Lamp'), had = process.env.ARDUINO_LIBRARIES;
  t.after(() => { if (had === undefined) delete process.env.ARDUINO_LIBRARIES; else process.env.ARDUINO_LIBRARIES = had; rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });
  mkdirSync(lamp); writeFileSync(join(lamp, 'library.properties'), 'name=Small Lamp\nversion=1.0.0\n'); writeFileSync(join(lamp, 'Small_Lamp.h'), 'int lampPin();\n');
  writeFileSync(join(lamp, 'Small_Lamp.cpp'), '#include "Small_Lamp.h"\n#if __has_include(<lamp_setup.h>)\n#include <lamp_setup.h>\n#else\n#define LAMP_PIN 1\n#endif\nint lampPin() { return LAMP_PIN; }\n');
  process.env.ARDUINO_LIBRARIES = folder;
  const b = board('t-settings'), sketch = '#include <Small_Lamp.h>\nvoid setup() { Serial.begin(115200); Serial.printf("pin %d\\n", lampPin()); }\nvoid loop() { delay(10); }\n';
  for (const pin of [4, 5, 0, 4]) {   // 0: the sketch has no such file
    b.all.log = '';
    const r = await b.run({ 'sketch.ino': sketch, ...(pin ? { 'lamp_setup.h': `#define LAMP_PIN ${pin}\n` } : {}) });
    assert.ok(r.ok, JSON.stringify(r.errors));
    await b.until(() => /pin \d/.test(b.all.log)); assert.match(b.all.log, new RegExp(`pin ${pin || 1}\\b`));
  }
});

test('questions about one character answer as in the Arduino reference', async () => {
  const b = board('t-characters');
  await b.run(`void setup() {
  Serial.begin(115200);
  Serial.printf("digit %d%d letter %d%d both %d%d\\n", isDigit('7'), isDigit('x'), isAlpha('x'), isAlpha('7'), isAlphaNumeric('7'), isAlphaNumeric('-'));
  Serial.printf("space %d%d white %d%d%d hex %d%d ascii %d%d\\n", isSpace('\\n'), isSpace('x'), isWhitespace(' '), isWhitespace('\\t'), isWhitespace('\\n'), isHexadecimalDigit('f'), isHexadecimalDigit('g'), isAscii('x'), isAscii(200));
  Serial.printf("partition %d\\n", esp_partition_find_first(ESP_PARTITION_TYPE_APP, ESP_PARTITION_SUBTYPE_APP_OTA_0, NULL) != nullptr);
}
void loop() {}
`);
  await b.until(() => b.all.log.includes('partition 1'));
  assert.match(b.all.log, /digit 10 letter 10 both 10/);
  assert.match(b.all.log, /space 10 white 110 hex 10 ascii 10/);
});

test('a missing loop() is explained', async () => {
  const b = board('t-loop'), r = await b.run('void setup() {}\n');
  b.s.close();
  assert.match(r.errors[0].text, /loop\(\) is missing/);
});

test('a crash restarts the board, and endless crashes stop it', async () => {
  const b = board('t-crash');
  await b.run('int *nothing = nullptr;\nvoid setup() { Serial.begin(115200); Serial.printf("reason %d\\n", esp_reset_reason()); delay(20); *nothing = 1; }\nvoid loop() {}\n');
  await b.until(() => b.all.log.includes('reason 4'));
  await b.until(() => b.s.status === 'stopped');
  b.s.close();
  assert.match(b.s.hints.join(), /memory that it does not own/);
  assert.match(b.s.hints.join(), /again and again/);
});

test('delay() waits as long as it says', async () => {
  const b = board('t-delay');
  await b.run(`void setup() {
  Serial.begin(115200);
  unsigned long waited[25];
  for (int i = 0; i < 25; i++) { unsigned long t = micros(); delay(20); waited[i] = micros() - t; }
  for (int i = 0; i < 25; i++) Serial.printf("%lu ", waited[i]);
  Serial.println("done");
}
void loop() {}
`);
  await b.until(() => b.all.log.includes('done'));
  const waited = b.all.log.match(/^(\d+ )+done/m)[0].split(' ').slice(0, 25).map(Number).sort((x, y) => x - y);
  // A quarter of them must be right, because a busy computer makes some longer. macOS saves energy and made all of them longer: 28 or even 170 ms.
  assert.ok(waited[0] >= 20000 && waited[6] < 25000, `microseconds: ${waited}`);
});

test('a Ticker works while the sketch waits', async () => {
  const b = board('t-ticker');
  await b.run(`#include <Ticker.h>
Ticker beat, stop;
volatile int n = 0;
void off() { beat.detach(); }
void add(int x) { n = n + x; }
void setup() {
  Serial.begin(115200);
  beat.attach_ms(20, add, 2);
  stop.once(0.5, off);
  Serial.println(stop.active() && beat.active() ? "both run" : "wrong");
  delay(1200);
  Serial.printf("%d beats, %d\\n", n / 2, stop.active() || beat.active());
}
void loop() {}
`);
  await b.until(() => b.all.log.includes('beats'));
  assert.match(b.all.log, /both run/);
  const [, beats, still] = /(\d+) beats, (\d)/.exec(b.all.log);
  assert.ok(beats >= 15 && beats <= 45, `${beats} beats`);   // 25 on a free computer, 60 if nothing stopped it. A busy computer stops it late
  assert.equal(still, '0');
});

test('a sketch copied from Arduino Cloud needs no include line for its keys', async () => {
  const file = join(home, 'secrets', 't-names.h');
  writeFileSync(file, '#define SECRET_SSID "Simulator-WiFi"\n');
  try {
    const b = board('t-names'), sketch = '#include "thingProperties.h"\nvoid setup() { Serial.begin(115200); Serial.println(SSID); }\nvoid loop() {}\n';
    await b.run({ 'sketch.ino': sketch, 'thingProperties.h': 'const char SSID[] = SECRET_SSID;\n' });
    await b.until(() => b.all.log.includes('Simulator-WiFi'));
    const wrong = await b.run({ 'sketch.ino': sketch, 'thingProperties.h': 'const char SSID[] = SECRET_SSID;\nconst char PASS[] = SECRET_PASS;\n' });
    assert.equal(wrong.ok, false);
    assert.match(wrong.errors[0].text, /^SECRET_PASS is missing in the file secrets.t-names\.h\. Add this line there: #define SECRET_PASS "your value"$/);
    assert.deepEqual([wrong.errors[0].file, wrong.errors[0].line], ['thingProperties.h', 2]);
  } finally { rmSync(file); }
});

test('keys are never shown', async () => {
  const file = join(home, 'secrets', 't-keys.h');
  assert.ok(!existsSync(file));
  writeFileSync(file, '#define SECRET_SSID "Simulator-WiFi"\n#define SECRET_DEVICE_KEY "invented-key-for-this-test"\n');
  const b = board('t-keys');
  try {
    await b.run('#include "arduino_secrets.h"\nvoid setup() { Serial.begin(115200); Serial.println(SECRET_DEVICE_KEY); for (const char *c = SECRET_DEVICE_KEY; *c; c++) { Serial.print(*c); delay(30); } Serial.println(); Serial.println(SECRET_SSID); Serial.println("inv"); }\nvoid loop() {}\n');
    await b.until(() => b.all.log.includes('inv\n'));
    assert.equal(b.all.log.match(/••••••••/g).length, 2);
    assert.match(b.all.log, /••••••••/);
    assert.ok(!JSON.stringify(b.all.events).includes('invented-key'));
    const wrong = await b.run('#include "arduino_secrets.h"\nint x = SECRET_DEVICE_KEY;\nvoid setup() {}\nvoid loop() {}\n');
    assert.equal(wrong.ok, false);
    assert.ok(!JSON.stringify([wrong, b.all.events]).includes('invented-key'));
  } finally { b.s.close(); rmSync(file); }
});

test('keys are hidden in every form that they can have in the file, and when they come in pieces', async () => {
  const file = join(home, 'secrets', 't-forms.h');
  assert.ok(!existsSync(file));
  writeFileSync(file, String.raw`// The network "usual" at home
#include "other.h"
#define SECRET_SSID "Simulator-WiFi"
#define SECRET_PASS forgot-the-quotes  // these are missing
#define SECRET_PORT 8883
#define SECRET_ALIAS SECRET_PASS
#define SECRET_TEXT "with \"quotes\" inside"
#define SECRET_TWO "first-half-" "second-half"
#define SECRET_OPEN "no-second-quote
const char certificate[] = R"PEM(-----BEGIN KEY-----
MIIEinvented
-----END KEY-----)PEM";
`);
  try {
    const s = await loadSecrets('t-forms');
    for (const key of ['forgot-the-quotes', 'with "quotes" inside', 'with \\"quotes\\" inside', 'first-half-second-half', 'no-second-quote', 'MIIEinvented']) {
      assert.equal(s.mask(`a ${key} b`), 'a •••••••• b');
      assert.equal(String(s.cover(Buffer.from(`a ${key} b`))), `a ${'*'.repeat(key.length)} b`);
      let shown = '';
      const hear = s.pieces(t => { shown += t; });
      for (const letter of `a ${key} b`) { hear(letter); assert.ok(/^a? ?•* ?b?$/.test(shown), shown); }
      assert.match(shown, /^a (•{8}){1,2} b$/);   // the two halves can also come out as two values
    }
    const open = 'usual other.h 8883 SECRET_PASS Simulator-WiFi';
    assert.equal(s.mask(open), open);
    assert.deepEqual(s.names, ['SECRET_SSID', 'SECRET_PASS', 'SECRET_PORT', 'SECRET_ALIAS', 'SECRET_TEXT', 'SECRET_TWO', 'SECRET_OPEN']);
    assert.match(s.page, /^#define SECRET_SSID +"Simulator-WiFi"$/m); assert.match(s.page, /^#define SECRET_PORT +•+$/m); assert.match(s.page, /^#define SECRET_PASS +•+$/m); assert.match(s.page, /^#define SECRET_TWO +"•+"$/m); assert.doesNotMatch(s.page, /forgot|quotes" i|half|second-quote/);

    // The board sends a key over Bluetooth Serial, letter by letter.
    const phone = new Phone({ number: 1, send() {}, mask: s.mask, cover: s.cover, pieces: s.pieces, changed() {} }), send = text => phone.line(`T ${Buffer.from(text).toString('hex')}`);
    phone.line(`C ${Buffer.from('board').toString('hex')} 0`); phone.do({ what: 'connect', kind: 'serial' }); phone.line('T');
    for (const letter of 'key forgot-the-quotes end') { send(letter); assert.doesNotMatch(phone.view.chat, /fo/); }
    assert.equal(phone.view.chat, 'key •••••••• end');
  } finally { rmSync(file); }
});

test('keys that contain other keys, in pieces of every size', async () => {
  const file = join(home, 'secrets', 't-pieces.h');
  assert.ok(!existsSync(file));
  writeFileSync(file, '#define SECRET_SSID "Mueller"\n#define SECRET_PASS "Mueller2019!"\n#define SECRET_KEY "abab"\n#define SECRET_TWO "xababab"\n#define SECRET_THREE "9!abc"\n');
  try {
    const s = await loadSecrets('t-pieces');
    for (const text of ['to Mueller with Mueller2019! now', 'xabababab xabab', 'Mueller2019!abc', 'Mueller2019 Muelle', 'ab ab aba xab', 'xababMueller201Mueller2019!']) for (let size = 1; size <= 9; size++) for (let first = 0; first < size; first++) {
      const cut = [text.slice(0, first)]; for (let at = first; at < text.length; at += size) cut.push(text.slice(at, at + size));
      let shown = ''; const hear = s.pieces(t => { shown += t; }); for (const piece of cut) hear(piece); hear('', true);
      assert.equal(shown, s.mask(text), JSON.stringify(cut));
      const stream = s.coverStream(), got = []; stream.on('data', d => got.push(d)); const end = new Promise(ok => stream.on('end', ok));
      for (const piece of cut) stream.write(Buffer.from(piece)); stream.end(); await end;
      assert.equal(String(Buffer.concat(got)), String(s.cover(Buffer.from(text))), JSON.stringify(cut));
    }
  } finally { rmSync(file); }
});
test('without its quotes, a key is also hidden in parts', async () => {
  const file = join(home, 'secrets', 't-parts.h');
  assert.ok(!existsSync(file));
  writeFileSync(file, '#define SECRET_SSID 2019Rain!Tree42\n#define SECRET_PASS hunter2\n#define SECRET_ON true\n#define SECRET_PIN 4711\n#define SECRET_CALL String("abcd")\n');
  try {
    const s = await loadSecrets('t-parts');
    for (const [text, shown] of [["'Tree42' was not declared", "'••••••••' was not declared"], ['invalid suffix "Rain" on integer constant', 'invalid suffix "••••••••" on integer constant'], ["operator\"\"Rain", 'operator""••••••••'], ["'hunter2' was not declared", "'••••••••' was not declared"],
      ["'Street42' and 'Rainbow', true, String, SECRET_PASS", "'Street42' and 'Rainbow', true, String, SECRET_PASS"]]) assert.equal(s.maskErrors(text), shown);
    assert.equal(s.mask('It is a Tree42 in the Rain'), 'It is a Tree42 in the Rain', 'in other texts these are usual words');
    assert.doesNotMatch(s.page, /2019|Rain|Tree|hunter|4711|abcd/);
  } finally { rmSync(file); }
});

test('EN starts one board, not two', async () => {
  const b = board('t-en'), started = [], sketch = 'void setup() { Serial.begin(115200); Serial.println("begins"); }\nvoid loop() { delay(10); }\n';
  let child = null;
  Object.defineProperty(b.s, 'child', { get: () => child, set: c => { child = c; if (c) started.push(c); } });
  const building = b.run(`// ${Date.now()}\n${sketch}`);
  await b.until(() => b.s.status === 'building');
  b.s.restart();   // somebody clicks while the compiler works
  assert.ok((await building).ok);
  await b.until(() => b.all.log.includes('begins'));
  assert.equal(started.length, 1);
  b.all.log = '';
  b.s.restart(); b.s.restart();
  await b.until(() => b.all.log.includes('begins'));
  assert.equal(started.length, 2);
  b.s.close();
});

test('two windows with the same project: in real hardware mode every board has a flash memory of its own', () => {
  const [a, b, c] = ['t-twin1', 't-twin2', 't-twin3'].map(id => { const { s } = board(id); s.project = 't-twins'; return s; }), start = (s, real) => { s.real = real; s.store = s.memory(); s.status = 'running'; return s.store; };
  assert.equal(start(a, false), 't-twins'); assert.equal(start(b, false), 't-twins');   // the usual way: one folder, as before
  assert.equal(start(c, true), 't-twins.2');
  a.status = b.status = 'stopped';
  assert.equal(start(c, true), 't-twins.2', 'it keeps what it has');
  assert.equal(start(a, true), 't-twins'); assert.equal(start(b, true), 't-twins.3');
  c.project = 'other';
  assert.equal(start(c, true), 'other');
});

test('two boards run at the same time and do not mix', async () => {
  const a = board('t-one'), b = board('t-two'), code = n => `void setup() { Serial.begin(115200); pinMode(4, OUTPUT); digitalWrite(4, ${n}); }\nvoid loop() { Serial.println("board ${n}"); delay(50); }\n`;
  await Promise.all([a.run(code(0)), b.run(code(1))]);
  await Promise.all([a.until(() => a.all.log.includes('board 0')), b.until(() => b.all.log.includes('board 1'))]);
  await sleep(100);
  assert.ok(!a.all.log.includes('board 1') && !b.all.log.includes('board 0'));
  assert.equal(a.s.circuit.board.levels.D4, 'low');
  assert.equal(b.s.circuit.board.levels.D4, 'high');
  a.s.close(); b.s.close();
});

test('two boards with Bluetooth LE: one finds the other, reads, listens and writes', async () => {
  const a = board('t-ble-server'), b = board('t-ble-client'), numbers = 'const BLEUUID SERVICE("8f1d0010-6a4b-4d0e-9f52-3c1b7a5e2d10"), COUNT("8f1d0011-6a4b-4d0e-9f52-3c1b7a5e2d10");\n';
  await a.run(`#include <BLE2902.h>
#include <BLEDevice.h>
#include <BLEServer.h>
${numbers}BLECharacteristic *count;
class Writes : public BLECharacteristicCallbacks { void onWrite(BLECharacteristic *c) override { Serial.printf("got %s\\n", c->getValue().c_str()); } };
void setup() {
  Serial.begin(115200);
  BLEDevice::init("Counter");
  BLEServer *server = BLEDevice::createServer();
  BLEService *service = server->createService(SERVICE);
  count = service->createCharacteristic(COUNT, BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_NOTIFY);
  count->addDescriptor(new BLE2902());
  count->setCallbacks(new Writes());
  count->setValue("n0");
  service->start();
  BLEDevice::getAdvertising()->addServiceUUID(SERVICE);
  BLEDevice::startAdvertising();
  Serial.println("ready");
}
void loop() { static int n = 0; delay(200); count->setValue(String("n") + ++n); count->notify(); }
`);
  await a.until(() => a.all.log.includes('ready'));
  await b.run(`#include <BLEDevice.h>
${numbers}void changed(BLERemoteCharacteristic *, uint8_t *data, size_t length, bool notify) { Serial.printf("heard %.*s %d\\n", (int)length, (char *)data, notify); }
void setup() {
  Serial.begin(115200);
  BLEDevice::init("");
  BLEScan *scan = BLEDevice::getScan();
  scan->setActiveScan(true);
  BLEScanResults *found = scan->start(2);
  for (int i = 0; i < found->getCount(); i++) {
    BLEAdvertisedDevice device = found->getDevice(i);
    if (!device.haveServiceUUID() || !device.isAdvertisingService(SERVICE)) continue;
    Serial.printf("found %s\\n", device.getName().c_str());
    BLEClient *client = BLEDevice::createClient();
    if (!client->connect(&device)) { Serial.println("no connection"); continue; }
    BLERemoteCharacteristic *count = client->getService(SERVICE)->getCharacteristic(COUNT);
    Serial.printf("read %s\\n", count->readValue().c_str());
    count->registerForNotify(changed);
    count->writeValue("hello");
  }
}
void loop() { delay(100); }
`);
  await b.until(() => /found Counter\nread n\d+\n[^]*heard n\d+ 1/.test(b.all.log), 15000);
  await a.until(() => a.all.log.includes('got hello'));
});

test('without internet at the router a connection fails after about seven seconds', async () => {
  const b = board('t-internet');
  b.s.router.internet = false;
  await b.run(`#include <WiFi.h>
WiFiClient c;
void setup() { Serial.begin(115200); WiFi.begin("Simulator-WiFi", "12345678"); while (WiFi.status() != WL_CONNECTED) delay(50); IPAddress a; int named = WiFi.hostByName("192.168.4.1", a); uint32_t t = millis(); int ok = c.connect("example.com", 80); Serial.printf("address %d open %d after %lu ms.\\n", named, ok, (unsigned long)(millis() - t)); }
void loop() {}`);
  await b.until(() => b.all.log.includes(' ms.'), 20000);
  const [, named, ok, ms] = b.all.log.match(/address (\d) open (\d) after (\d+) ms/);
  assert.equal(named, '1');   // an address with numbers needs no search
  assert.equal(ok, '0'); assert.ok(+ms >= 6900 && +ms < 9000, `after ${ms} ms`);
  b.s.close();
});

test('the page says why there is no Wi-Fi, although WiFi.status() is 6 each time, as on the board', async () => {
  const b = board('t-wifi-page'), seen = [];
  b.s.on('event', () => { if (seen.at(-1) !== b.s.wifi) seen.push(b.s.wifi); });
  await b.run(`#include <WiFi.h>
void look(const char *name, const char *password, int ms) { WiFi.begin(name, password); int sixes = 0; for (uint32_t t = millis(); millis() - t < (uint32_t)ms; delay(5)) sixes += WiFi.status() == 6; Serial.printf("%s\\n", sixes > ms / 10 ? "six" : "other"); }
void setup() { Serial.begin(115200); look("no-such-name", "12345678", 2700); look("Simulator-WiFi", "wrong-password", 700); look("Simulator-WiFi", "12345678", 1600); WiFi.disconnect(true); Serial.println("end"); }
void loop() { delay(10); }`);
  await b.until(() => b.all.log.includes('end') && seen.at(-1) === 'off', 20000);
  assert.deepEqual(b.all.log.match(/six|other/g), ['six', 'six', 'other']);
  assert.deepEqual(seen.slice(seen.indexOf('connecting')), ['connecting', 'network not found', 'connecting', 'wrong password', 'connecting', 'connected', 'off']);
  b.s.close();
});

test('a server that never answers: the sketch goes on after its limit, with a hint', async t => {
  const silent = net.createServer(s => s.on('error', () => {})); await new Promise(r => silent.listen(0, '127.0.0.1', r)); t.after(() => silent.close());
  const b = board('t-silent');
  await b.run(`#include <WiFi.h>
#include <WiFiClientSecure.h>
WiFiClientSecure c;
void setup() { Serial.begin(115200); WiFi.begin("Simulator-WiFi", "12345678"); while (WiFi.status() != WL_CONNECTED) delay(50); c.setInsecure(); c.setHandshakeTimeout(1); uint32_t t = millis(); int ok = c.connect("127.0.0.1", ${silent.address().port}); Serial.printf("open %d after %lu ms.\\n", ok, (unsigned long)(millis() - t)); }
void loop() {}`);
  await b.until(() => b.all.log.includes(' ms.'));
  const [, ok, ms] = b.all.log.match(/open (\d) after (\d+) ms/);
  assert.equal(ok, '0'); assert.ok(+ms >= 950 && +ms < 5000, `after ${ms} ms`);
  await b.until(() => b.s.hints.some(h => h.includes('no answer from the server')));   // hints come over TCP: the text can be read before them
});

test("Arduino's own Wi-Fi library connects, and connects again after a break", async t => {
  const b = board('t-handler'), r = await b.run(`#include <WiFi.h>
#include <Arduino_ConnectionHandler.h>
WiFiConnectionHandler net("Simulator-WiFi", "12345678");
void setup() {
  Serial.begin(115200);
  net.addCallback(NetworkConnectionEvent::CONNECTED, []() { Serial.println("up"); });
  net.addCallback(NetworkConnectionEvent::DISCONNECTED, []() { Serial.println("down"); });
}
void loop() { net.check(); }`);
  if (r.missingLibraries?.length) { b.s.close(); return t.skip(`library missing: ${r.missingLibraries}`); }
  assert.ok(r.ok, JSON.stringify(r.errors));
  await b.until(() => b.all.log.includes('up'), 15000);
  b.s.setRouter({ on: false });
  await b.until(() => b.all.log.includes('down'), 15000);   // the library looks every 10 seconds
  b.s.setRouter({ on: true });
  await b.until(() => b.all.log.split('up').length === 3, 15000);
  b.s.close();
});

test('packets over UDP go out and come back', async () => {
  const echo = createSocket('udp4');
  echo.on('message', (m, from) => echo.send(`you said ${m}`, from.port, from.address));
  await new Promise(r => echo.bind(0, '127.0.0.1', r));
  const b = board('t-udp');
  await b.run(`#include <WiFi.h>
#include <WiFiUdp.h>
WiFiUDP udp;
void setup() {
  Serial.begin(115200);
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(50);
  udp.begin(2390);
  udp.beginPacket("127.0.0.1", ${echo.address().port});
  udp.print("hello");
  udp.endPacket();
}
void loop() { if (udp.parsePacket()) Serial.println(udp.readString() + " from " + udp.remoteIP().toString()); }`);
  await b.until(() => b.all.log.includes('you said hello from 127.0.0.1'));
  b.s.close(); echo.close();
});

test('a question for the time gets the clock of this computer, also where the network blocks time servers', async () => {
  const b = board('t-time');
  await b.run(`#include <WiFi.h>
#include <WiFiUdp.h>
WiFiUDP udp;
void setup() {
  Serial.begin(115200);
  WiFi.begin("Simulator-WiFi", "12345678");
  while (WiFi.status() != WL_CONNECTED) delay(50);
  udp.begin(2390);
  uint8_t question[48] = { 0b11100011 };
  udp.beginPacket(IPAddress(192, 0, 2, 1), 123);   // this address never answers
  udp.write(question, 48);
  udp.endPacket();
}
void loop() {
  if (udp.parsePacket() != 48) return;
  uint8_t a[48];
  udp.read(a, 48);
  uint32_t seconds = (uint32_t)a[40] << 24 | (uint32_t)a[41] << 16 | (uint32_t)a[42] << 8 | a[43];
  Serial.printf("time %lu mode %d\\n", (unsigned long)(seconds - 2208988800UL), a[0] & 7);
}`);
  await b.until(() => /time \d+ mode 4\s/.test(b.all.log));
  assert.ok(Math.abs(+b.all.log.match(/time (\d+)/)[1] - Date.now() / 1000) < 5);
  b.s.close();
});

test('the interrupt watchdog: only for a sketch that really works too long without interrupts, not for one that a busy computer stops', async () => {
  const b = board('t-stuck');
  await b.run(`#include <thread>
void setup() {
  Serial.begin(115200);
  noInterrupts(); std::this_thread::sleep_for(std::chrono::milliseconds(2600)); interrupts();
  Serial.println("still here"); Serial.flush();
  noInterrupts(); while (true) {}
}
void loop() {}`);
  await b.until(() => b.all.log.includes('still here')); assert.doesNotMatch(b.all.log, /Interrupt watchdog/);
  await b.until(() => b.all.log.includes('restart by the interrupt watchdog'));
  b.s.close();
});

test('an interrupt runs its function, and small number functions work', async () => {
  const b = board('t-interrupt');
  b.s.setCircuit({ parts: [{ id: 'board', type: 'board', x: 0, y: 0 }, { id: 'b1', type: 'button', x: 400, y: 0 }], wires: [{ from: 'b1.1a', to: 'board.D4' }, { from: 'b1.2a', to: 'board.GND.2' }] });
  await b.run(`volatile int presses = 0;
void IRAM_ATTR pressed() { presses = presses + 1; }
void setup() {
  Serial.begin(115200);
  pinMode(4, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(4), pressed, FALLING);
  char a[40], b[40], c[40];
  Serial.printf("%s %s %s ready\\n", itoa(-42, a, 10), utoa(255, b, 16), dtostrf(3.14159, 7, 2, c));
}
void loop() { static int last = 0; if (presses != last) { last = presses; Serial.printf("pressed %d\\n", last); } delay(5); }`);
  await b.until(() => b.all.log.includes('-42 ff    3.14 ready'));
  b.s.setInput('b1', 'pressed', true);
  await b.until(() => b.all.log.includes('pressed 1'));
  b.s.close();
});

test('a program that the computer refuses to start is explained, and the board can start again', async () => {
  const b = board('t-refused'), broken = join(cache, process.platform === 'win32' ? 't-refused.exe' : 't-refused');
  await b.run('void setup() { Serial.begin(115200); Serial.println("fine"); }\nvoid loop() { delay(10); }');
  await b.until(() => b.all.log.includes('fine'));
  const good = b.s.programs[b.s.boot];
  try {
    // The first one throws at once, the second one reports an error later. Linux gives a broken file to its shell instead of refusing it, so there is only the second one.
    for (const mode of process.platform === 'linux' ? [0o644] : [0o755, 0o644]) {
      rmSync(broken, { force: true }); writeFileSync(broken, '\x01\x02 no program', { mode });
      b.s.programs[b.s.boot] = { binary: broken }; b.s.hints = []; b.all.events.length = 0;
      await b.s.restart();
      await b.until(() => b.s.hints.some(h => h.includes('The computer did not start the sketch')));
      assert.equal(b.all.events.filter(e => e.type === 'status').at(-1).status, 'error');
    }
  } finally { rmSync(broken, { force: true }); }
  b.s.programs[b.s.boot] = good; b.all.log = '';
  await b.s.restart();
  await b.until(() => b.all.log.includes('fine'));
  b.s.close();
});

test('a pin that switches very fast gives a weaker, steady light, and a short flash is seen', async () => {
  const b = board('t-fast'), pictures = () => b.all.events.filter(e => e.type === 'state').map(e => ({ light: view(e, 'led').light, onBoard: view(e, 'board').led, pin: e.levels.D2, tone: view(e, 'buzzer').hz }));
  const last = {}, view = (e, id) => (e.seen ??= Object.assign(last, Object.fromEntries(Object.entries(e.parts).map(([k, p]) => [k, p.view]))) && { ...last })[id];   // an event has only the parts that changed
  const next = async (letter, wait = 200) => { b.s.serialIn(letter); await sleep(wait); pictures(); b.all.events.length = 0; await b.until(() => pictures().length >= 11); return pictures(); };
  b.s.setCircuit({ parts: [{ id: 'board', type: 'board', x: 0, y: 0 }, { id: 'r', type: 'resistor', x: 300, y: 200 }, { id: 'led', type: 'led', x: 300, y: 0 }, { id: 'buzzer', type: 'buzzer', x: 500, y: 0, props: { kind: 'passive' } }],
    wires: [{ from: 'board.D2', to: 'r.a' }, { from: 'r.b', to: 'led.anode' }, { from: 'led.cathode', to: 'board.GND.2' }, { from: 'buzzer.plus', to: 'board.D4' }, { from: 'buzzer.minus', to: 'board.GND.2' }] });
  await b.run(`void setup() { Serial.begin(115200); pinMode(4, OUTPUT); pinMode(2, OUTPUT); digitalWrite(2, HIGH); Serial.println("ready"); }
void loop() {
  static char what = ' ';
  if (Serial.available()) what = Serial.read();
  if (what == 'n') { digitalWrite(2, HIGH); digitalWrite(2, LOW); }
  if (what == 'q') { digitalWrite(2, HIGH); digitalWrite(4, HIGH); delayMicroseconds(500); digitalWrite(2, LOW); digitalWrite(4, LOW); delayMicroseconds(1500); }
  if (what == 'f') { digitalWrite(2, HIGH); delay(5); digitalWrite(2, LOW); delay(150); }
  if (what == 'h') { digitalWrite(2, LOW); digitalWrite(2, HIGH); delay(60000); }
}`);
  await b.until(() => b.all.log.includes('ready') && pictures().at(-1)?.pin === 'high');
  const full = pictures().at(-1).light;
  assert.ok(full > 0.5);
  const weak = await next('n'), right = weak.filter(p => p.light > 0.05 && p.light < full && p.onBoard > 0.05 && p.pin === 'pwm');
  assert.ok(right.length >= weak.length * 0.7, `no delay: ${JSON.stringify(weak)}`);   // not all, because a busy computer stops the sketch for a moment
  // HIGH for a quarter of the time: half as bright for the eye, and a tone of 500 Hz. A busy computer interrupts the sketch, so only the middle value counts.
  const quarter = await next('q'), middle = key => quarter.map(p => p[key]).sort((x, y) => x - y)[quarter.length >> 1];
  assert.ok(Math.abs(middle('light') / full - 0.5) < 0.15, `a quarter: ${quarter.map(p => p.light)}, full light ${full}`);
  assert.ok(middle('tone') > 250 && middle('tone') < 520, `tone ${quarter.map(p => p.tone)}`);
  const flash = await next('f');
  assert.ok(flash.some(p => p.light > 0.05) && flash.some(p => p.light === 0), `flash ${flash.map(p => p.light)}`);
  b.s.serialIn('h');                 // the last level stays, also after many changes
  await b.until(() => pictures().at(-1)?.pin === 'high' && pictures().at(-1).light === full);
  await sleep(150);
  assert.equal(pictures().at(-1).light, full);
  b.s.close();
});

test('a short flash is seen, also when its end is here before the picture', async () => {
  const b = board('t-flash'), lights = () => b.all.events.filter(e => e.type === 'state' && e.parts.led).map(e => e.parts.led.view.light);
  b.s.setCircuit({ parts: [{ id: 'board', type: 'board', x: 0, y: 0 }, { id: 'r', type: 'resistor', x: 300, y: 200 }, { id: 'led', type: 'led', x: 300, y: 0 }],
    wires: [{ from: 'board.D2', to: 'r.a' }, { from: 'r.b', to: 'led.anode' }, { from: 'led.cathode', to: 'board.GND.2' }] });
  await b.until(() => lights().at(-1) === 0);
  b.s.fromSketch('M 2 3 0');
  for (let i = 1; i <= 3; i++) {
    for (const line of ['W 2 1', 'W 2 0', 'F 2 0.1600 0.0', 'F 2']) b.s.fromSketch(line);   // the lines of one flash arrive together, as on a busy computer
    await b.until(() => lights().filter(l => l > 0.3 && l < 0.6).length === i && lights().at(-1) === 0);
  }
  b.s.fromSketch('F 2 0.5000 100.0'); await b.until(() => lights().at(-1) > 0.6);
  b.s.fromSketch('F 2'); await b.until(() => lights().at(-1) === 0);   // seen before: it ends at once
});

test('a rotary knob is counted right, also when the computer is busy', async () => {
  const b = board('t-late-knob'), send = b.s.toSketch, late = [];
  b.s.setCircuit({ parts: [{ id: 'board', type: 'board', x: 0, y: 0 }, { id: 'knob', type: 'encoder', x: 0, y: 200 }],
    wires: [['vcc', '3V3'], ['gnd', 'GND.1'], ['clk', 'D25'], ['dt', 'D33']].map(([a, z]) => ({ from: `knob.${a}`, to: `board.${z}` })) });
  await b.run(`volatile int count = 0, most = 0;
void changed() {   // counts only when the two pins change in the right order
  static int before = 3;
  static const int8_t steps[16] = {0, -1, 1, 0, 1, 0, 0, -1, -1, 0, 0, 1, 0, 1, -1, 0};
  int now = digitalRead(25) << 1 | digitalRead(33);
  count += steps[before << 2 | now];
  if (count > most) most = count;
  before = now;
}
void setup() {
  Serial.begin(115200);
  for (int pin : {25, 33}) { pinMode(pin, INPUT_PULLUP); attachInterrupt(pin, changed, CHANGE); }
  Serial.println("ready");
}
void loop() {
  static int told = 0;
  if (Serial.read() == 'x') { noInterrupts(); delayMicroseconds(120000); interrupts(); }
  delay(20);
  if (count != told) { told = count; Serial.printf("count %d, most %d.\\n", told, most); }
}`);
  await b.until(() => b.all.log.includes('ready'));
  b.s.toSketch = line => { if (line.startsWith('I ')) late.push(line); else send.call(b.s, line); };
  for (const turn of [1, 2, 3, 2]) { b.s.setInput('knob', 'turn', turn); await sleep(30); }   // on a busy computer the program reads nothing now ...
  for (const line of late) { send.call(b.s, line); await sleep(7); }                           // ... and then one line after the other
  await b.until(() => b.all.log.trim().endsWith('count 8, most 12.'));
  b.s.toSketch = send;
  b.s.serialIn('x'); await sleep(30);                                                          // the interrupts come late, after the next turns
  for (const turn of [3, 4]) { b.s.setInput('knob', 'turn', turn); await sleep(35); }
  await b.until(() => b.all.log.trim().endsWith('count 16, most 16.'));
});

test('a restart by the sketch works while a pin switches fast', async () => {
  const b = board('t-restart');
  await b.run('void setup() { Serial.begin(115200); pinMode(2, OUTPUT); Serial.printf("reason %d\\n", esp_reset_reason()); }\nvoid loop() { digitalWrite(2, HIGH); digitalWrite(2, LOW); if (millis() > 150) ESP.restart(); }');
  await b.until(() => (b.all.log.match(/reason 3/g) || []).length >= 3);
  assert.equal(b.s.hints.length, 0);
});

test('at the wrong speed the board receives nonsense, and answers', async () => {
  const b = board('t-nonsense');
  await b.run(`void setup() { Serial.begin(115200); Serial.println("ready"); }
void loop() { if (Serial.available()) { String s = Serial.readStringUntil('\\n'); delay(500); Serial.println(s == "off" ? "good" : "nonsense"); } }`);
  await b.until(() => b.all.log.includes('ready'));
  b.s.setBaud(9600); b.s.serialIn('off\n'); await sleep(300); b.s.setBaud(115200);   // the answer comes later, so it can be read
  await b.until(() => b.all.log.includes('nonsense'));
  b.s.serialIn('off\n'); await b.until(() => b.all.log.includes('good'));
});

test('the hint about a wrong speed disappears when both speeds are the same', async () => {
  const b = board('t-speed'), last = () => b.all.events.filter(e => e.type === 'hint' || e.type === 'hintOver').at(-1);
  b.s.setBaud(9600);
  await b.run('void setup() { Serial.begin(115200); }\nvoid loop() { delay(10); }');
  await b.until(() => last()?.type === 'hint' && last().text.includes('sends with 115200 baud, but the Serial Monitor listens with 9600'));
  const { text } = last();
  b.s.setBaud(115200);
  assert.deepEqual([last().type, last().text, b.s.hints], ['hintOver', text, []]);
  b.s.setBaud(9600);
  assert.deepEqual([last().type, b.s.hints], ['hint', [text]]);
  await b.s.restart();
  await b.until(() => b.s.sketchBaud === 115200);
  assert.deepEqual(b.s.hints, [text], 'after a restart the speeds are still different');
  b.s.setBaud(115200);
  assert.deepEqual(b.s.hints, []);
  b.s.close();
});

test('text from printf() appears at once and in the right order', async () => {
  const b = board('t-printf');
  await b.run('void setup() { Serial.begin(115200); Serial.println("one"); printf("two %d\\n", 2); Serial.println("three"); }\nvoid loop() { delay(10); }');
  await b.until(() => b.all.log.includes('one\ntwo 2\nthree') || b.all.log.includes('one\r\ntwo 2\nthree'));
  b.s.close();
});

test('two tasks can switch two pins at the same time, and no change gets lost', async () => {
  const b = board('t-two-tasks');
  await b.run(`volatile bool over = false; volatile uint32_t wrong[2], rounds[2];
    void work(void *what) {
      int n = (int)(intptr_t)what, pin = n ? 19 : 18;
      for (uint32_t i = 0; !over; i++) {
        digitalWrite(pin, i & 1);
        if (digitalRead(pin) != (int)(i & 1) || ((*portOutputRegister(digitalPinToPort(pin)) >> pin) & 1) != (i & 1)) wrong[n]++;
        rounds[n]++;
      }
      vTaskDelete(NULL);
    }
    void setup() {
      Serial.begin(115200); pinMode(18, OUTPUT); pinMode(19, OUTPUT);
      xTaskCreatePinnedToCore(work, "one", 4096, (void *)0, 1, NULL, 0); xTaskCreatePinnedToCore(work, "two", 4096, (void *)1, 1, NULL, 1);
      delay(1000); over = true; delay(100);
      Serial.printf("both worked: %d, wrong: %d.\\n", rounds[0] > 1000 && rounds[1] > 1000, (int)(wrong[0] + wrong[1]));
    }
    void loop() { delay(1000); }`);
  await b.until(() => b.all.log.includes('wrong:'));
  assert.match(b.all.log, /both worked: 1, wrong: 0\./);
});

test('digitalWrite() without pinMode() gives a hint, but not when pinMode() follows', async () => {
  const b = board('t-no-mode');
  await b.run('void setup() { Serial.begin(115200); digitalWrite(18, HIGH); pinMode(18, OUTPUT); digitalWrite(19, HIGH); pinMode(22, OUTPUT); pinMode(22, INPUT); digitalWrite(22, HIGH); pinMode(21, INPUT); digitalWrite(21, HIGH); delay(1200); Serial.println("ready"); }\nvoid loop() { digitalWrite(19, LOW); delay(50); }');
  await b.until(() => b.all.log.includes('ready'));
  assert.deepEqual(b.s.hints, ['digitalWrite on GPIO 19 has no effect. Call pinMode(19, OUTPUT) first.',
    'digitalWrite on GPIO 21 has no effect, because the pin is an input. For the pull-up resistor use pinMode(21, INPUT_PULLUP).']);
});

test('a computer that stands still between digitalWrite() and pinMode() gives no hint', async () => {
  if (process.platform === 'win32') return;   // there a program cannot be stopped for a moment in this way
  const b = board('t-standstill');
  await b.run('void setup() { Serial.begin(115200); digitalWrite(18, HIGH); Serial.println("now"); delay(900); pinMode(18, OUTPUT); digitalWrite(19, HIGH); delay(1200); Serial.println("ready"); }\nvoid loop() { delay(50); }');
  await b.until(() => b.all.log.includes('now'));
  b.s.child.kill('SIGSTOP'); await sleep(700); b.s.child.kill('SIGCONT');
  await b.until(() => b.all.log.includes('ready'));
  assert.deepEqual(b.s.hints, ['digitalWrite on GPIO 19 has no effect. Call pinMode(19, OUTPUT) first.']);   // the real mistake still gets its hint
});

test('a key that is held down stays down, also when the computer stands still', async () => {
  if (process.platform === 'win32') return;   // there a program cannot be stopped for a moment in this way
  const b = board('t-held');
  b.s.setCircuit({ parts: [{ id: 'board', type: 'board', x: 0, y: 0 }, { id: 'keys', type: 'keypad', x: 0, y: 200 }], wires: [['r1', 'D13'], ['c1', 'D26']].map(([a, z]) => ({ from: `keys.${a}`, to: `board.${z}` })) });
  const r = await b.run(`volatile int looks = 0, lost = 0;
    void setup() { Serial.begin(115200); pinMode(13, INPUT_PULLUP); pinMode(26, OUTPUT); Serial.println("ready"); }
    void loop() {
      digitalWrite(26, LOW); int down = digitalRead(13); digitalWrite(26, HIGH); int up = digitalRead(13);
      if (Serial.available()) { if (Serial.read() == 'a') looks = lost = 0; else Serial.printf("looks %d, lost %d.\\n", looks, lost); }
      looks++; if (down != LOW || up != HIGH) lost++;
    }`);
  assert.ok(r.ok, JSON.stringify(r.errors));
  await b.until(() => b.all.log.includes('ready'));
  b.s.setInput('keys', 'key', '1'); await sleep(200); b.s.serialIn('a'); await sleep(100);
  for (let i = 0; i < 12; i++) { b.s.child.kill('SIGSTOP'); await sleep(230); b.s.child.kill('SIGCONT'); await sleep(20 + i); }
  b.s.serialIn('b'); await b.until(() => b.all.log.includes('looks '));
  const [, looks, lost] = /looks (\d+), lost (\d+)/.exec(b.all.log);
  assert.ok(looks > 12, `only ${looks} looks`);   // a busy computer makes fewer
  assert.equal(+lost, 0);
});

test('an object that reads its button before setup() sees the pull-up resistor', async () => {
  const b = board('t-before');
  await b.run(`struct Button { int first; Button(int pin) { pinMode(pin, INPUT_PULLUP); first = digitalRead(pin); } } button(18);
    void setup() { Serial.begin(115200); Serial.printf("first %d.\\n", button.first); }
    void loop() { delay(100); }`);
  await b.until(() => b.all.log.includes('first '));
  assert.match(b.all.log, /first 1\./);
  assert.deepEqual(b.s.hints, []);
});

test('an interrupt sees the time of its pulse, also when the computer stops it for a moment', async () => {
  const b = board('t-late-look');
  b.s.setCircuit({ parts: [{ id: 'board', type: 'board', x: 0, y: 0 }, { id: 'ir', type: 'infrared', x: 0, y: 200 }], wires: [['vcc', '3V3'], ['gnd', 'GND.1'], ['out', 'D15']].map(([a, z]) => ({ from: `ir.${a}`, to: `board.${z}` })) });
  const r = await b.run(`#include <thread>
volatile uint32_t at[40]; volatile int many = 0, high = 0; volatile bool pauses = false;
void IRAM_ATTR flash() {
  if (pauses) { delayMicroseconds(700); if (digitalRead(15)) high++; many++; return; }                 // the flash is over after 560 us
  if (many % 4 == 1) std::this_thread::sleep_for(std::chrono::milliseconds(2));                      // as if the computer did something else
  uint32_t now = micros();
  if (many < 40) at[many++] = now;
}
void setup() { Serial.begin(115200); pinMode(15, INPUT); attachInterrupt(digitalPinToInterrupt(15), flash, FALLING); Serial.println("ready"); }
void loop() {
  if (many < 34) return;
  delay(20);
  if (pauses) Serial.printf("high %d;\\n", high);
  else { uint32_t worst = 0; for (int i = 1; i < 34; i++) { uint32_t gap = at[i] - at[i - 1], off = 100000; for (uint32_t good : {1120u, 2250u, 13500u}) off = min(off, gap > good ? gap - good : good - gap); worst = max(worst, off); } Serial.printf("worst %u;\\n", (unsigned)worst); }
  pauses = true; many = 0;
}`);
  assert.ok(r.ok, JSON.stringify(r.errors));
  await b.until(() => b.all.log.includes('ready') && b.s.circuit.byId.get('ir').mem.on);
  const press = async (key, answer) => { b.s.setInput('ir', 'key', key); await sleep(60); b.s.setInput('ir', 'key', ''); await b.until(() => answer.test(b.all.log)); await sleep(130); return +answer.exec(b.all.log)[1]; };
  const worst = await press('1', /worst (\d+);/), high = await press('2', /high (\d+);/);
  assert.ok(worst < 100, `a flash is wrong by ${worst} us`);
  assert.ok(high >= 28 && high <= 33, `${high} of 34 flashes were over after the pause`);   // only the long first one is not. A busy computer may wait too long
});
test('an object that sets its pin before setup() can switch it later', async () => {
  // Many libraries call pinMode() at this moment, for example for a display. That message must not get lost, on no system.
  const b = board('t-early');
  await b.run(`struct Lamp { int pin; Lamp(int p) : pin(p) { pinMode(p, OUTPUT); } void on() { digitalWrite(pin, HIGH); } } lamp(2);
    void setup() { Serial.begin(115200); pinMode(2, OUTPUT); lamp.on(); Serial.println("on"); }
    void loop() { delay(100); }`);
  await b.until(() => b.all.log.includes('on') && b.s.circuit.board.levels?.D2 === 'high');
  assert.deepEqual(b.s.hints, []);
});

test('the BOOT button pulls GPIO 0 to LOW', async () => {
  const b = board('t-boot');
  b.s.setCircuit({ title: 'boot', parts: [{ id: 'board', type: 'board', x: 0, y: 0 }], wires: [] });
  await b.run('void setup() { Serial.begin(115200); pinMode(0, INPUT_PULLUP); }\nvoid loop() { static int last = -1; int now = digitalRead(0); if (now != last) Serial.println(now ? "free" : "pressed"); last = now; delay(10); }');
  await b.until(() => b.all.log.includes('free'));
  b.s.setInput('board', 'boot', true);
  await b.until(() => b.all.log.includes('pressed'));
  b.s.setInput('board', 'boot', false);
  await b.until(() => b.all.log.endsWith('free\n') || b.all.log.endsWith('free\r\n'));
});

test('old code from the internet gets an explanation', async () => {
  const b = board('t-old'), r = await b.run('#include <WiFi.h>\nvoid ready(WiFiEvent_t e) {}\nvoid setup() {\n  ledcSetup(0, 5000, 8);\n  ledcAttachPin(2, 0);\n  WiFi.onEvent(ready, SYSTEM_EVENT_STA_GOT_IP);\n}\nvoid loop() {}\n');
  assert.equal(r.ok, false);
  const all = r.errors.map(e => e.text).join('\n');
  assert.match(r.errors[0].text, /ledcAttach\(pin, 5000, 8\)/);
  assert.equal(all.split('ledcAttach(pin').length, 2, 'only once');
  assert.match(all, /ARDUINO_EVENT_WIFI_STA_GOT_IP/);
  const other = await build({ 'sketch.ino': '#include <ESP8266WiFi.h>\nvoid setup() {}\nvoid loop() {}\n' }, b.s.dir);
  assert.match(other.errors[0].text, /For the ESP32 write #include <WiFi\.h>/);
  b.s.close();   // it deletes the folder
});

test('a pause in a test gives the sketch its time, also when the computer hangs for a moment', async () => {
  // Otherwise "let the key go" and "press the next key" can reach the sketch together, and it never sees the time between them.
  const b = new Board('pause', { name: 'pause', files: {}, circuit: { parts: [{ id: 'esp32', type: 'board', x: 0, y: 0 }], wires: [] } });
  open.push(b.s);
  const from = Date.now();
  setTimeout(() => { for (const end = Date.now() + 400; Date.now() < end;); }, 20);
  await b.sleep(250);
  assert.ok(Date.now() - from >= 550, `the pause was over after ${Date.now() - from} ms, 400 of them without any work`);
});

test('a pointer may become a number, as on the board, but other mistakes stay mistakes', async () => {
  const b = board('t-pointer');
  await b.run('void job(void *parameter) { int n = (int)parameter; Serial.printf("got %d\\n", n); vTaskDelete(NULL); }\nvoid setup() { Serial.begin(115200); xTaskCreate(job, "job", 2048, (void *)5, 1, NULL); }\nvoid loop() { delay(10); }');
  await b.until(() => b.all.log.includes('got 5'));
  for (const wrong of ['const char *a = "x"; char *b = a; b[0] = 0;', 'int n = "text"; Serial.println(n);', 'void *p = (void *)1; int *q = p; *q = 1;']) {
    const r = await b.run(`void setup() { ${wrong} }\nvoid loop() {}`);
    assert.equal(r.ok, false, wrong);
  }
  b.s.close();
});

test('a web server without handleClient() gives a hint when somebody opens the page', async () => {
  const b = board('t-no-client');
  await b.run('#include <WebServer.h>\n#include <WiFi.h>\nWebServer server(80);\nvoid setup() { Serial.begin(115200); WiFi.softAP("board"); server.on("/", []() { server.send(200, "text/plain", "hello"); }); server.begin(); Serial.println("ready"); }\nvoid loop() { delay(10); }');
  await b.until(() => b.all.log.includes('ready') && b.s.state().doors.length);
  const page = fetch(`http://127.0.0.1:${b.s.state().doors[0].address}/`, { signal: AbortSignal.timeout(6500) }).catch(e => e.name);
  await b.until(() => b.s.hints.some(h => h.includes('Does loop() call server.handleClient()')), 6000);
  b.s.close();
  await page;
});

test('the text of the sketch does not overtake the message about its speed', async () => {
  const b = board('t-late-speed'), real = b.s.fromSketch.bind(b.s);
  b.s.fromSketch = line => setTimeout(() => real(line), 20);   // the way of this message is slow, as on a busy computer
  b.s.setBaud(9600);
  await b.run('void setup() { Serial.begin(115200); Serial.println("Hello with the wrong speed"); }\nvoid loop() { delay(100); }');
  await b.until(() => b.all.log.replace(/---.*---/, '').trim().length > 5);
  assert.ok(!b.all.log.includes('Hello'), b.all.log);
  b.s.close();
});

test('three presses in a row are three presses, as from a hand', async () => {
  const sketch = `int count = 0, last = HIGH, steady = HIGH; unsigned long since = 0;
    void setup() { Serial.begin(115200); pinMode(18, INPUT_PULLUP); Serial.println("Ready"); }
    void loop() {   // a new level counts after 40 ms, as in most sketches with a button
      int now = digitalRead(18);
      if (now != last) { last = now; since = millis(); }
      if (now != steady && millis() - since > 40) { steady = now; if (now == LOW) Serial.printf("press %d.\\n", ++count); }
      delay(2);
    }`;
  const circuit = { parts: [{ id: 'board', type: 'board', x: 0, y: 0 }, { id: 'button1', type: 'button', x: 400, y: 0 }], wires: [{ from: 'board.D18', to: 'button1.1a' }, { from: 'button1.2a', to: 'board.GND.2' }] };
  const b = new Board('t-presses', { name: 't-presses', files: { 'sketch.ino': sketch }, circuit });
  open.push(b.s); await b.start();
  await runSteps([b], [{ wait: 'Ready' }, { press: 'button1.pressed' }, { press: 'button1.pressed' }, { press: 'button1.pressed' }, { wait: 'press 3.', within: 2000 }]);
});
