// Sound over I2S: what the page says about wrong wires and wrong settings, and what the drivers do when a sketch asks for too much.
// "npm test -- --real" runs the tests about wires and settings again with the real firmware: TEST_REAL=1.
import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { prepareSecrets } from '../server/secrets.mjs';
import { Session } from '../server/session.mjs';

await prepareSecrets();
const sleep = ms => new Promise(r => setTimeout(r, ms)), open = [], real = !!process.env.TEST_REAL;
afterEach(() => { for (const s of open.splice(0)) s.close(); });
function board(name) {
  const s = new Session(name, name), all = { log: '', sound: [] };
  open.push(s); s.real = real;
  s.on('event', e => { if (e.type === 'serial') all.log += e.text; if (e.type === 'sound') all.sound.push(e); });
  const until = async (ok, what, ms = real ? 40000 : 8000) => { for (const end = Date.now() + ms; !ok(); await sleep(10)) if (Date.now() > end) throw new Error(`${what}: waited too long. Log: ${all.log.slice(-300)} Hints: ${s.hints.join(' | ')}`); };
  return { s, all, until, view: id => s.circuit.byId.get(id).view };
}
const usual = { amp: { bclk: 'D26', lrc: 'D25', din: 'D22', vin: 'VIN', gnd: 'GND.1' }, mic: { sck: 'D26', ws: 'D25', sd: 'D33', lr: 'GND.2', vdd: '3V3', gnd: 'GND.2' } };
/** The board with an amplifier and a microphone. changes: other wires, for example { 'amp.sd': 'GND.1', 'mic.lr': null }. */
function circuit(changes = {}, model, more = []) {
  const wires = Object.fromEntries(Object.entries(usual).flatMap(([part, list]) => Object.entries(list).map(([pin, to]) => [`${part}.${pin}`, to])));
  return { parts: [{ id: 'board', type: 'board', x: 400, y: 0, props: model ? { model } : {} }, { id: 'amp', type: 'max98357a', x: 0, y: 0 }, { id: 'mic', type: 'inmp441', x: 0, y: 400 }, ...more], wires: Object.entries({ ...wires, ...changes }).filter(([, to]) => to).map(([from, to]) => ({ from, to: to.includes('.') && !to.startsWith('GND') ? to : `board.${to}` })) };
}

