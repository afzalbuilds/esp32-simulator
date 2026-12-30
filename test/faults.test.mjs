// Things that go wrong on purpose: broken sensors, bad Wi-Fi, a weak battery. The tests use the same steps as test.json.
// "npm test -- --real" runs this file again with the real firmware: TEST_REAL=1.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { afterEach, test } from 'node:test';
import { prepareSecrets } from '../server/secrets.mjs';
import { badStep, Board, runSteps } from '../server/steps.mjs';

await prepareSecrets();
const open = [], real = !!process.env.TEST_REAL;
afterEach(() => { for (const b of open.splice(0)) b.s.close(); });
async function board(name, sketch, parts = [], wires = [], servers = {}) {
  const b = new Board(`t-fault-${name}`, { name: `t-fault-${name}`, files: { 'sketch.ino': sketch }, circuit: { parts, wires: wires.map(([from, to]) => ({ from, to })) } });
  open.push(b); b.s.real = real; b.patience = real ? Math.max(3, +process.env.SIM_CHIP_SLOWER || 1) : 1; b.s.servers = servers;
  await b.s.eraseFlash();
  await b.start();
  return Object.assign(b, { do: (...steps) => runSteps([b], steps) });
}
const refused = (b, step, why) => assert.rejects(b.do(step), why);

// Asks the sensors directly, without a library.
const senses = `#include <Wire.h>
RTC_NOINIT_ATTR int kept;
void setup() { Serial.begin(115200); Wire.begin(); pinMode(5, OUTPUT); digitalWrite(5, HIGH); Serial.printf("start %d\\n", esp_reset_reason()); }
void loop() {
  Wire.beginTransmission(0x23); Wire.write(0x10); bool there = Wire.endTransmission() == 0;
  Wire.requestFrom(0x23, 2); int light = Wire.read() << 8; light |= Wire.read();
  Serial.printf("light %d slider %d\\n", there ? light : -1, analogRead(34));
  delay(40);
}
`;
const parts = [{ id: 'sun', type: 'bh1750' }, { id: 'pot', type: 'potentiometer' }, { id: 'r1', type: 'resistor', props: { ohms: 220 } }, { id: 'led', type: 'led' }];
// The LED gets GND over the pin of the light sensor: a broken sensor must not take that away.
const wires = [['sun.vcc', 'board.3V3'], ['sun.gnd', 'board.GND.1'], ['sun.sda', 'board.D21'], ['sun.scl', 'board.D22'], ['pot.vcc', 'board.3V3'], ['pot.gnd', 'board.GND.1'], ['pot.sig', 'board.D34'], ['board.D5', 'r1.a'], ['r1.b', 'led.anode'], ['led.cathode', 'sun.gnd']];
const last = (b, word) => +[...b.log.matchAll(new RegExp(`${word} (-?\\d+)`, 'g'))].at(-1)?.[1];

test('a broken part gives no answer, and the rest of the circuit goes on', async () => {
  const b = await board('silent', senses, parts, wires);
  await b.do({ wait: 'light 1' }, { set: 'pot.value', to: 50 }, { part: 'led.light', above: 0.4 }, { break: 'sun' }, { wait: 'light -1' }, { part: 'led.light', above: 0.4 }, { pause: 200 });
  assert.equal(last(b, 'light'), -1);
  assert.deepEqual(b.s.state().faults, { sun: 'silent' });
  assert.deepEqual(b.s.hints, []);   // a broken part is no mistake in the wires
  b.s.setCircuit(b.project.circuit);   // somebody moves a part in the page: it stays broken
  await b.do({ pause: 150 }, { wait: 'light -1' }, { repair: 'sun' }, { wait: 'light 1' });
  await b.do({ break: 'led' }, { part: 'led.light', is: 0 }, { repair: 'all' }, { part: 'led.light', above: 0.4 });
  await b.do({ break: 'sun', for: 300 });
  assert.deepEqual(b.s.state().faults, {});
});

