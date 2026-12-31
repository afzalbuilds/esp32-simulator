// The Arduino Uno R4 WiFi, the Uno R4 Minima and the Nano R4: what is different from the ESP32 family and from the Uno R3. The emulated chip itself is tested in server/real/ra4m1/test.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { changeBoard, changeInWords } from '../parts/boards/change.mjs';
import { boards, chipInWords, factsOf, fqbnOf, hasRadio, hasWifi, onlyReal, usual } from '../parts/boards/index.mjs';
import { explainHeader } from '../server/explain.mjs';
import { careful, explainForOthers, foreign } from '../server/explain-others.mjs';
import { tooBigForR4 } from '../server/real/firmware.mjs';
import { known, state } from '../server/real/install.mjs';
import { runTest } from '../server/steps.mjs';

const of = name => boards.get(`Arduino ${name}`), wifi = of('Uno R4 WiFi'), minima = of('Uno R4 Minima'), nano = of('Nano R4'), all = [wifi, minima, nano];

test('three boards with one chip: 5 V, 8 mA, and pins of their own for attachInterrupt()', () => {
  for (const b of all) {
    assert.ok(onlyReal(b) && !hasRadio(b)); assert.equal(b.chipId, 'ra4m1'); assert.equal(b.reset, 'RST'); assert.match(chipInWords(b), /^RA4M1, 48 MHz, 256 KB flash, 32 KB RAM$/);
    const facts = factsOf(b).join('\n'); assert.match(facts, /HIGH is 5 V\./); assert.match(facts, /I2C: SDA is A4, SCL is A5\./); assert.match(facts, /At A0 it gives a real voltage \(DAC\), from 0 to 5 V\./); assert.match(facts, /analogReadResolution\(14\)/); assert.match(facts, /Serial1/); assert.doesNotMatch(facts, /begin\(\)|touch|undefined/);
    assert.equal(hasWifi(b), b === wifi); assert.equal(/Wi-Fi works with #include <WiFiS3\.h>\. The simulator does not have the Bluetooth/.test(facts), b === wifi);
  }
  assert.ok(known.includes('ra4m1')); assert.deepEqual(all.map(fqbnOf), ['unor4wifi', 'minima', 'nanor4'].map(n => `arduino:renesas_uno:${n}`));
  assert.match(factsOf(wifi).join('\n'), /attachInterrupt: pin 0 to 3, 6, 8, 11, 12 or A1 to A5\./); assert.match(factsOf(minima).join('\n'), /attachInterrupt: pin 0 to 3, 8, 12, 13 or A1 to A5\./); assert.match(factsOf(nano).join('\n'), /attachInterrupt: A1 to A6, D0 to D3, D8, D12 or D13\./);
  assert.match(factsOf(nano).join('\n'), /LED_BUILTIN is pin 22/); assert.match(factsOf(nano).join('\n'), /analogRead: A0 to A7\./); assert.match(factsOf(minima).join('\n'), /analogRead: A0 to A5\./);
});

test('a sketch for the ESP32 gets a clear answer', () => {
  const say = (text, line = '', b = wifi) => explainForOthers(text, b, line);
  for (const [text, answer, line] of [
    ['HTTPClient.h: No such file or directory', /belongs to the ESP32\. The Arduino Uno R4 WiFi has #include <WiFiS3\.h>/], ['BLEDevice.h: No such file or directory', /does not have the Bluetooth of the Arduino Uno R4 WiFi yet/], ["'class CWifi' has no member named 'softAP'", /WiFi\.beginAP\(name, password\) for softAP\(\)/], ['Preferences.h: No such file or directory', /#include <EEPROM\.h>/], ['LittleFS.h: No such file or directory', /no room for files/], ['ESP32Servo.h: No such file or directory', /#include <Servo\.h>/],
    ['esp_task_wdt.h: No such file or directory', /WDT\.begin\(2000\)/], ['RTC.h: No such file or directory', /^$/], ['freertos/FreeRTOS.h: No such file or directory', /#include <Arduino_FreeRTOS\.h>/], ['driver/gpio.h: No such file or directory', /belongs to the ESP32/], ['vector: No such file or directory', /^$/], ['DHT.h: No such file or directory', /^$/], ['WiFiS3.h: No such file or directory', /^$/],
    ["'class UART' has no member named 'printf'; did you mean 'print'?", /Serial\.println\(value\)/], ["no matching function for call to 'TwoWire::begin(int, int)'", /SDA is A4, SCL is A5/], ["no matching function for call to 'arduino::ArduinoSPI::begin(int, int, int, int)'", /SCK is 13/], ["no matching function for call to 'UART::begin(int, long unsigned int, int, int)'", /Serial1\.begin\(9600\)/],
    ["'analogSetAttenuation' was not declared in this scope", /0 to 5 V/], ["'dacWrite' was not declared in this scope", /analogWrite\(A0, value\)/], ["'touchRead' was not declared in this scope", /belongs to the ESP32/], ["'ESP' was not declared in this scope", /NVIC_SystemReset\(\)/], ["'vTaskDelay' was not declared in this scope", /#include <Arduino_FreeRTOS\.h>/],
    ["'analogReadMilliVolts' was not declared in this scope", /\* 5000L \/ 1023/], ["'ledcAttach' was not declared in this scope", /analogWrite\(pin, value\)/], ["'Serial2' was not declared in this scope", /SoftwareSerial/], ["'WiFi' was not declared in this scope", /#include <WiFiS3\.h>/], ["'IRAM_ATTR' does not name a type", /Leave the word out/, 'IRAM_ATTR void f() {}']
  ]) assert.match(say(text, line), answer, text);
  assert.match(say('WiFi.h: No such file or directory', '', minima), /The Arduino Uno R4 Minima has no Wi-Fi/); assert.match(say("'SPIClass' was not declared", '', nano), /^$/); assert.match(say("no matching function for call to 'TwoWire::begin(int, int)'", '', nano), /SCK is D13/);
  assert.deepEqual(foreign({ 'a.ino': '#include <WiFiS3.h>\n#include <Preferences.h>' }, wifi).map(e => e.line), [2]);
  // And the other way round: this library with another board.
  assert.match(say('WiFiS3.h: No such file or directory', '', minima), /for the Arduino Uno R4 WiFi\. Choose this board/); assert.match(say('WiFiS3.h: No such file or directory', '', boards.get('Raspberry Pi Pico W')), /The Raspberry Pi Pico W has #include <WiFi\.h>/); assert.match(explainHeader('WiFiS3.h'), /or write #include <WiFi\.h> for the ESP32/);
});

test('what the compiler does not say: pins without interrupts, and 4095', () => {
  const said = (code, b = minima) => careful({ 'a.ino': code }, b).map(w => `${w.line} ${w.text}`);
  assert.match(said('attachInterrupt(digitalPinToInterrupt(6), f, LOW);')[0], /^1 attachInterrupt\(\) does nothing at pin 6 of the Arduino Uno R4 Minima/); assert.deepEqual(said('attachInterrupt(digitalPinToInterrupt(6), f, LOW);', wifi), []);
  assert.deepEqual(said('analogWrite(4, 9); analogWrite(A0, 9); analogWrite(A4, 9);'), []); assert.match(said('analogWrite(A1, 9);')[0], /A1 of the Arduino Uno R4 Minima cannot do PWM/);
  assert.match(said('int a = analogRead(A1) / 4095;')[0], /analogRead\(\) gives 0 to 1023/); assert.deepEqual(said('analogReadResolution(12); int a = analogRead(A1) / 4095;'), []);
});

test('too big: the program, the variables, and a Mac without Rosetta', () => {
  assert.match(tooBigForR4("ld: region `FLASH' overflowed by 178000 bytes", '', wifi), /^The sketch is too big for the Arduino Uno R4 WiFi: it needs 174 KB more\./);
  assert.match(tooBigForR4("ld: region `RAM' overflowed by 9000 bytes", '', wifi), /^The variables of the sketch need 9 KB more memory than the RA4M1 has/);
  assert.match(tooBigForR4('fork/exec arm-none-eabi-g++: bad CPU type in executable', '', nano), /Rosetta/); assert.equal(tooBigForR4('', 'Sketch uses 52264 bytes (19%) of program storage space. Maximum is 262144 bytes.', wifi), '');
});

test('from an ESP32 and from an Uno R3 to an R4: the wires and the numbers in the sketch', () => {
  const old = { parts: [{ id: 'board', type: 'board' }, { id: 'led1', type: 'led', x: 900, y: 0 }, { id: 'lcd1', type: 'lcd', x: 900, y: 300 }, { id: 'pot1', type: 'potentiometer', x: 0, y: 0 }], wires: [{ from: 'led1.anode', to: 'board.D13' }, { from: 'led1.cathode', to: 'board.GND.1' }, { from: 'lcd1.sda', to: 'board.D21' }, { from: 'lcd1.scl', to: 'board.D22' }, { from: 'lcd1.vcc', to: 'board.VIN' }, { from: 'pot1.vcc', to: 'board.3V3' }, { from: 'pot1.gnd', to: 'board.GND.1' }, { from: 'pot1.sig', to: 'board.D34' }] };
  for (const b of all) {
    const there = changeBoard(old, b.name), at = end => there.circuit.wires.find(w => w.from === end).to;
    assert.equal(there.lost.length, 0, b.name); assert.deepEqual(['lcd1.sda', 'lcd1.scl'].map(at), ['board.A4', 'board.A5']); assert.match(at('pot1.sig'), /^board\.A\d$/); assert.match(at('led1.anode'), /^board\.D?13$/); assert.match(at('lcd1.vcc'), /^board\.5V$/);
    assert.match(changeInWords(there), /move the wire/);   // analogRead() measures up to 5 V here
  }
  const r3 = { parts: [{ id: 'board', type: 'board', props: { model: 'Arduino Uno R3' } }, { id: 'led1', type: 'led', x: 900, y: 0 }], wires: [{ from: 'led1.anode', to: 'board.9' }, { from: 'led1.cathode', to: 'board.GND.1' }] };
  for (const b of [wifi, minima]) assert.deepEqual(changeBoard(r3, b.name).circuit.wires.map(w => w.to), ['board.9', 'board.GND.1']);
  assert.equal(changeBoard(r3, usual).lost.length, 0);
});

const ready = (await state('ra4m1')).ready, skip = ready ? false : 'the package arduino:renesas_uno is not on this computer';
let count = 0;
/** Runs a sketch on a board, as an example with its test.json does. */
async function play(steps, code, model, parts = [], wires = [], end = () => {}, more = {}) {
  const name = `r4-test-${++count}`; let board;
  const r = await runTest({ id: `${name}-${process.pid}`, name, project: { name, files: { [`${name}.ino`]: code }, circuit: { parts: [{ id: 'board', type: 'board', props: { model } }, ...parts], wires } }, test: { steps, ...more }, fresh: true, made: ([b]) => { board = b; b.patience = 3; }, after: () => end(board) });
  assert.ok(r.ok, `${r.error}\n${JSON.stringify(r.errors || '')}`);
}
const keeps = `#include <EEPROM.h>
#include <WDT.h>
void setup() {
  pinMode(LED_BUILTIN, OUTPUT); digitalWrite(LED_BUILTIN, HIGH); Serial.begin(115200); delay(1000);
  byte n = EEPROM.read(3); n = n == 255 ? 1 : n + 1; EEPROM.write(3, n);
  Serial.print("start "); Serial.println(n);
}
void loop() {
  if (!Serial.available()) return;
  String s = Serial.readStringUntil('\\n'); Serial.println("I got " + s);
  if (s == "hang") { WDT.begin(1000); while (true) {} }
}`;
describe('three boards', { concurrency: 3 }, () => { for (const b of all) test(`${b.name}: the EEPROM over a reset, the Serial Monitor in both directions, the light, the watchdog, and a file for a real board`, { skip }, async () => {
  let file;
  await play([
    { wait: 'start 1' }, { type: 'hello' }, { wait: 'I got hello' }, { part: 'board.led', above: 0.5 }, { restart: true }, { wait: 'start 2' }, { type: 'hang' }, { wait: 'start 3' }, { erase: true }, { restart: true }, { wait: 'start 1' }
  ], keeps, b.name, [], [], x => { file = x.s.image(); });
  const bin = await file; assert.ok(bin.length > 20000 && bin.length < 262144); assert.equal(bin.readUInt32LE(0) >>> 24, 0x20);   // the first number is the start of the stack, in the memory
}); });
test('the matrix of the Uno R4 WiFi: single lights, a picture, dark after a reset', { skip }, () => play([
  { wait: 'ready' }, { lit: 'board', area: [0, 0, 12, 8], is: 0 }, { type: 'a' }, { pixel: 'board', at: [11, 0], is: true, within: 3000 }, { pixel: 'board', at: [0, 7], is: true }, { lit: 'board', area: [0, 0, 12, 8], is: 2 }, { type: 'h' }, { lit: 'board', area: [0, 0, 12, 8], is: 20, within: 3000 },
  { restart: true }, { lit: 'board', area: [0, 0, 12, 8], is: 0, within: 3000 }
], `#include <Arduino_LED_Matrix.h>
ArduinoLEDMatrix matrix;
byte frame[8][12];
const uint32_t heart[] = { 0x3184a444, 0x44042081, 0x100a0040 };
void setup() { Serial.begin(115200); delay(1000); matrix.begin(); Serial.println("ready"); }
void loop() {
  int c = Serial.read();
  if (c == 'a') { frame[0][11] = frame[7][0] = 1; matrix.renderBitmap(frame, 8, 12); }
  if (c == 'h') matrix.loadFrame(heart);
}`, wifi.name));
test('the RGB light of the Nano R4 is on at LOW, and A0 gives a real voltage', { skip }, () => play([
  { wait: 'ready' }, { colors: 'board', led: 0, is: '#000000' }, { type: 'r' }, { wait: 'red' }, { colors: 'board', led: 0, is: '#ff0000' }, { wait: 'half 5' }
], `void setup() {
  for (int pin : { LEDR, LEDG, LEDB }) { pinMode(pin, OUTPUT); digitalWrite(pin, HIGH); }
  Serial.begin(115200); analogWrite(A0, 128); delay(1000); Serial.println("ready");
}
void loop() {
  if (Serial.read() != 'r') return;
  digitalWrite(LEDR, LOW); Serial.println("red"); Serial.print("half "); Serial.println(analogRead(A1));
}`, nano.name, [], [{ from: 'board.A0', to: 'board.A1' }]));
const sees = `int old = -1;
bool high = false;
void setup() { pinMode(2, INPUT); Serial.begin(115200); delay(1000); Serial.println("ready"); }
void loop() {
  int now = digitalRead(2);
  if (now != old) { old = now; Serial.println(now ? "motion" : "quiet"); }
  if ((analogRead(A1) > 500) != high) { high = !high; Serial.println(high ? "A1 high" : "A1 low"); }
  delay(20);
}`;
test('a sensor with 3.3 V at a digital pin: not HIGH for sure, and the simulator says so. An analog pin works', { skip }, () => play([
  { wait: 'quiet' }, { set: 'pir1.motion', to: true }, { hint: 'reads HIGH for sure only from 4 V on', within: 3000 }, { wait: 'A1 high' }
], sees, minima.name, [{ id: 'pir1', type: 'pir', x: 900, y: 0 }], [{ from: 'pir1.vcc', to: 'board.5V' }, { from: 'pir1.gnd', to: 'board.GND.1' }, { from: 'pir1.out', to: 'board.2' }, { from: 'pir1.out', to: 'board.A1' }]));
test('the same sensor works at a digital pin of an Uno R3, without a hint', { skip: (await state('atmega328p')).ready ? false : 'the package arduino:avr is not on this computer' }, () => {
  let said; return play([{ wait: 'quiet' }, { set: 'pir1.motion', to: true }, { wait: 'motion' }], sees, 'Arduino Uno R3', [{ id: 'pir1', type: 'pir', x: 900, y: 0 }], [{ from: 'pir1.vcc', to: 'board.5V' }, { from: 'pir1.gnd', to: 'board.GND.1' }, { from: 'pir1.out', to: 'board.2' }], x => { said = x.s.hints.join(' '); }).then(() => assert.doesNotMatch(said || '', /HIGH for sure/));
});

test('the wires and the sketch from an ESP32: the Uno R4 WiFi has Wi-Fi with another library, and no Bluetooth here', () => {
  const words = (code, name) => changeInWords(changeBoard({ parts: [{ id: 'board', type: 'board' }], wires: [] }, name, code), code);
  assert.match(words('#include <WiFi.h>\n', wifi.name), /another one on this board: #include <WiFiS3\.h>/); assert.doesNotMatch(words('#include <WiFi.h>\n', wifi.name), /cannot run/); assert.equal(/WiFiS3/.test(words('#include <WiFiS3.h>\n', wifi.name)), false);
  assert.match(words('#include <BLEDevice.h>\n', wifi.name), /The simulator does not have the Bluetooth of the Arduino Uno R4 WiFi yet/); assert.match(words('#include <WiFi.h>\n', minima.name), /The Arduino Uno R4 Minima has no Wi-Fi/);
});

// ---------- Wi-Fi of the Uno R4 WiFi, all the way from the sketch to the page. The commands themselves are tested in server/real/ra4m1/test/wifi.test.mjs ----------
const joins = `void join() { while (WiFi.status() != WL_CONNECTED) WiFi.begin(SECRET_SSID, SECRET_OPTIONAL_PASS); Serial.print("address "); Serial.println(WiFi.localIP()); }`;
const has = name => existsSync(fileURLToPath(new URL(`../libraries/${name}`, import.meta.url)));
const need = (...names) => skip || (names.every(has) ? false : `it needs ${names.join(' and ')}: node simulator.mjs --install tests`);

describe('Wi-Fi of the Uno R4 WiFi', { concurrency: 3 }, () => {
  test('the router goes away and comes back, and a restart', { skip }, () => play([
    { wait: 'address 192.168.1.', within: 15000 }, { wait: 'status 3' }, { router: { on: false } }, { wait: 'status 5', within: 5000 }, { router: { on: true } }, { wait: 'status 3', within: 9000 }, { restart: true }, { wait: 'address 192.168.1.', within: 15000 }
  ], `#include <WiFiS3.h>
#include "arduino_secrets.h"
${joins}
int old = -1;
void setup() { Serial.begin(115200); delay(500); join(); }
void loop() { int now = WiFi.status(); if (now != old) { old = now; Serial.print("status "); Serial.println(now); } delay(50); }`, wifi.name));

  test('an own network: the phone opens the page of the board', { skip }, () => play([
    { wait: 'own 7', within: 9000 }, { phone: { what: 'join' } }, { wait: 'guest', within: 9000 }, { visit: '/', has: 'Hello from the own network' }
  ], `#include <WiFiS3.h>
WiFiServer server(80);
bool told = false;
void setup() { Serial.begin(115200); delay(500); Serial.print("own "); Serial.println(WiFi.beginAP("R4-Board", "12345678")); server.begin(); }
void loop() {
  if (!told && WiFi.status() == WL_AP_CONNECTED) { told = true; Serial.println("guest"); }
  WiFiClient c = server.available(); if (!c) return;
  while (c.connected() && c.readStringUntil('\\n').length() > 1) {}
  c.print("HTTP/1.1 200 OK\\r\\nConnection: close\\r\\n\\r\\nHello from the own network"); c.stop();
}`, wifi.name));

  test('ArduinoHttpClient loads a page, and ArduinoMqttClient sends and gets messages', { skip: need('ArduinoHttpClient', 'ArduinoMqttClient') }, () => play([
    { wait: 'code 200', within: 20000 }, { wait: 'text {"value":42}' }, { mqtt: 'r4/test', has: 'hello' }, { publish: 'r4/light', text: 'on' }, { wait: 'got r4/light on', within: 5000 }
  ], `#include <WiFiS3.h>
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
  Serial.print("code "); Serial.println(code); Serial.println("text " + body);
  if (!mqtt.connect("broker.example", 1883)) { Serial.print("no broker "); Serial.println(mqtt.connectError()); return; }
  mqtt.subscribe("r4/light"); mqtt.beginMessage("r4/test"); mqtt.print("hello"); mqtt.endMessage();
}
void loop() { int n = mqtt.parseMessage(); if (n) { String topic = mqtt.messageTopic(), text = ""; while (mqtt.available()) text += (char)mqtt.read(); Serial.println("got " + topic + " " + text); } }`, wifi.name, [], [], () => {}, { answers: { 'data.example:80': { text: '{"value":42}' }, 'broker.example:1883': { mqtt: true } } }));
});