// Settings come as text: rate, bits, format (P Philips, M MSB, C PCM), how loud in percent, and the side of the microphone (1 left, 2 right).
const player = `#include "driver/i2s_std.h"
i2s_chan_handle_t tx, rx;
int rate = 16000, bits = 16, format = 'P', loud = 20, side = 1;
float angle = 0;
bool begin() {
  if (tx) { i2s_channel_disable(tx); i2s_channel_disable(rx); i2s_del_channel(tx); i2s_del_channel(rx); }
  i2s_chan_config_t channel = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
  channel.auto_clear = true;
  ESP_ERROR_CHECK(i2s_new_channel(&channel, &tx, &rx));
  const i2s_data_bit_width_t width = (i2s_data_bit_width_t)bits;
  i2s_std_config_t c = {
    .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG((uint32_t)rate),
    .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(width, I2S_SLOT_MODE_STEREO),
    .gpio_cfg = { .mclk = I2S_GPIO_UNUSED, .bclk = GPIO_NUM_26, .ws = GPIO_NUM_25, .dout = GPIO_NUM_22, .din = GPIO_NUM_33, .invert_flags = {} }
  };
  if (format == 'M') c.slot_cfg = I2S_STD_MSB_SLOT_DEFAULT_CONFIG(width, I2S_SLOT_MODE_STEREO);
  if (format == 'C') c.slot_cfg = I2S_STD_PCM_SLOT_DEFAULT_CONFIG(width, I2S_SLOT_MODE_STEREO);
  if (i2s_channel_init_std_mode(tx, &c) != ESP_OK) return false;
  c.slot_cfg.slot_mode = I2S_SLOT_MODE_MONO; c.slot_cfg.slot_mask = (i2s_std_slot_mask_t)side;   // in stereo, the first ESP32 always reads both sides
  return i2s_channel_init_std_mode(rx, &c) == ESP_OK && i2s_channel_enable(tx) == ESP_OK && i2s_channel_enable(rx) == ESP_OK;
}
void setup() { Serial.begin(115200); Serial.println("Settings?"); }
void loop() {
  if (Serial.available()) {
    rate = Serial.parseInt(); bits = Serial.parseInt(); Serial.read(); format = Serial.read(); loud = Serial.parseInt(); side = Serial.parseInt(); Serial.readStringUntil('\\n');
    Serial.println(begin() ? "ready" : "no");
  }
  if (!tx) { delay(5); return; }
  uint8_t data[512] = {};
  const int size = bits > 16 ? 4 : bits / 8 + bits % 16 / 8, count = sizeof data / size;   // 8 bits stand in 16 bits on this chip
  for (int i = 0; i < count; i += 2) {
    const int32_t value = sin(angle) * loud * 21474836.0;
    for (int n = i; n < i + 2; n++) memcpy(data + n * size, (const uint8_t *)&value + 4 - size, size);
    angle = fmod(angle + 2 * PI * 500 / rate, 2 * PI);
  }
  size_t done;
  i2s_channel_write(tx, data, sizeof data, &done, 200);
}
`;
async function play(b, settings) {
  b.all.log = '';
  const r = await b.s.run({ 'sketch.ino': player }); assert.ok(r.ok, JSON.stringify(r.errors));
  await b.until(() => b.all.log.includes('Settings?'), 'the start');
  b.s.serialIn(`${settings}\n`);
  await b.until(() => b.all.log.includes('ready'), settings);
}
const tone = view => view.tone > 490 && view.tone < 510, quiet = view => !view.on, off = view => view.off === true;
const wide = '16000 32 P 20 1', table = [
  // what, other wires, settings, the hints, what the amplifier shows
  ['all is right', {}, wide, [], tone],
  ['BCLK and LRC are swapped', { 'amp.bclk': 'D25', 'amp.lrc': 'D26' }, wide, [/^LRC and BCLK of the part "Amplifier MAX98357A" are swapped\. LRC belongs to GPIO 25, BCLK to GPIO 26\.$|^BCLK and LRC of the part "Amplifier MAX98357A" are swapped\. BCLK belongs to GPIO 26, LRC to GPIO 25\.$/], quiet],
  ['DIN is at another pin', { 'amp.din': 'D21' }, wide, [/^The part "Amplifier MAX98357A" hears nothing\. Its pin DIN must be at GPIO 22\. The sketch says so\.$/], quiet],
  ['DIN has no wire', { 'amp.din': null }, wide, [/Its pin DIN must be at GPIO 22/], quiet],
  ['the amplifier has no ground', { 'amp.gnd': null }, wide, [], off],
  ['SD at GND switches it off', { 'amp.sd': 'GND.1' }, wide, [], view => quiet(view) && /The pin SD is LOW/.test(view.warn)],
  ['SD at 3V3 plays the left side', { 'amp.sd': '3V3' }, wide, [], tone],
  ['GAIN at GND makes it louder', { 'amp.gain': 'GND.1' }, wide, [], view => tone(view) && view.loud > 25],
  ['GAIN at VIN makes it quieter', { 'amp.gain': 'VIN' }, wide, [], view => tone(view) && view.loud > 5 && view.loud < 18],
  ['100 kΩ from GAIN to GND make it the loudest', { 'amp.gain': 'r.a', 'r.b': 'GND.1' }, wide, [], view => tone(view) && view.loud > 38],
  ['100 kΩ from GAIN to VIN make it the quietest', { 'amp.gain': 'r.a', 'r.b': 'VIN' }, wide, [], view => tone(view) && view.loud > 5 && view.loud < 12],
  ['the numbers are too big', { 'amp.gain': 'GND.1' }, '16000 32 P 90 1', [], view => tone(view) && /too loud/.test(view.warn)],
  ['a rate that it does not know', {}, '22050 32 P 20 1', [/^The amplifier is not made for 22050 numbers in a second\. Take 8000, 16000, 32000, 44100 or 48000\.$/], tone],
  ['only 8 bits', {}, '16000 8 P 20 1', [/^The amplifier needs 16, 24 or 32 bits for each side\. The sketch sends 8\.$/, /wants 32 bits for each side, and the sketch uses 8/], quiet],
  ['16 bits are few for the microphone', {}, '16000 16 P 20 1', [/^The data sheet of the INMP441 wants 32 bits for each side, and the sketch uses 16\./], tone],
  ['the format MSB', {}, '16000 32 M 20 1', [/one clock apart, because the format is MSB\. It is twice as loud/, /one clock apart, because the format is MSB\. The sketch gets wrong numbers/], tone],
  ['the format PCM', {}, '16000 32 C 20 1', [/The amplifier cannot find the two sides/, /The microphone cannot find the two sides/], () => true],
  ['the sketch listens to the wrong side', {}, '16000 32 P 20 2', [/^The microphone speaks on the left side, because its pin L\/R is LOW\. But the sketch listens to the right side and gets only zeros\. Connect L\/R with 3V3\.$/], tone],
  ['the microphone speaks on the wrong side', { 'mic.lr': '3V3' }, wide, [/^The microphone speaks on the right side, because its pin L\/R is HIGH\..*Connect L\/R with GND\.$/], tone],
  ['SCK and WS are swapped', { 'mic.sck': 'D25', 'mic.ws': 'D26' }, wide, [/of the part "Microphone INMP441" are swapped/], tone],
  ['SD of the microphone is at another pin', { 'mic.sd': 'D32' }, wide, [/^The part "Microphone INMP441" does not reach the sketch\. Its pin SD must be at GPIO 33\. The sketch says so\.$/], tone]
];
test('wrong wires and wrong settings: the page says what to do', async () => {
  const b = board('t-sound');
  for (const [what, changes, settings, hints, shows] of table) {
    b.s.setCircuit(circuit(changes, undefined, [{ id: 'r', type: 'resistor', x: 0, y: 700, props: { ohms: '100000' } }]));
    await play(b, settings);
    await b.until(() => shows(b.view('amp')) && hints.every(h => b.s.hints.some(text => h.test(text))), `${what} ${JSON.stringify(b.view('amp'))}`);
    await sleep(120); await b.until(() => shows(b.view('amp')), `${what}, still so: ${JSON.stringify(b.view('amp'))}`);   // a slow computer can make a short gap
    assert.deepEqual(b.s.hints.filter(text => !hints.some(h => h.test(text))), [], what);
    b.s.stop();
  }
});