test('a loose contact comes and goes, a sensor gets stuck, and one gives numbers that jump', async () => {
  const b = await board('values', senses, parts, wires);
  await b.do({ wait: 'light' }, { set: 'pot.value', to: 50 }, { pause: 200 }, { break: 'sun', how: 'loose' }, { wait: 'light -1' }, { wait: 'light 1' }, { wait: 'light -1' }, { wait: 'light 1' }, { repair: 'sun' });
  const middle = last(b, 'slider');
  await b.do({ break: 'pot', how: 'stuck' }, { set: 'pot.value', to: 90 }, { pause: 300 });
  assert.ok(Math.abs(last(b, 'slider') - middle) < 30, `${last(b, 'slider')} is not ${middle}`);
  assert.equal(b.s.state().parts.pot.input.value, 90);   // the page still shows where the hand left the slider
  await b.do({ repair: 'pot' }, { pause: 200 });
  assert.ok(last(b, 'slider') > middle + 1000);
  await b.do({ set: 'pot.value', to: 50 }, { pause: 150 }, { break: 'pot', how: 'noisy', by: 20 });
  const from = b.end;
  await b.do({ pause: 900 });
  const seen = [...b.since(from).matchAll(/slider (\d+)/g)].map(m => +m[1]), wide = Math.max(...seen) - Math.min(...seen);
  assert.ok(wide > 300 && wide < 2200, `the values go over ${wide}`);
  await b.do({ repair: 'pot' }, { pause: 200 });
  assert.ok(Math.abs(last(b, 'slider') - middle) < 30);
});

test('a dip of the voltage restarts the board, and an empty battery gives less', async () => {
  const b = await board('power', `#include <Preferences.h>
RTC_NOINIT_ATTR int kept;
Preferences store;
void setup() {
  Serial.begin(115200); store.begin("t"); int n = store.getInt("n") + 1; store.putInt("n", n);
  Serial.printf("reason %d start %d kept %d\\n", esp_reset_reason(), n, kept == 4711); kept = 4711;
  pinMode(5, OUTPUT); digitalWrite(5, HIGH);
}
void loop() { Serial.printf("half %d\\n", analogReadMilliVolts(34)); delay(50); }`,
  [{ id: 'a', type: 'resistor', props: { ohms: 10000 } }, { id: 'b', type: 'resistor', props: { ohms: 10000 } }, { id: 'relay', type: 'relay', props: { active: 'HIGH' } }],
  [['board.3V3', 'a.a'], ['a.b', 'b.a'], ['b.b', 'board.GND.1'], ['a.b', 'board.D34'], ['relay.vcc', 'board.VIN'], ['relay.gnd', 'board.GND.1'], ['relay.in', 'board.D5']]);
  await b.do({ wait: 'reason 1 start 1 kept 0' }, { restart: true }, { wait: 'start 2' }, { wait: 'half 1' }, { part: 'relay.on', is: true }, { break: 'power' }, { wait: 'voltage was too low' }, { wait: `reason 9 start 3 kept ${real ? 1 : 0}` });   // the real chip keeps such a variable when the dip is short
  assert.deepEqual(b.s.state().faults, {});
  await b.do({ pause: 150 });
  const good = last(b, 'half');
  await b.do({ break: 'power', how: 'low' }, { pause: 200 }, { part: 'relay.on', is: false });
  assert.ok(Math.abs(last(b, 'half') / good - 2.8 / 3.3) < 0.03, `${last(b, 'half')} of ${good}`);
  await b.do({ repair: 'power' }, { part: 'relay.on', is: true });
});

