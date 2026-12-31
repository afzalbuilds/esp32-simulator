// The Raspberry Pi Pico boards: what is different from the ESP32 family and from the Uno. The emulated chips themselves are in server/real/pico/test, and the examples 111 to 118 run on them.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, describe } from 'node:test';
import { fileURLToPath } from 'node:url';
import { changeBoard, changeInWords } from '../parts/boards/change.mjs';
import { boards, chipInWords, factsOf, fqbnOf, hasRadio, hasWifi, named, onlyReal, usual } from '../parts/boards/index.mjs';
import { filesOf, schemesOf } from '../parts/boards/schemes.mjs';
import { careful, explainForOthers, foreign } from '../server/explain-others.mjs';
import { buildFirmware, tooBigForPico } from '../server/real/firmware.mjs';
import { known, state } from '../server/real/install.mjs';
import { ROM } from '../server/real/pico/prepare.mjs';
import { runTest } from '../server/steps.mjs';

const folder = mkdtempSync(join(tmpdir(), 'pico-')), of = word => boards.get(`Raspberry Pi Pico${word}`), pico = of(''), picoW = of(' W'), pico2 = of(' 2'), pico2W = of(' 2 W'), all = [pico, picoW, pico2, pico2W], room = '4MB (Sketch: 4032KB, FS: 64KB)';
after(() => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }));

test('the boot ROM of the Pico 2 is the official file, and its three licenses are with it', () => {
  const at = f => new URL(`../server/real/pico/${f}`, import.meta.url), licenses = readFileSync(at('licenses/bootrom-rp2350.txt'), 'utf8');
  assert.equal(createHash('sha256').update(readFileSync(at('rom-rp2350.bin'))).digest('hex'), ROM.sha256);
  for (const who of ['Copyright 2020 (c) 2020 Raspberry Pi', 'Copyright 2024 (c) 2020 Raspberry Pi', 'Copyright (c) 2020 Western Digital Corporation']) assert.ok(licenses.includes(who), who);
});