test('the microphone: 5 V, an open pin L/R, and two microphones on one side', async () => {
  const b = board('t-sound');
  b.s.setCircuit(circuit({ 'mic.vdd': 'VIN' })); await b.until(() => /needs 3\.3 V/.test(b.view('mic').warn), '5 V');
  b.s.setCircuit(circuit({ 'mic.lr': null })); await b.until(() => /Connect L\/R with GND/.test(b.view('mic').warn), 'open L/R');
  const second = lr => circuit({ 'two.sck': 'D26', 'two.ws': 'D25', 'two.sd': 'D33', 'two.lr': lr, 'two.vdd': '3V3', 'two.gnd': 'GND.2' }, undefined, [{ id: 'two', type: 'inmp441', x: 0, y: 700 }]);
  for (const [lr, hints] of [['3V3', []], ['GND.2', ['Two microphones speak on the left side of the same wire, so the sketch gets wrong numbers. Connect L/R of one of them with 3V3.']]]) {
    b.s.setCircuit(second(lr));
    await play(b, wide); await b.until(() => b.s.hints.length >= hints.length, `two microphones ${lr}`); await sleep(200);
    assert.deepEqual(b.s.hints, hints);
    b.s.stop();
  }
});

// A sketch sends its hints over TCP and the text of the Serial Monitor over stdout, so the server can read a text before a hint
// that was sent first. After a text, a test must still wait for the hint.
const hintComes = (b, text, what = `the hint "${text}"`) => b.until(() => b.s.hints.some(h => h.includes(text)), what);
// Which port a channel gets, and whose clock counts: two directions of sound, made in different ways. These are the answers of the real driver.
const both = `#include "driver/i2s_std.h"
#include "driver/i2s_pdm.h"
i2s_chan_handle_t tx, rx;
void make(int id, i2s_chan_handle_t *t, i2s_chan_handle_t *r) { i2s_chan_config_t c = I2S_CHANNEL_DEFAULT_CONFIG((i2s_port_t)id, I2S_ROLE_MASTER); i2s_new_channel(&c, t, r); }
esp_err_t begin(i2s_chan_handle_t ch, int rate, int bits, int words) {
  i2s_std_config_t s = { .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG((uint32_t)rate), .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG((i2s_data_bit_width_t)bits, (i2s_slot_mode_t)words),
    .gpio_cfg = { .mclk = I2S_GPIO_UNUSED, .bclk = GPIO_NUM_5, .ws = GPIO_NUM_18, .dout = GPIO_NUM_19, .din = GPIO_NUM_4, .invert_flags = {} } };
  return i2s_channel_init_std_mode(ch, &s);
}
esp_err_t beginPdm(i2s_chan_handle_t ch) {
#if SOC_I2S_SUPPORTS_PDM2PCM
  i2s_pdm_rx_config_t s = { .clk_cfg = I2S_PDM_RX_CLK_DEFAULT_CONFIG(16000), .slot_cfg = I2S_PDM_RX_SLOT_DEFAULT_CONFIG(I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_MONO), .gpio_cfg = { .clk = GPIO_NUM_14, .din = GPIO_NUM_4, .invert_flags = {} } };
  return i2s_channel_init_pdm_rx_mode(ch, &s);
#else
  return ESP_FAIL;
#endif
}
int speed(i2s_chan_handle_t ch, bool sends, int size) {   // thousands of steps in a second
  static uint8_t data[960];
  size_t n, all = 0;
  int best = 0;
  for (int i = 0; i < 3; i++, all = 0) {   // a busy computer makes the clock slower, never faster
    for (int k = 0; k < 12 && (sends ? i2s_channel_write(ch, data, 960, &n, 100) : i2s_channel_read(ch, data, 960, &n, 100)) == ESP_OK; k++) {}   // after a pause of the computer, up to 33 ms of sound wait in the memory. They do not count
    const uint32_t t = micros();
    while (micros() - t < 100000 && (sends ? i2s_channel_write(ch, data, 960, &n, 200) : i2s_channel_read(ch, data, 960, &n, 200)) == ESP_OK) all += n;
    best = max<int>(best, round(all / size * 1000.0 / (micros() - t)));
  }
  return best;
}
void show(const char *what, esp_err_t e, bool send = true, int size = 4) {
  i2s_chan_info_t a, b;
  i2s_channel_get_info(tx, &a); i2s_channel_get_info(rx, &b);
  Serial.printf("%s: ports %d %d, pair %d, %s", what, a.id, b.id, a.pair_chan != nullptr, e ? "no" : "ok");
  if (send) i2s_channel_enable(tx);
  if (!e) i2s_channel_enable(rx);
  Serial.printf(", out %d", send ? speed(tx, true, 4) : 0); Serial.printf(", in %d\\n", e ? 0 : speed(rx, false, size));
  if (send) i2s_channel_disable(tx);
  if (!e) i2s_channel_disable(rx);
  i2s_del_channel(tx); i2s_del_channel(rx); tx = rx = nullptr;
}
void setup() {
  Serial.begin(115200);
  make(I2S_NUM_AUTO, &tx, nullptr); begin(tx, 44100, 16, 2); make(I2S_NUM_AUTO, nullptr, &rx); show("different", begin(rx, 16000, 32, 1));
  make(I2S_NUM_AUTO, &tx, nullptr); begin(tx, 44100, 16, 2); make(I2S_NUM_AUTO, nullptr, &rx); show("the same", begin(rx, 44100, 16, 2));
  make(I2S_NUM_0, &tx, nullptr); begin(tx, 44100, 16, 2); make(I2S_NUM_0, nullptr, &rx); show("one port", begin(rx, 16000, 16, 2));
  make(I2S_NUM_0, &tx, &rx); begin(tx, 44100, 16, 2); show("together", begin(rx, 16000, 16, 2));
  make(I2S_NUM_0, &tx, &rx); begin(tx, 44100, 16, 2); show("alone", begin(rx, 44100, 16, 2), false);
  make(I2S_NUM_AUTO, &tx, nullptr); begin(tx, 44100, 16, 2); make(I2S_NUM_AUTO, nullptr, &rx); show("PDM last", beginPdm(rx), true, 2);
  make(I2S_NUM_AUTO, nullptr, &rx); esp_err_t e = beginPdm(rx); make(I2S_NUM_AUTO, &tx, nullptr); begin(tx, 44100, 16, 2); show("PDM first", e, true, 2);
  Serial.println("end");
}
void loop() { delay(10); }
`;
test('sound out and sound in at the same time: the port, the pair, and the clock', async () => {
  const b = board('t-sound-both'), oneClock = 'they share a port. So the sketch', stands = 'its clock stands still', table = {
    'ESP32 DevKit V1': [['0 1', 0, 'ok', 44, 16], ['0 0', 1, 'ok', 44, 44], ['0 0', 0, 'no', 44, 0], ['0 0', 1, 'ok', 16, 16], ['0 0', 1, 'ok', 0, 0], ['0 0', 0, 'ok', 32, 16], ['1 0', 0, 'ok', 44, 16]],
    'ESP32-S3-DevKitC-1': [['0 0', 0, 'ok', 44, 16], ['0 0', 1, 'ok', 44, 44], ['0 0', 0, 'ok', 44, 16], ['0 0', 1, 'ok', 44, 44], ['0 0', 1, 'ok', 0, 0], ['0 0', 0, 'ok', 44, 16], ['0 0', 0, 'ok', 44, 16]]
  }, hints = { 'ESP32 DevKit V1': [`${oneClock} sends 16000`, 'need exactly the same settings and pins', 'So the sketch sends 32000 numbers in a second, not 44100. Start the PDM microphone before the speaker'], 'ESP32-S3-DevKitC-1': [`${oneClock} gets 44100`] };
  for (const [model, rows] of Object.entries(table)) {
    b.s.setCircuit({ parts: [{ id: 'board', type: 'board', x: 0, y: 0, props: { model } }], wires: [] }); b.all.log = '';
    const r = await b.s.run({ 'sketch.ino': both }); assert.ok(r.ok, JSON.stringify(r.errors));
    await b.until(() => /^end/m.test(b.all.log), model, real ? 120000 : 30000);
    const said = [...b.all.log.matchAll(/: ports (\d \d), pair (\d), (ok|no), out (\d+), in (\d+)/g)].map(m => m.slice(1));
    assert.equal(said.length, rows.length, b.all.log);
    rows.forEach(([ports, pair, ok, out, into], i) => {
      assert.deepEqual(said[i].slice(0, 3), [ports, String(pair), ok], `${model} ${i}`);
      for (const [is, want] of [[+said[i][3], out], [+said[i][4], into]]) assert.ok(Math.abs(is - want) <= Math.ceil(want * 0.08), `${model} ${i}: ${said[i]}`);   // a busy computer makes the clock a little slower
    });
    for (const text of [stands, ...(real ? [] : hints[model])]) await hintComes(b, text, `${model}: ${text}`);
    b.s.stop();
  }
});