test('the Wi-Fi goes away and comes back, and the internet can be missing or slow', async () => {
  const server = createServer((req, res) => res.end('hello')).listen(0, '127.0.0.1');
  await new Promise(r => server.once('listening', r));
  try {
    const b = await board('wifi', `#include <WiFi.h>
#include <HTTPClient.h>
void setup() { Serial.begin(115200); WiFi.begin("Simulator-WiFi", "12345678"); }
void loop() {
  if (WiFi.status() != WL_CONNECTED) { Serial.println("no wifi"); delay(100); return; }
  HTTPClient http; http.setConnectTimeout(3000); http.setTimeout(8000); http.begin("http://test.example/"); unsigned long from = millis();
  int code = http.GET(); String text = code == 200 ? http.getString() : ""; http.end();
  Serial.printf("code %d %s after %s\\n", code, text.c_str(), millis() - from > 900 ? "long" : "short"); delay(100);
}`, [], [], { 'test.example:80': { host: '127.0.0.1', port: server.address().port } });
    await b.do({ wait: 'code 200 hello after short', within: 9000 }, { break: 'wifi' }, { wait: 'no wifi' });
    assert.equal(b.s.state().router.on, false);
    await b.do({ repair: 'wifi' }, { wait: 'code 200', within: 9000 }, { break: 'wifi', how: 'slow', by: 500 }, { wait: 'code 200 hello after long', within: 9000 }, { repair: 'wifi' }, { wait: 'code 200 hello after short', within: 9000 });
    await b.do({ break: 'wifi', how: 'drops' }, { wait: 'no wifi' }, { wait: 'code 200', within: 9000 }, { wait: 'no wifi', within: 9000 }, { break: 'wifi', how: 'no internet' }, { wait: 'code -1', within: 15000 }, { repair: 'wifi' }, { wait: 'code 200', within: 15000 });
    assert.deepEqual([b.s.router.on, b.s.router.internet], [true, true]);
  } finally { server.close(); }
});

test('a second "cut" leaves the wires of the first one off', async () => {
  // A board with wires of its own, to its parts: they must not come twice.
  const circuit = { parts: [{ id: 'board', type: 'board', props: { model: 'Cheap Yellow Display (ESP32-2432S028R)' } }, { id: 'b1', type: 'button' }, { id: 'b2', type: 'button' }], wires: [{ from: 'b1.1a', to: 'b2.1a' }, { from: 'b1.2a', to: 'b2.2a' }] };
  const b = new Board('t-fault-cut', { name: 't-fault-cut', files: {}, circuit });
  open.push(b);
  const drawn = () => b.s.circuit.wires.filter(w => !b.s.circuit.fixed.includes(w)).map(w => w.from), all = b.s.circuit.wires.length;
  assert.ok(b.s.circuit.fixed.length);
  await runSteps([b], [{ cut: 'b1.1a' }]);
  assert.deepEqual(drawn(), ['b1.2a']);
  await runSteps([b], [{ cut: 'b2.2a' }]);
  assert.deepEqual(drawn(), []);
  assert.equal(b.s.circuit.wires.length, all - 2);
});
test('wrong names and numbers get an answer that helps', async () => {
  const b = await board('wrong', senses, parts, wires);
  await refused(b, { break: 'moon' }, /there is no part "moon". What can break: wifi, power, sun, pot, r1, led/);
  await refused(b, { break: 'board' }, /Use "power" or "wifi"/);
  await refused(b, { break: 'sun', how: 'drops' }, /The ways are: silent, loose, stuck, noisy/);
  await refused(b, { break: 'led', how: 'stuck' }, /no value that can get stuck/);
  await refused(b, { break: 'led', how: 'noisy' }, /no number that can jump/);
  await refused(b, { break: 'sun', by: 5 }, /needs no "by"/);
  await refused(b, { break: 'power', how: 'low', by: 1 }, /from 2.5 to 3.3 \(volts\)/);
  await refused(b, { repair: 'sun' }, /sun is not broken. Broken: nothing/);
  assert.match(badStep({ break: 'sun', how: 'badly' }), /"how" is one of: silent/);
  assert.match(badStep({ set: 'pot.value', to: 1, how: 'silent' }), /belongs to break/);
  assert.match(badStep({ break: true }), /needs a text/);
  assert.match(badStep({ wait: 'x', real: 5 }), /"real" has the words/); for (const real of [true, false, { wait: 'y' }]) assert.equal(badStep({ wait: 'x', real }), '');
  await b.do({ wait: 'this text never comes', real: !real });   // a step only for the other mode
  b.s.stop();
  await refused(b, { break: 'power' }, /the board is not running/);
});
