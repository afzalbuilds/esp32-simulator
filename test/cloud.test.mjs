// The complete ArduinoIoTCloud library with a stand-in for the server. Without the library these tests are skipped.
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { home } from '../server/build.mjs';
import { prepareSecrets } from '../server/secrets.mjs';
import { Session } from '../server/session.mjs';
import { Cloud } from './cloud.mjs';

await prepareSecrets();
const sleep = ms => new Promise(r => setTimeout(r, ms)), ends = [];
afterEach(() => { for (const end of ends.splice(0)) end(); });

const properties = (...list) => `#include <ArduinoIoTCloud.h>
#include <Arduino_ConnectionHandler.h>
const char SSID[] = SECRET_SSID;
const char PASS[] = SECRET_OPTIONAL_PASS;
${list.map(([type, name, , change]) => `${change ? `void ${change}();\n` : ''}${type} ${name};`).join('\n')}
void initProperties() {
  ArduinoCloud.setBoardId(SECRET_DEVICE_ID);
  ArduinoCloud.setSecretDeviceKey(SECRET_DEVICE_KEY);
${list.map(([, name, how, change]) => `  ArduinoCloud.addProperty(${name}, ${how}, ${change || 'NULL'});`).join('\n')}
}
WiFiConnectionHandler ArduinoIoTPreferredConnection(SSID, PASS);
`;
const begin = 'initProperties(); ArduinoCloud.begin(ArduinoIoTPreferredConnection); setDebugMessageLevel(2);';

async function board(t, cloud, name, files, device = '') {
  const s = new Session(name, name), b = { s, log: '' }, file = join(home, 'secrets', `${name}.h`);
  if (device) { writeFileSync(file, `#define SECRET_SSID "Simulator-WiFi"\n#define SECRET_OPTIONAL_PASS "12345678"\n#define SECRET_DEVICE_ID "${device}"\n#define SECRET_DEVICE_KEY "placeholder-not-a-real-key"\n`); }
  ends.push(() => { s.close(); if (device) rmSync(file, { force: true }); });
  s.on('event', e => { if (e.type === 'serial') b.log += e.text; });
  s.servers['iot.arduino.cc:8884'] = cloud.address;
  const built = await s.run(files);
  if (built.missingLibraries?.length) { t.skip(`library missing: ${built.missingLibraries.join(', ')}`); return null; }
  assert.ok(built.ok, JSON.stringify(built.errors));
  assert.deepEqual(built.warnings, []);
  b.until = async (ok, ms = 40000) => { for (const end = Date.now() + ms; !ok();) { if (Date.now() > end) throw new Error(`waited too long. Log: ${b.log.slice(-400)}`); await sleep(10); } };
  return b;
}
async function start(options) { const cloud = await new Cloud(options).start(); ends.push(() => cloud.stop()); return cloud; }

test('a wrong key: the server refuses, and the sketch says Error: 5', { timeout: 180000 }, async t => {
  const cloud = await start({ login: () => false });
  const b = await board(t, cloud, 't-refused', { 'sketch.ino': `#include "thingProperties.h"\nvoid setup() { Serial.begin(115200); ${begin} }\nvoid loop() { ArduinoCloud.update(); }\n`, 'thingProperties.h': properties(['int', 'n', 'READ, ON_CHANGE']) });
  if (b) await b.until(() => b.log.includes('could not connect to iot.arduino.cc:8884 Error: 5'));
});

test('after a break, the last value of the cloud comes back to the board', { timeout: 120000 }, async t => {
  const cloud = await start();
  const b = await board(t, cloud, 't-break', {
    'sketch.ino': `#include "thingProperties.h"\nvoid setup() { Serial.begin(115200); pinMode(18, OUTPUT); ${begin} }\nvoid loop() { ArduinoCloud.update(); static String s; while (Serial.available()) { if (Serial.read() == 'x') { lamp = !lamp; digitalWrite(18, lamp); } } }\nvoid onLampChange() { digitalWrite(18, lamp); Serial.println(lamp ? "cloud says ON" : "cloud says OFF"); }\n`,
    'thingProperties.h': properties(['bool', 'lamp', 'READWRITE, ON_CHANGE', 'onLampChange'])
  });
  if (!b) return;
  const pin = () => b.s.circuit.board.levels.D18;
  await b.until(() => b.log.includes('Connected to Arduino IoT Cloud'));
  await b.until(() => cloud.value('lamp') === false);
  cloud.set('lamp', true);
  await b.until(() => pin() === 'high');
  b.s.setRouter({ on: false });
  for (const c of cloud.boards) c.socket.destroy();
  await b.until(() => b.log.includes('Disconnected from Arduino IoT Cloud'));
  b.s.serialIn('x');                                     // switched off by hand, without internet
  await b.until(() => pin() === 'low');
  b.s.setRouter({ on: true });
  await b.until(() => cloud.logins === 2, 60000);
  await b.until(() => pin() === 'high');                 // the cloud wins. This surprises many people
});

test('two boards with linked variables', { timeout: 120000 }, async t => {
  const cloud = await start({ things: { one: 'thing-1', two: 'thing-2' }, links: ['motion'] });
  const code = extra => `#include "thingProperties.h"\nvoid setup() { Serial.begin(115200); ${begin} }\nvoid loop() { ArduinoCloud.update(); if (Serial.available()) { Serial.read(); motion = true; } }\n${extra}`;
  const [a, b] = await Promise.all([
    board(t, cloud, 't-link1', { 'sketch.ino': code(''), 'thingProperties.h': properties(['bool', 'motion', 'READ, ON_CHANGE']) }, 'one'),
    board(t, cloud, 't-link2', { 'sketch.ino': code('void onMotionChange() { Serial.println(motion ? "heard" : "quiet"); }\n'), 'thingProperties.h': properties(['bool', 'motion', 'READWRITE, ON_CHANGE', 'onMotionChange']) }, 'two')
  ]);
  if (!a || !b) return;
  await Promise.all([a, b].map(x => x.until(() => x.log.includes('Connected to Arduino IoT Cloud'))));
  await b.until(() => cloud.value('motion', 'thing-2') === false);
  a.s.serialIn('1');
  await b.until(() => b.log.includes('heard'));
});