if (!real) test('ESP_I2S.h: 24 bits, a recording that is too long, and a pin that is taken away', async () => {
  const b = board('t-sound-library');
  b.s.setCircuit(circuit());
  const r = await b.s.run({ 'sketch.ino': `#include <ESP_I2S.h>
I2SClass I2S;
void setup() {
  Serial.begin(115200);
  I2S.setPins(26, 25, 22, 33);
  Serial.printf("24 bits: %d", I2S.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_24BIT, I2S_SLOT_MODE_MONO));
  Serial.printf(", end: %d\\n", I2S.end());
  I2SClass other;
  other.setPins(26, 25, 22, 33);
  Serial.printf("32 bits: %d\\n", other.begin(I2S_MODE_STD, 16000, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO));
  size_t size = 5;
  uint8_t *wav = other.recordWAV(60, &size);
  Serial.printf("a minute: %d, %u\\n", wav != NULL, (unsigned)size);
  wav = other.recordWAV(1, &size);
  Serial.printf("a second: %d, %u\\n", wav != NULL, (unsigned)size);
  free(wav);
  int32_t numbers[64] = {};
  Serial.printf("write: %u\\n", (unsigned)other.write((uint8_t *)numbers, sizeof numbers));
  pinMode(26, OUTPUT);
  Serial.printf("write after pinMode: %u\\n", (unsigned)other.write((uint8_t *)numbers, sizeof numbers));
}
void loop() { delay(10); }
` });
  assert.ok(r.ok, JSON.stringify(r.errors));
  await b.until(() => b.all.log.includes('write after pinMode:'), 'the end of setup()');
  assert.match(b.all.log, /24 bits: 0, end: 0\r?\n32 bits: 1\r?\na minute: 0, 0\r?\na second: 1, 64044\r?\nwrite: 256\r?\nwrite after pinMode: 0/);
  for (const text of ['I2S does not start with 24 bits', 'recordWAV(60) needs 3750 KB of memory in one piece', 'GPIO 26']) await hintComes(b, text);
});