test('four boards with the same pins, 3.3 V, and Wi-Fi on the two W boards', () => {
  for (const b of all) {
    assert.ok(onlyReal(b) && !hasRadio(b)); assert.deepEqual(Object.keys(b.pins), Object.keys(pico.pins)); assert.equal(b.reset, 'RUN'); assert.deepEqual([b.plus3, b.plus5, b.grounds.length], [['3V3'], ['VBUS', 'VSYS'], 8]);
    const facts = factsOf(b).join('\n'); assert.match(facts, /analogRead: GP26 to GP28\./); assert.match(facts, /I2C: SDA is GP4, SCL is GP5\./); assert.match(facts, /Serial1 is at GP0 \(TX\) and GP1 \(RX\), Serial2 is at GP8 \(TX\) and GP9 \(RX\)\./); assert.doesNotMatch(facts, /begin\(\)|touch|GPIO 64/);
    assert.equal(/Wi-Fi works with #include <WiFi\.h>\. The simulator does not have the Bluetooth/.test(facts), b.name.endsWith('W')); assert.equal(hasWifi(b), b.name.endsWith('W')); assert.equal(b.led.gpio, b.name.endsWith('W') ? 64 : 25);
  }
  assert.ok(known.includes('rp2040') && known.includes('rp2350')); assert.equal(fqbnOf(pico2W), 'rp2040:rp2040:rpipico2w'); assert.equal(chipInWords(pico2), 'RP2350, two cores, 150 MHz, 520 KB RAM, 4 MB flash');
  assert.equal(named('GPIO 4 floats.', pico), 'GP4 floats.'); assert.equal(named('GPIO 64 has a short circuit.', picoW), 'LED_BUILTIN has a short circuit.');
});

test('the menu Flash Size: without a choice there is no room for files, as in the Arduino IDE', () => {
  assert.equal(filesOf(pico).bytes, 0); assert.equal(filesOf(pico2, room).bytes, 65536); assert.equal(filesOf(pico, room).bytes, 0);   // a size of another board counts as no choice
  assert.deepEqual([pico, pico2].map(b => Object.keys(schemesOf(b)).length), [6, 8]);
  assert.deepEqual(schemesOf(pico)['2MB (Sketch: 1MB, FS: 1MB)'], ['2097152_1048576', 1044480, undefined, 1048576]);   // the numbers of boards.txt
});

test('a sketch for the ESP32 gets a clear answer', () => {
  const say = (text, line = '', b = pico) => explainForOthers(text, b, line);
  for (const [text, answer, line] of [
    ['WiFi.h: No such file or directory', /The Raspberry Pi Pico has no Wi-Fi/], ['Preferences.h: No such file or directory', /EEPROM\.begin\(512\).*EEPROM\.commit\(\)/], ['SPIFFS.h: No such file or directory', /LittleFS\.h/], ['LittleFS.h: No such file or directory', /^$/], ['ESP32Servo.h: No such file or directory', /#include <Servo\.h>/],
    ['esp_task_wdt.h: No such file or directory', /rp2040\.wdt_begin/], ['freertos/FreeRTOS.h: No such file or directory', /#include <FreeRTOS\.h>/], ['driver/gpio.h: No such file or directory', /belongs to the ESP32/], ['vector: No such file or directory', /^$/], ['DHT.h: No such file or directory', /^$/],
    ["no matching function for call to 'TwoWire::begin(int, int)'", /Wire\.setSDA\(4\)/], ["no matching function for call to 'SPIClassRP2040::begin(int, int, int, int)'", /SPI\.setSCK\(18\)/], ["no matching function for call to 'SerialUART::begin(int, long unsigned int, int, int)'", /Serial2\.begin\(9600\)/],
    ["'analogWriteFrequency' was not declared in this scope; did you mean 'analogWriteFreq'?", /analogWriteFreq\(1000\)/], ["'analogSetAttenuation' was not declared in this scope", /3\.3 V/], ["'analogReadMilliVolts' was not declared in this scope", /\* 3300L \/ 1023/], ["'ESP' was not declared in this scope", /rp2040\.reboot\(\)/], ["'ledcAttach' was not declared in this scope", /analogWrite\(pin, value\); with a value from 0 to 255\.$/],
    ["'xTaskCreatePinnedToCore' was not declared in this scope", /setup1\(\)/], ["'vTaskDelay' was not declared in this scope", /#include <task\.h>/], ["'touchRead' was not declared in this scope", /no touch pins/], ["'RTC_DATA_ATTR' does not name a type", /Leave the word out/, 'RTC_DATA_ATTR int n;'], ["'configTime' was not declared in this scope", /no Wi-Fi/], ["'esp_restart' was not declared in this scope", /belongs to the ESP32/]
  ]) assert.match(say(text, line), answer, text);
  assert.equal(say('WiFi.h: No such file or directory', '', picoW), '');   // its package has this file
  for (const [text, answer] of [
    ['WiFiS3.h: No such file or directory', /for the Arduino Uno R4 WiFi\. The Raspberry Pi Pico W has #include <WiFi\.h>/], ['ESPmDNS.h: No such file or directory', /#include <LEAmDNS\.h>.*MDNS\.update\(\)/], ['WiFiManager.h: No such file or directory', /belongs to the ESP32 and the ESP8266/], ['RPAsyncTCP.h: No such file or directory', /WebServer\.h/],
    ["'class WiFiClass' has no member named 'setAutoReconnect'", /call WiFi\.begin\(name, password\); again/], ["'class WiFiClass' has no member named 'setSleep'", /noLowPowerMode/], ["'class WiFiClass' has no member named 'onEvent'", /WiFi\.onEvent\(\) belongs to the ESP32/], ["'WIFI_AUTH_OPEN' was not declared in this scope", /ENC_TYPE_NONE/],
    ["'getLocalTime' was not declared in this scope", /NTP\.begin/], ['macro "configTime" requires 4 arguments, but only 3 given', /NTP\.begin/]
  ]) assert.match(say(text, '', picoW), answer, text);
  for (const name of ['BLEDevice', 'BluetoothSerial', 'SerialBT', 'ArduinoBLE', 'KeyboardBLE', 'ArduinoIoTCloud', 'esp_now', 'NetworkClient']) assert.equal(foreign({ 'a.ino': `#include <${name}.h>` }, picoW).length, 1, name);
  for (const name of ['WiFi', 'WiFiMulti', 'WiFiUdp', 'WiFiClientSecure', 'WebServer', 'HTTPClient', 'LEAmDNS', 'DNSServer', 'ArduinoMqttClient', 'ArduinoHttpClient', 'ESP8266WiFi']) assert.deepEqual(foreign({ 'a.ino': `#include <${name}.h>` }, picoW), [], name);
  assert.deepEqual(foreign({ 'a.ino': '#include <LittleFS.h>\n#include <Preferences.h>' }, pico).map(e => e.line), [2]);
});

test('what the compiler does not say: no room for files, 4095, and Wi-Fi on a board without it', () => {
  const said = (code, b = pico, bytes = 0) => careful({ 'a.ino': code }, b, bytes).map(w => `${w.line} ${w.text}`);
  assert.match(said('\nvoid setup() { LittleFS.begin(); }')[0], /^2 LittleFS\.begin\(\) fails now.*Flash Size/); assert.deepEqual(said('void setup() { LittleFS.begin(); }', pico, 65536), []);
  assert.match(said('void loop() { analogRead(A0); map(a, 0, 4095, 0, 9); }')[0], /^1 analogRead\(\) gives 0 to 1023 on the Raspberry Pi Pico.*analogReadResolution\(12\)/); assert.deepEqual(said('void setup() { analogReadResolution(12); } void loop() { analogRead(A0) / 4095; analogWrite(7, 1); attachInterrupt(digitalPinToInterrupt(9), f, LOW); }'), []);
  assert.match(said('// #include <WiFi.h>\n#include <WiFi.h>')[0], /^2 The Raspberry Pi Pico has no Wi-Fi/); assert.deepEqual(said('#include <WiFi.h>', picoW), []);
  assert.match(said('#include <WiFi.h>\n#include <ArduinoOTA.h>', picoW)[0], /^2 An update over Wi-Fi does not work now.*Flash Size with FS: 1MB/); assert.deepEqual(said('#include <WiFi.h>\n#include <ArduinoOTA.h>', picoW, 1048576), []);
  for (const [name, answer] of [['SerialBT', /Bluetooth/], ['BLE', /Bluetooth/], ['ArduinoIoTCloud', /^1 Arduino Cloud does not work/]]) assert.match(said(`#include <${name}.h>`, picoW).join(), answer, name);
  assert.match(said('void setup() { WiFi.beginAP("x");\nSerial.println(WiFi.localIP()); }', picoW)[0], /^2 In its own network.*WiFi\.softAPIP\(\)/); assert.deepEqual(said('void setup() { WiFi.begin("x"); WiFi.softAP("y"); Serial.println(WiFi.localIP()); }', picoW), []);
});

test('too big: the program, and the variables', () => {
  assert.match(tooBigForPico("ld: region `FLASH' overflowed by 178000 bytes", '', undefined, pico), /^The sketch is too big for the Raspberry Pi Pico: it needs 174 KB more\. Use fewer/);
  assert.match(tooBigForPico("ld: region `FLASH' overflowed by 1000 bytes", '', room, pico2), /Flash Size with less room for files/);
  assert.match(tooBigForPico('memmap_default.ld:235 cannot move location counter backwards (from 20095170 to 20040000)', '', undefined, pico), /^The variables of the sketch need 341 KB more memory than the RP2040 has/);
  assert.match(tooBigForPico("/usr/bin/env: 'python3': No such file or directory", '', undefined, pico), /needs the program python3/); assert.match(tooBigForPico('env: python3: No such file or directory', '', undefined, pico), /needs the program python3/);   // GNU, and the small one in Alpine
  assert.equal(tooBigForPico('', 'Sketch uses 54264 bytes (2%) of program storage space. Maximum is 2093056 bytes.', undefined, pico), '');
});

test('from an ESP32 to a Pico and back: the wires, the numbers in the sketch, and no Wi-Fi', () => {
  const old = { parts: [{ id: 'board', type: 'board' }, { id: 'led1', type: 'led', x: 900, y: 0 }, { id: 'lcd1', type: 'lcd', x: 900, y: 300 }, { id: 'pot1', type: 'potentiometer', x: 0, y: 0 }], wires: [{ from: 'led1.anode', to: 'board.D13' }, { from: 'led1.cathode', to: 'board.GND.1' }, { from: 'lcd1.sda', to: 'board.D21' }, { from: 'lcd1.scl', to: 'board.D22' }, { from: 'lcd1.vcc', to: 'board.VIN' }, { from: 'pot1.sig', to: 'board.D34' }, { from: 'pot1.vcc', to: 'board.3V3' }] };
  const there = changeBoard(old, pico.name), at = (r, end) => r.circuit.wires.find(w => w.from === end).to;
  assert.equal(there.lost.length, 0); assert.deepEqual(['led1.anode', 'lcd1.sda', 'lcd1.scl', 'lcd1.vcc', 'pot1.vcc'].map(e => at(there, e)), ['board.GP13', 'board.GP4', 'board.GP5', 'board.VBUS', 'board.3V3']); assert.match(at(there, 'pot1.sig'), /^board\.GP2[678]$/);
  assert.match(changeInWords(there, '#include <WiFi.h>'), /^The Raspberry Pi Pico has no Wi-Fi, and this sketch needs it/); assert.doesNotMatch(changeInWords(there), /move the wire/);
  const w = changeBoard(old, pico2W.name); assert.doesNotMatch(changeInWords(w, '#include <WiFi.h>'), /Wi-Fi/); assert.match(changeInWords(w, '#include <BLEDevice.h>'), /does not have the Bluetooth of the Raspberry Pi Pico 2 W yet/);
  const back = changeBoard(there.circuit, usual); assert.equal(back.lost.length, 0); assert.deepEqual(['led1.anode', 'lcd1.sda', 'lcd1.scl'].map(e => at(back, e)), ['board.D13', 'board.D21', 'board.D22']);
  assert.deepEqual(changeBoard({ parts: [{ id: 'board', type: 'board', props: { model: pico2.name, scheme: room } }], wires: [] }, pico2W.name).circuit.parts[0].props, { model: pico2W.name, scheme: room });
});

const ready = (await state('rp2350')).ready, skip = ready ? false : 'the package rp2040:rp2040 is not on this computer';
let count = 0;
/** Runs a sketch on a board, as an example with its test.json does. */
async function play(steps, code, props, end = () => {}, more = {}) {
  const name = `pico-test-${++count}`; let board;
  const r = await runTest({ id: `${name}-${process.pid}`, name, project: { name, files: { [`${name}.ino`]: code }, circuit: { parts: [{ id: 'board', type: 'board', props }], wires: [] } }, test: { steps, ...more }, fresh: true, made: ([b]) => { board = b; b.patience = 3; }, after: () => end(board) });
  assert.ok(r.ok, `${r.error || JSON.stringify(r)}\n${JSON.stringify(r.errors || '')}`);
}
test('a Pico: the EEPROM over a reset, the Serial Monitor in both directions, the light, BOOTSEL, and a file for a real board', { skip }, async () => {
  let file;
  await play([
    { wait: 'start 1' }, { type: 'hello' }, { wait: 'I got hello' }, { part: 'board.led', above: 0.5 }, { press: 'board.boot', for: 400 }, { wait: 'button' }, { restart: true }, { wait: 'start 2' }, { type: 'hang' }, { wait: 'start 3' }, { erase: true }, { restart: true }, { wait: 'start 1' }
  ], `#include <EEPROM.h>
void setup() {
  pinMode(LED_BUILTIN, OUTPUT); digitalWrite(LED_BUILTIN, HIGH); Serial.begin(115200); EEPROM.begin(256); delay(300);
  byte n = EEPROM.read(3); n = n == 255 ? 1 : n + 1; EEPROM.write(3, n); EEPROM.commit();
  Serial.printf("start %d\\n", n);
}
void loop() {
  if (BOOTSEL) { Serial.println("button"); delay(200); }
  if (!Serial.available()) return;
  String s = Serial.readStringUntil('\\n'); Serial.println("I got " + s);
  if (s == "hang") { rp2040.wdt_begin(200); while (true) {} }
}`, { model: pico.name }, b => { file = b.s.image(); });
  assert.equal((await file).readUInt32LE(0), 0x0a324655);   // the first number of every .uf2 file
});
test('a Pico 2 W: files stay over a reset, and a hint says that a network does not exist', { skip }, () => play([
  { wait: 'was 0' }, { restart: true }, { wait: 'was 1' }, { hint: 'There is no Wi-Fi network with the name "home"', within: 9000 }, { part: 'board.led', above: 0.5 }
], `#include <LittleFS.h>
#include <WiFi.h>
void setup() {
  pinMode(LED_BUILTIN, OUTPUT); digitalWrite(LED_BUILTIN, HIGH); Serial.begin(115200); delay(300);
  LittleFS.begin(); File f = LittleFS.open("/n.txt", "r"); int n = f ? f.parseInt() : 0; f.close();
  Serial.printf("was %d\\n", n); f = LittleFS.open("/n.txt", "w"); f.print(n + 1); f.close();
  if (n) WiFi.begin("home", "password");
}
void loop() {}`, { model: pico2W.name, scheme: room }));
test('files in the folder data: a hint says that they do not reach a Pico, and no text says that they were copied', { skip }, async () => {
  const source = join(folder, 'with-data'); mkdirSync(join(source, 'data'), { recursive: true }); writeFileSync(join(source, 'data', 'page.html'), 'hello');
  let board;
  const r = await runTest({ id: `pico-data-${process.pid}`, name: 'pico-data', source, project: { name: 'pico-data', files: { 'pico-data.ino': 'void setup() { Serial.begin(115200); delay(300); Serial.println("ready"); }\nvoid loop() {}' }, circuit: { parts: [{ id: 'board', type: 'board', props: { model: pico.name } }], wires: [] } }, test: { steps: [{ hint: 'do not reach the Raspberry Pi Pico' }, { wait: 'ready' }] }, fresh: true, made: ([b]) => { board = b; b.patience = 3; }, after: () => assert.doesNotMatch(JSON.stringify(board.all?.events ?? board.log ?? ''), /Copied to the board/) });
  assert.ok(r.ok, r.error);
});

// ---------- Wi-Fi of the two W boards, all the way from the sketch to the page. The router and the library alone are tested in server/real/pico/test/wifi.test.mjs ----------
const joins = `void join() { WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS); while (WiFi.status() != WL_CONNECTED) delay(100); Serial.print("address "); Serial.println(WiFi.localIP()); }`;
const need = (...names) => skip || (names.every(name => existsSync(fileURLToPath(new URL(`../libraries/${name}`, import.meta.url)))) ? false : `it needs ${names.join(' and ')}: node simulator.mjs --install tests`);
describe('Wi-Fi of the Pico W and the Pico 2 W', { concurrency: 3 }, () => {
  test('the router goes away and comes back, a restart, and a weak signal', { skip }, () => play([
    { wait: 'address 192.168.1.', within: 20000 }, { wait: 'status 3' }, { router: { on: false } }, { wait: 'status 0', within: 9000 }, { hint: 'WiFi.begin', within: 9000 }, { router: { on: true, rssi: -88 } }, { type: 'j' }, { wait: 'address 192.168.1.', within: 20000 }, { wait: 'signal -88' },
    { restart: true }, { wait: 'address 192.168.1.', within: 20000 }
  ], `#include <WiFi.h>
#include "arduino_secrets.h"
${joins}
int old = -1;
void setup() { Serial.begin(115200); delay(500); join(); }
void loop() {
  int now = WiFi.status(); if (now != old) { old = now; Serial.printf("status %d\\n", now); }
  if (Serial.read() == 'j') { join(); Serial.printf("signal %d\\n", (int)WiFi.RSSI()); }
  delay(50);
}`, { model: picoW.name }));

  test('an own network: the phone gets an address, and the page of the board opens by itself', { skip }, async () => {
    let web; await play([{ wait: 'own network 192.168.4.1', within: 9000 }, { phone: { what: 'join' } }, { wait: 'guests 1', within: 15000 }, { wait: 'page for', within: 15000 }, { visit: '/', has: 'Hello from the own network' }], `#include <WiFi.h>
#include <DNSServer.h>
#include <WebServer.h>
DNSServer names;
WebServer server(80);
int old = 0;
void setup() {
  Serial.begin(115200); delay(500);
  WiFi.mode(WIFI_AP); WiFi.softAPConfig(IPAddress(192, 168, 4, 1), IPAddress(192, 168, 4, 1), IPAddress(255, 255, 255, 0)); WiFi.softAP("Pico-Board", "12345678");
  names.start(53, "*", WiFi.softAPIP());
  server.onNotFound([] { Serial.println("page for " + server.hostHeader()); server.send(200, "text/html", "<h1>Hello from the own network</h1>"); });
  server.begin(); Serial.print("own network "); Serial.println(WiFi.softAPIP());
}
void loop() { names.processNextRequest(); server.handleClient(); int now = WiFi.softAPgetStationNum(); if (now != old) { old = now; Serial.printf("guests %d\\n", now); } }`, { model: pico2W.name }, b => { web = b.s.phone.view.web; });
    assert.match(web.note, /the phone opened it/); assert.equal(web.at, '192.168.4.1');
  });

  for (const b of [picoW, pico2W]) test(`${b.name}: ArduinoHttpClient loads a page, and ArduinoMqttClient sends and gets messages`, { skip: need('ArduinoHttpClient', 'ArduinoMqttClient') }, () => play([
    { wait: 'code 200', within: 25000 }, { wait: 'text {"value":42}' }, { mqtt: 'pico/test', has: 'hello' }, { publish: 'pico/light', text: 'on' }, { wait: 'got pico/light on', within: 5000 }
  ], `#include <WiFi.h>
#include <ArduinoHttpClient.h>
#include <ArduinoMqttClient.h>
#include "arduino_secrets.h"
${joins}
WiFiClient web, line;
HttpClient http(web, "data.example", 80);
MqttClient mqtt(line);
void setup() {
  Serial.begin(115200); delay(500); join();
  http.get("/value"); int code = http.responseStatusCode(); String body = http.responseBody(); http.stop();
  Serial.printf("code %d\\n", code); Serial.println("text " + body);
  if (!mqtt.connect("broker.example", 1883)) { Serial.printf("no broker %d\\n", mqtt.connectError()); return; }
  mqtt.subscribe("pico/light"); mqtt.beginMessage("pico/test"); mqtt.print("hello"); mqtt.endMessage();
}
void loop() { int n = mqtt.parseMessage(); if (n) { String topic = mqtt.messageTopic(), text = ""; while (mqtt.available()) text += (char)mqtt.read(); Serial.println("got " + topic + " " + text); } }`, { model: b.name }, () => {}, { answers: { 'data.example:80': { text: '{"value":42}' }, 'broker.example:1883': { mqtt: true } } }));

  test('faults on purpose: slow answers, no internet, and a router that goes away again and again', { skip }, () => play([
    { wait: 'address 192.168.1.', within: 20000 }, { wait: 'fast 200', within: 9000 }, { break: 'wifi', how: 'slow', by: 1500 }, { wait: 'late 200', within: 15000 }, { repair: 'wifi' }, { wait: 'fast 200', within: 9000 },
    { break: 'wifi', how: 'no internet' }, { wait: 'code -1', within: 15000 }, { hint: 'has no internet', within: 3000 }, { repair: 'wifi' }, { wait: 'fast 200', within: 15000 }, { break: 'wifi', how: 'drops' }, { wait: 'gone', within: 15000 }, { wait: 'back', within: 25000 }, { wait: 'gone', within: 15000 }
  ], `#include <WiFi.h>
#include <HTTPClient.h>
#include "arduino_secrets.h"
${joins}
void setup() { Serial.begin(115200); delay(500); join(); }
void loop() {
  if (WiFi.status() != WL_CONNECTED) { Serial.println("gone"); WiFi.setTimeout(2000); while (WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS) != WL_CONNECTED) {} Serial.println("back"); }
  HTTPClient http; http.setTimeout(6000); unsigned long from = millis(); http.begin("http://data.example/"); int code = http.GET(); http.end();
  if (code == 200) Serial.println(millis() - from > 1400 ? "late 200" : "fast 200"); else Serial.printf("code %d\\n", code);
  delay(200);
}`, { model: picoW.name }, () => {}, { answers: { 'data.example:80': { text: 'hello' } } }));

  test('Wi-Fi and tasks (FreeRTOS) in one sketch', { skip }, () => play([
    { wait: 'address 192.168.1.', within: 25000 }, { visit: '/', has: 'task counts' }, { wait: 'time 20', within: 15000 }
  ], `#include <WiFi.h>
#include <WebServer.h>
#include <FreeRTOS.h>
#include <task.h>
#include "arduino_secrets.h"
${joins}
WebServer server(80);
volatile int count = 0;
void counter(void *) { for (;;) { count++; vTaskDelay(pdMS_TO_TICKS(10)); } }
void setup() {
  Serial.begin(115200); delay(500); xTaskCreate(counter, "counter", 256, nullptr, 1, nullptr); join();
  server.on("/", [] { server.send(200, "text/plain", count > 20 ? "task counts" : "task stands still"); }); server.begin();
  NTP.begin("pool.ntp.org"); NTP.waitSet(); time_t now = time(nullptr); Serial.printf("time %d\\n", gmtime(&now)->tm_year + 1900);
}
void loop() { server.handleClient(); delay(1); }`, { model: pico2W.name }));

  test('Bluetooth: the sketch gets a clear answer before it starts', { skip }, async () => {
    const r = await buildFirmware({ 'a.ino': '#include <SerialBT.h>\nvoid setup() { SerialBT.begin(); }\nvoid loop() {}' }, join(folder, 'bluetooth'), () => {}, { model: picoW.name, place: join(folder, 'bluetooth-place') });
    assert.equal(r.ok, false); assert.match(r.errors[0].text, /does not have the Bluetooth of the Raspberry Pi Pico W yet/);
  });
});