if (!real) test('the older driver and the newer one do not go together, and nothing works before the install', async () => {   // as real firmware, it crashes
  const b = board('t-sound-older');
  b.s.setCircuit(circuit());
  const r = await b.s.run({ 'sketch.ino': `#include "driver/i2s.h"
#include "driver/i2s_std.h"
void setup() {
  Serial.begin(115200);
  size_t done = 0;
  int16_t numbers[64] = {};
  Serial.printf("early: %d\\n", i2s_write(I2S_NUM_0, numbers, sizeof numbers, &done, 10) == ESP_OK);
  i2s_config_t c = {};
  c.mode = (i2s_mode_t)(I2S_MODE_MASTER | I2S_MODE_TX);
  c.sample_rate = 16000; c.bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT; c.communication_format = I2S_COMM_FORMAT_STAND_I2S;
  c.dma_buf_count = 4; c.dma_buf_len = 128;
  Serial.printf("install: %s\\n", esp_err_to_name(i2s_driver_install(I2S_NUM_0, &c, 0, NULL)));
  Serial.printf("without pins: %d\\n", i2s_write(I2S_NUM_0, numbers, sizeof numbers, &done, 100) == ESP_OK);
  i2s_chan_config_t channel = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_1, I2S_ROLE_MASTER);
  i2s_chan_handle_t tx;
  Serial.printf("the newer one: %d\\n", i2s_new_channel(&channel, &tx, NULL) == ESP_OK);
}
void loop() { delay(10); }
` });
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.ok(r.warnings.some(w => /belongs to the older driver for sound/.test(w.text)), JSON.stringify(r.warnings));
  await b.until(() => b.all.log.includes('the newer one:'), 'the end of setup()');
  assert.match(b.all.log, /early: 0\r?\ninstall: ESP_OK\r?\nwithout pins: 1\r?\nthe newer one: 0/);
  for (const text of ['i2s_write() is called before i2s_driver_install(). On the board this is a crash.', 'Call i2s_set_pin()', 'but not both']) await hintComes(b, text);
});
