// The port of the board in real hardware mode, without the chip: the line, the port with a pretended board, an upload into a pretended chip, and
// the small programs for the Arduino IDE. The same with the chip is in chip-port.mjs, which "node test/run.mjs --real" starts.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, afterEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inflateSync } from 'node:zlib';

// The tests have folders of their own for the keys, for the Arduino IDE and for its sketches. So nothing of the person at this computer changes. Port 0 is any free one.
const folder = mkdtempSync(join(tmpdir(), 'simulator-')), book = join(folder, 'my sketches'), arduino = join(folder, 'arduino'), key = 'blue-house-42';
Object.assign(process.env, { SIMULATOR_DATA: join(folder, 'data'), SIMULATOR_ENGINE: join(folder, 'engine'), SIMULATOR_PORTS: '0', SIMULATOR_HOST: '', ARDUINO_DIRECTORIES_USER: book, ARDUINO_DIRECTORIES_DATA: arduino, ARDUINO_CLI: join(folder, 'nothing') });
mkdirSync(join(folder, 'data', 'secrets'), { recursive: true });
writeFileSync(join(folder, 'data', 'secrets', 'arduino_secrets.h'), `#define SECRET_OPTIONAL_PASS "${key}"\n`);
const { BAUD, Client, DTR_OFF, DTR_ON, Line, order, PROGRAM, RTS_OFF, RTS_ON } = await import('../server/ide/line.mjs');
const { upload } = await import('../server/ide/loader.mjs'), { boardAt, sendProgram } = await import('../server/ide/program.mjs'), { boards } = await import('../parts/boards/index.mjs'), { Port } = await import('../server/real/port.mjs'), platform = await import('../server/real/platform.mjs');
const { loadSecrets } = await import('../server/secrets.mjs'), { closeBoards, serve } = await import('../server/http.mjs');

const sleep = ms => new Promise(ok => setTimeout(ok, ms)), ports = [], programs = [];
async function until(what, right, ms = 10000) { for (const end = Date.now() + ms; !right(); await sleep(10)) assert.ok(Date.now() < end, `waited too long: ${what}`); }
afterEach(() => { for (const p of ports.splice(0)) p.close(); for (const p of programs.splice(0)) p.kill(); });
after(async () => { await closeBoards(); rmSync(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); });

/** A pretended chip. It answers like the program in the ROM of the ESP32 that receives uploads. trouble: { number of a block: [error, how often] }. */
class Rom {
  constructor(say) { Object.assign(this, { say, flash: Buffer.alloc(4 << 20, 0xff), packet: null, escaped: false, trouble: {}, blocks: 0 }); }
  hear(bytes) {
    for (const b of bytes) {
      if (b === 0xc0) { if (this.packet?.length) { const p = Buffer.from(this.packet); this.packet = null; this.command(p[1], p.subarray(8, 8 + p.readUInt16LE(2)), p.readUInt32LE(4)); } else this.packet = []; }
      else if (this.packet && b === 0xdb) this.escaped = true;
      else if (this.packet) { this.packet.push(this.escaped ? { 0xdc: 0xc0, 0xdd: 0xdb }[b] : b); this.escaped = false; }
    }
  }
  answer(command, error = 0, text = '') {
    const body = [...Buffer.from(text), +!!error, error, 0, 0];
    this.say(Buffer.from([0xc0, ...[1, command, body.length, 0, 0, 0, 0, 0, ...body].flatMap(b => ({ 0xc0: [0xdb, 0xdc], 0xdb: [0xdb, 0xdd] }[b] || [b])), 0xc0]));
  }
  command(command, data, check) {
    const word = n => data.readUInt32LE(4 * n);
    if (command === 0x08) for (let i = 0; i < 8; i++) this.answer(command);
    else if (command === 0x10) { Object.assign(this, { count: word(1), at: word(3), small: [] }); this.answer(command); }
    else if (command === 0x11) {
      const piece = data.subarray(16), wrong = this.trouble[word(1)];
      this.blocks++;
      if (wrong && wrong[1]-- > 0) return this.answer(command, wrong[0]);
      if (piece.length !== word(0) || word(1) !== this.small.length || piece.reduce((sum, b) => sum ^ b, 0xef) !== check) return this.answer(command, 7);
      if (this.small.push(piece) === this.count) inflateSync(Buffer.concat(this.small)).copy(this.flash, this.at);
      this.answer(command);
    } else if (command === 0x13) this.answer(command, 0, createHash('md5').update(this.flash.subarray(word(0), word(0) + word(1))).digest('hex'));
    else this.answer(command);
  }
}
/** A port with a pretended board. did: what the board had to do. seen: what the page showed. got: the bytes that came to its serial port. */
async function made(kind = 'devkit-v1') {
  const secrets = await loadSecrets('my-lamp'), b = { did: [], seen: [], got: [], speed: 115200 };
  b.port = new Port({
    kind: () => kind, load: kind === 'devkit-v1' ? null : async files => { b.did.push('load'); if (b.refuses) throw new Error(b.refuses); b.files = files; },
    name: () => 'my-lamp', off: () => b.did.push('off'), speed: () => b.speed, cover: () => secrets.coverStream(), changed: () => { if (b.port.state.upload !== b.seen.at(-1)) b.seen.push(b.port.state.upload); },
    start: async forUpload => { b.did.push(forUpload ? 'upload' : 'start'); b.port.started(); if (forUpload) setTimeout(() => b.port.hear(Buffer.from('rst:0x1 (POWERON_RESET)\r\nwaiting for download\r\n')), 10); },
    write: d => { b.got.push(d); b.rom.hear(d); }
  });
  b.rom = new Rom(d => b.port.hear(d));
  ports.push(await b.port.open());
  b.text = () => Buffer.concat(b.got).toString();
  return b;
}
/** Somebody listens at the port, like a Serial Monitor. */
async function listen(b, baud) { const heard = [], c = await Client.open(b.port.address, { baud, data: d => heard.push(Buffer.from(d)) }); return Object.assign(c, { bytes: () => Buffer.concat(heard), text: () => Buffer.concat(heard).toString() }); }
const firmware = [{ at: 0x1000, name: 'the start program', data: randomBytes(18000) }, { at: 0x8000, name: 'the table', data: randomBytes(3072) }, { at: 0xe000, name: 'an empty note', data: Buffer.alloc(8192, 0xff) }, { at: 0x10000, name: 'the sketch', data: Buffer.concat([randomBytes(60000), Buffer.alloc(40000, 0xc0), Buffer.alloc(9000, 0xdb)]) }];
const arrived = (rom, pieces = firmware) => { for (const { at, data, name } of pieces) assert.ok(rom.flash.subarray(at, at + data.length).equals(data), `${name} is in the flash memory`); };

test('the line: every byte and every order arrives, in the same order, also in small pieces', () => {
  const heard = [], sent = [], all = Buffer.from([...Array(256).keys(), 255, 255, 240, 250]), hear = { data: d => heard.push(...d), order: (number, text) => heard.push(`order ${number}: ${[...text]}`) };
  const near = new Line(b => sent.push(b), hear), far = new Line(b => sent.push(b), hear);
  near.write(all); sent.push(order(BAUD, 0, 255, 255, 1)); near.write(Buffer.from([255])); sent.push(order(5, 11));
  for (const b of Buffer.concat(sent.splice(0))) far.hear(Buffer.from([b]));
  assert.deepEqual(heard, [...all, 'order 1: 0,255,255,1', 255, 'order 5: 11']);
  // Two ends that agree on something must not thank each other forever.
  near.say(251, 44);
  let rounds = 0;
  for (let to = far; sent.length; to = to === far ? near : far) { to.hear(Buffer.concat(sent.splice(0))); assert.ok(++rounds < 5); }
  assert.ok(near.agreed.has('251 44') && far.agreed.has('253 44'));
});

test('an upload arrives in the flash memory, and a second one writes only what is new', async () => {
  const b = await made(), said = [];
  await upload(b.port.address, firmware, t => said.push(t));
  arrived(b.rom); assert.deepEqual(b.did, ['off', 'upload', 'off', 'start']); assert.equal(said.at(-1), 'Done. The board starts the new sketch.');
  await until('the upload is over', () => !b.port.state.used); assert.deepEqual(b.seen, ['', 'runs', '']); assert.deepEqual(b.port.state, { address: b.port.address, used: false, upload: '' });
  const { blocks } = b.rom, next = firmware.with(3, { ...firmware[3], data: Buffer.from('a small new sketch') }); said.length = 0;
  await upload(b.port.address, next, t => said.push(t));
  arrived(b.rom, next); assert.equal(b.rom.blocks, blocks + 1); assert.equal(said.filter(t => t.endsWith('is already there.')).length, 3);
});

test('bytes get lost on the way: the block comes again. When it never works, the upload says why', async () => {
  const b = await made();
  b.rom.trouble = { 3: [7, 1], 8: [5, 3], 50: [7, 2] };
  await upload(b.port.address, firmware); arrived(b.rom);
  b.rom.trouble = { 5: [7, 99] }; b.rom.flash.fill(0);
  await assert.rejects(upload(b.port.address, firmware), /The board stopped the upload: some bytes were wrong on the way\./);
  assert.equal(b.rom.trouble[5][1], 95, 'four tries');
  b.rom.trouble = { 2: [8, 99] };   // another error does not go away with a second try
  await assert.rejects(upload(b.port.address, firmware), /the flash memory was not written right/); assert.equal(b.rom.trouble[2][1], 98);
  b.rom.trouble = {}; await upload(b.port.address, firmware); arrived(b.rom);
});

test('an upload that breaks: the board waits, and the page says so until somebody helps', async () => {
  const b = await made(), broken = { upload: 'waits', address: b.port.address };
  await assert.rejects(upload(b.port.address, firmware, t => { if (t.includes('sketch') && t.includes('30 %')) b.port.drop(); }), /The port was closed|gives no answer/);
  await until('the page shows it', () => b.seen.at(-1) === 'waits');
  const monitor = await listen(b); assert.deepEqual(b.port.state, { ...broken, used: true }, 'a Serial Monitor is no upload');
  await monitor.close(); await until('it has gone', () => !b.port.state.used);
  const other = await listen(b); b.port.interrupt(); await until('EN in the page ends it', () => other.gone); assert.equal(b.port.state.upload, '');
  await upload(b.port.address, firmware); arrived(b.rom);
});

test('a Serial Monitor: text in both directions, stars in place of the keys, and nonsense at the wrong speed', async () => {
  const b = await made(), m = await listen(b);
  assert.equal(String(b.port.hear(Buffer.from('Hello\n'))), 'Hello\n', 'the page gets it, too');
  b.port.hear(Buffer.from('my key is blue-ho')); b.port.hear(Buffer.from('use-42.\n'));
  await until('the text', () => m.text().endsWith('.\n')); assert.equal(m.text(), `Hello\nmy key is ${'*'.repeat(key.length)}.\n`);
  m.write(Buffer.from('on\n')); await until('the board hears it', () => b.text() === 'on\n');
  b.speed = 9600; const before = m.bytes().length;
  b.port.hear(Buffer.from('temperature: 21\n')); await until('nonsense', () => m.bytes().length > before); assert.ok(!m.text().includes('temperature'));
  m.write(Buffer.from('off\n')); await sleep(50); assert.ok(!b.text().includes('off'));
  await m.baud(9600); b.port.hear(Buffer.from('temperature: 22\n')); await until('the right speed', () => m.text().includes('temperature: 22\n'));
  await m.close();
  // In an upload every byte counts, also when it looks like a key. And it is not for the Serial Monitor in the page.
  const u = await listen(b); await u.control(RTS_ON); await u.control(DTR_ON); await u.control(RTS_OFF);
  assert.equal(b.port.state.upload, 'runs'); assert.equal(b.port.hear(Buffer.from(key)), null); await until('the exact bytes', () => u.text().endsWith(key)); await u.close();
});

test('DTR and RTS switch the board like the two transistors on a real one', async () => {
  const b = await made(), c = await listen(b), did = async (...values) => { b.did.length = 0; for (const v of values) await c.control(v); return b.did.join(' '); };
  assert.equal(await did(DTR_ON, RTS_ON), '', 'a Serial Monitor that holds both does not disturb the board');
  assert.equal(await did(DTR_OFF), 'off'); assert.equal(await did(RTS_OFF), 'start');
  assert.equal(await did(RTS_ON, DTR_ON, RTS_OFF, DTR_OFF), 'off upload'); assert.equal(b.port.state.upload, 'runs');
  assert.equal(await did(RTS_ON, RTS_OFF), 'off start'); assert.equal(b.port.state.upload, '');
  assert.equal(await did(RTS_ON, DTR_ON), 'off'); await until('both together let it go after a moment', () => b.did.join(' ') === 'off start');
  assert.equal(await did(DTR_OFF), 'off'); await c.close(); await until('nobody holds it any more', () => b.did.join(' ') === 'off start');
});

test('the port is only for this computer, for one program at a time, and never for a web page', async () => {
  const b = await made(), at = `http://127.0.0.1:${b.port.number}`;
  assert.equal(b.port.server.address().address, '127.0.0.1');
  await assert.rejects(fetch(at)); await assert.rejects(fetch(at, { method: 'POST', body: Buffer.from([255, 251, 44]) }));
  assert.equal(await new Promise(ok => { let got = ''; const s = connect(b.port.number, '127.0.0.1', () => s.write('hello')); s.on('data', d => { got += d; }); s.on('error', () => {}); s.on('close', () => ok(got)); }), '');
  assert.deepEqual([b.did, b.got, b.port.state.used], [[], [], false]);
  const first = await listen(b); await assert.rejects(Client.open(b.port.address), /The port was closed/);
  await assert.rejects(upload(b.port.address, firmware), /Another program uses the port of the board/);
  first.write(Buffer.from('still here')); await until('the first one stays', () => b.text() === 'still here');
  await assert.rejects(new Port({ name: () => '' }).open([b.port.number]), /are in use/);
  b.port.close(); await until('closing the port sends everybody away', () => first.gone);
});

// ---------- boards without a boot loader ----------
test('a board without a boot loader gets the whole program, and DTR and RTS do nothing', async () => {
  const b = await made('pico-w'), program = Buffer.concat([randomBytes(300000), Buffer.alloc(5000, 0xff)]), elf = randomBytes(900000), said = [];
  assert.equal(await boardAt(b.port.address), 'pico-w');
  await sendProgram(b.port.address, 'pico-w', [program, elf], t => said.push(t));
  assert.ok(b.files[0].equals(program) && b.files[1].equals(elf)); assert.deepEqual(b.did, ['load']); assert.deepEqual(b.got, [], 'the sketch hears nothing of it');
  assert.deepEqual([b.seen.includes('runs'), b.port.state.upload], [true, '']); assert.match(said.at(-1), /starts the new sketch/);
  await assert.rejects(sendProgram(b.port.address, 'uno-r3', [program, elf]), /built for the board "uno-r3".*shows the board "pico-w"/);
  b.refuses = 'The disk is full.'; await assert.rejects(sendProgram(b.port.address, 'pico-w', [program, elf]), /The disk is full\./); assert.equal(b.port.state.upload, '');
  b.did.length = 0; const c = await listen(b); for (const v of [DTR_ON, RTS_ON, DTR_OFF, RTS_OFF]) await c.control(v);
  c.write(Buffer.from('hello')); await until('the sketch hears it', () => b.text() === 'hello'); assert.deepEqual(b.did, []);
});

test('half of a program changes nothing, and the next upload works', async () => {
  const b = await made('uno-r3'), program = randomBytes(5000), c = await listen(b), order_ = text => c.ask(PROGRAM, ...Buffer.from(text)).then(String);
  assert.equal(await order_(JSON.stringify({ board: 'uno-r3', sizes: [5000, 10], sha256: 'x' })), ''); c.write(program); assert.match(await order_(''), /did not come completely/);
  assert.match(await order_(JSON.stringify({ board: 'uno-r3', sizes: [500000000, 10], sha256: 'x' })), /too big/); assert.match(await order_('nonsense'), /JSON/);
  await order_(JSON.stringify({ board: 'uno-r3', sizes: [5000, 10], sha256: 'x' })); c.write(program.subarray(0, 100)); await until('it comes', () => b.port.state.upload === 'runs'); await c.close(); await until('the port is free', () => !b.port.state.used && b.port.state.upload === '');
  await sendProgram(b.port.address, 'uno-r3', [program, Buffer.from('elf')]); assert.ok(b.files[0].equals(program)); assert.deepEqual(b.did, ['load']);
  const esp = await made(), d = await listen(esp); assert.match(String(await d.ask(PROGRAM, ...Buffer.from('{}'))), /in another way/);
});

// ---------- the Arduino IDE ----------
const official = join(arduino, 'packages', 'esp32', 'hardware', 'esp32', '3.3.7'), mine = join(book, 'hardware', 'tuts-esp32-simulator', 'esp32'), open = file => readFileSync(join(mine, file), 'utf8');
/** One of the programs in the board package, as the Arduino IDE starts it. */
function start(file, ...args) {
  const child = spawn(process.execPath, [join(mine, file), ...args], { stdio: ['pipe', 'pipe', 'pipe'] }), said = [], over = new Promise(ok => child.on('close', ok));
  let text = ''; for (const s of [child.stdout, child.stderr]) s.on('data', d => { text += d; });
  programs.push(child); createInterface({ input: child.stdout }).on('line', l => { try { said.push(JSON.parse(l)); } catch { /* text for a person */ } });
  return { child, over, text: () => text, tell: line => child.stdin.write(`${line}\n`), async next(type) { await until(`${file} says ${type}: ${JSON.stringify(said)}`, () => said.some(s => s.eventType === type)); return said.splice(said.findIndex(s => s.eventType === type), 1)[0]; } };
}

test('without the ESP32 package, the page says what to do first', async () => {
  const { there, trouble } = await platform.add();
  assert.equal(there, false); assert.match(trouble, /does not have the ESP32 package.*Boards Manager/); assert.ok(!existsSync(join(book, 'hardware')));
  await platform.refresh(); assert.ok(!existsSync(join(book, 'hardware')), 'only a click makes the folder');
});

test('the board package: the settings of the real board, our upload, and nothing of the other boards', async () => {
  mkdirSync(official, { recursive: true });
  const real = 'esp32doit-devkit-v1';
  writeFileSync(join(official, 'boards.txt'), ['menu.UploadSpeed=Upload Speed', 'menu.FlashFreq=Flash Frequency', 'menu.PSRAM=PSRAM', 'other.name=Another board', 'other.build.core=esp32', `${real}.name=A real board`, `${real}.bootloader.tool=esptool_py`, `${real}.upload.tool=esptool_py`, `${real}.upload.maximum_data_size=327680`,
    `${real}.build.core=esp32`, `${real}.build.variant=someVariant`, `${real}.build.board=SOME_BOARD`, `${real}.menu.FlashFreq.80=80MHz`, `${real}.menu.UploadSpeed.921600=921600`].join('\r\n'));
  writeFileSync(join(official, 'platform.txt'), 'name=ESP32 Arduino\nversion=3.3.7\n# {runtime.platform.path} in a comment\ntools.table.cmd="{runtime.platform.path}/tools/table"\ncompiler.flags=-Os\n');
  mkdirSync(join(book, 'hardware', 'another-package'), { recursive: true });
  const added = await platform.add();   // "~" is the home folder. In a container, and on most Windows computers, the folder of this test is in there
  assert.deepEqual({ ...added, folder: added.folder.replace(/^~/, () => homedir()) }, { there: true, name: 'ESP32 DevKit V1 (simulated)', folder: join(book, 'hardware', 'tuts-esp32-simulator'), trouble: '' });
  const boards = open('boards.txt').split('\n'), rules = open('platform.txt').split('\n'), value = (list, name) => list.find(l => l.startsWith(`${name}=`))?.slice(name.length + 1);
  for (const [name, is] of Object.entries({ name: 'ESP32 DevKit V1 (simulated)', 'build.core': 'esp32:esp32', 'build.variant': 'esp32:someVariant', 'build.board': 'SOME_BOARD', 'bootloader.tool': 'esp32:esptool_py', 'upload.tool.default': 'simulator', 'upload.maximum_data_size': '327680', 'upload_port.simulated': 'devkit-v1', 'menu.FlashFreq.80': '80MHz', 'menu.PartitionScheme.huge_app.upload.maximum_size': '3145728' })) assert.equal(value(boards, `devkit-v1.${name}`), is, name);
  assert.ok(!boards.some(l => /UploadSpeed|other|PSRAM|esp32doit|\r/.test(l)), 'nothing that does not work here');
  assert.equal(value(rules, 'tools.table.cmd'), '"{build.core.platform.path}/tools/table"'); assert.ok(!rules.some(l => l.includes('{runtime.platform.path}') || l.startsWith('compiler.flags')));
  for (const [name, file] of [['pluggable_discovery.simulator.pattern', 'discovery.mjs'], ['pluggable_monitor.pattern.simulator', 'monitor.mjs'], ['tools.simulator.upload.pattern', 'upload.mjs']]) assert.ok(value(rules, name).includes(`"${join(mine, file)}"`) && existsSync(join(mine, file)), name);
  // Nothing has changed: the files keep their age. After an update of the simulator or of the ESP32 package, they become new.
  const time = () => statSync(join(mine, 'boards.txt')).mtimeMs, age = time();
  await sleep(20); await platform.refresh(); assert.equal(time(), age);
  writeFileSync(join(official, 'boards.txt'), readFileSync(join(official, 'boards.txt'), 'utf8').replace('SOME_BOARD', 'NEW_BOARD')); await platform.refresh(); assert.ok(open('boards.txt').includes('build.board=NEW_BOARD'));
});

test('the board package for a board of another family: its own folder, without the USB numbers and the upload of the real board', async () => {
  const wifi = boards.get('Raspberry Pi Pico W'), there = join(book, 'hardware', 'tuts-esp32-simulator', 'rp2040'), { there: before, trouble } = await platform.add(wifi);
  assert.equal(before, false); assert.match(trouble, /does not have the package for the Raspberry Pi Pico boards.*package_rp2040_index\.json/); assert.ok(!existsSync(there));
  const pico = join(arduino, 'packages', 'rp2040', 'hardware', 'rp2040', '6.5.0'), id = 'rpipicow'; mkdirSync(pico, { recursive: true });
  writeFileSync(join(pico, 'boards.txt'), ['menu.flash=Flash Size', 'menu.uploadmethod=Upload Method', `${id}.name=Raspberry Pi Pico W`, `${id}.vid.0=0x2e8a`, `${id}.upload_port.0.vid=0x2e8a`, `${id}.upload.maximum_size=2097152`, `${id}.upload.wait_for_upload_port=true`, `${id}.build.core=rp2040`, `${id}.build.variant=rpipicow`,
    `${id}.menu.flash.2097152_0=2MB (no FS)`, `${id}.menu.uploadmethod.default=Default (UF2)`, `${id}.menu.uploadmethod.default.build.ram_length=256k`, `${id}.menu.uploadmethod.default.upload.tool=uf2conv`, `${id}.menu.uploadmethod.picotool=Picotool`, `${id}.menu.uploadmethod.picotool.build.ram_length=1k`].join('\n'));
  writeFileSync(join(pico, 'platform.txt'), 'pluggable_discovery.rp2040.pattern="{runtime.platform.path}/tools/discovery.py"\ntools.uf2conv.upload.pattern="{runtime.platform.path}/tools/uf2conv.py"\nrecipe.hooks.sketch.prebuild.pattern="{runtime.platform.path}/tools/signing.py"\n');
  assert.deepEqual([(await platform.add(wifi)).trouble, (await platform.state(wifi)).name], ['', 'Raspberry Pi Pico W (simulated)']);
  const list = readFileSync(join(there, 'boards.txt'), 'utf8').split('\n').filter(l => /^(menu|pico-w)\./.test(l)), rules = readFileSync(join(there, 'platform.txt'), 'utf8');
  assert.deepEqual(list, ['menu.flash=Flash Size', 'pico-w.name=Raspberry Pi Pico W (simulated)', 'pico-w.upload_port.simulated=pico-w', 'pico-w.upload.tool.default=simulator', 'pico-w.upload.tool.simulator=simulator', 'pico-w.build.simulator=pico-w', 'pico-w.upload.maximum_size=2097152', 'pico-w.build.core=rp2040:rp2040', 'pico-w.build.variant=rp2040:rpipicow', 'pico-w.menu.flash.2097152_0=2MB (no FS)', 'pico-w.build.ram_length=256k']);
  assert.ok(rules.includes('recipe.hooks.sketch.prebuild.pattern="{build.core.platform.path}/tools/signing.py"') && !/discovery\.py|uf2conv/.test(rules));
  // One discovery program finds the ports of all families, because the Arduino IDE starts only one of them
  const b = await made('pico-w'), d = start('discovery.mjs'); d.tell('HELLO 1 "test"'); await d.next('hello'); d.tell('LIST'); assert.deepEqual((await d.next('list')).ports.map(p => p.properties.simulated), ['pico-w']); assert.deepEqual(readdirSync(join(there, 'ports')), [`${b.port.number}.json`]);
  const build = join(folder, 'build for a pico'); mkdirSync(build); writeFileSync(join(build, 'lamp.ino.bin'), 'program'); writeFileSync(join(build, 'lamp.ino.elf'), 'names');
  const good = start('upload.mjs', b.port.address, build, 'lamp.ino', 'pico-w'); assert.equal(await good.over, 0, good.text()); assert.deepEqual(b.files.map(String), ['program', 'names']);
  for (const [args, says] of [[['lamp.ino', 'devkit-v1'], /lamp\.ino\.bootloader\.bin is missing/], [['lamp.ino', 'nano'], /built for the board "nano".*shows the board "pico-w"/], [['other.ino', 'pico-w'], /other\.ino\.bin is missing/]]) { const bad = start('upload.mjs', b.port.address, build, ...args); assert.equal(await bad.over, 1); assert.match(bad.text(), says); }
});

test('the list of ports of the Arduino IDE: it finds an open port by itself, and loses it when the port is closed', async () => {
  const d = start('discovery.mjs'), b = await made();
  d.tell('HELLO 1 "test"'); assert.deepEqual(await d.next('hello'), { eventType: 'hello', message: 'OK', protocolVersion: 1 });
  writeFileSync(join(mine, 'ports', '1.json'), JSON.stringify({ address: 'rfc2217://127.0.0.1:1', name: 'gone', board: 'devkit-v1', process: 2 ** 30 }));   // its simulator has ended without a goodbye
  writeFileSync(join(mine, 'ports', '2.json'), '{"address": "rfc22');                                                                                             // half written
  d.tell('START_SYNC'); await d.next('start_sync');
  const { port } = await d.next('add'); assert.deepEqual([port.address, port.label, port.protocol, port.properties.simulated], [b.port.address, 'my-lamp', 'simulator', 'devkit-v1']);
  d.tell('LIST'); assert.equal((await d.next('list')).ports.filter(p => p.address === b.port.address).length, 1);
  b.port.close(); assert.equal((await d.next('remove')).port.address, b.port.address);
  d.tell('NONSENSE'); assert.equal((await d.next('command_error')).error, true);
  d.tell('QUIT'); await d.next('quit'); assert.equal(await d.over, 0);
  for (const f of ['1.json', '2.json']) rmSync(join(mine, 'ports', f));
});

test('the Serial Monitor of the Arduino IDE', async t => {
  const m = start('monitor.mjs'), b = await made(), heard = []; b.speed = 9600;
  const door = createServer(s => { door.guest = s; s.on('error', () => {}); s.on('data', d => heard.push(d)); }).listen(0, '127.0.0.1'); await new Promise(ok => door.once('listening', ok));
  t.after(() => { door.guest?.destroy(); door.close(); });   // also after a failed test, or the run would never end
  const at = `127.0.0.1:${door.address().port}`;
  m.tell('HELLO 1 "test"'); await m.next('hello'); m.tell('DESCRIBE'); assert.ok((await m.next('describe')).port_description.configuration_parameters.baudrate.value.includes('9600'));
  m.tell('CONFIGURE baudrate 9600'); await m.next('configure'); m.tell('CONFIGURE baudrate 12'); assert.match((await m.next('configure')).message, /invalid value/);
  m.tell(`OPEN ${at} rfc2217://127.0.0.1:9`); assert.match((await m.next('open')).message, /The port is closed\. Start the simulator/);
  m.tell(`OPEN ${at} ${b.port.address}`); assert.equal((await m.next('open')).message, 'OK');
  b.port.hear(Buffer.from('It is 21 degrees.\n')); await until('the IDE gets the text', () => String(Buffer.concat(heard)) === 'It is 21 degrees.\n');
  door.guest.write('on\n'); await until('the board gets the text', () => b.text() === 'on\n');
  b.port.close(); assert.match((await m.next('port_closed')).message, /was closed/);
  m.tell('QUIT'); assert.equal(await m.over, 0);
});

test('the button "Upload" of the Arduino IDE', async () => {
  const b = await made(), build = join(folder, 'build of a sketch'); mkdirSync(build);
  for (const [end, { data }] of [['.bootloader.bin', firmware[0]], ['.partitions.bin', firmware[1]], ['.bin', firmware[3]]]) writeFileSync(join(build, `lamp.ino${end}`), data);
  const good = start('upload.mjs', b.port.address, build, 'lamp.ino'); assert.equal(await good.over, 0, good.text()); assert.match(good.text(), /Writing the sketch at 0x00010000\.\.\. 100 %[^]*Done\. The board starts the new sketch\./); arrived(b.rom);
  for (const [args, says] of [[['/dev/cu.usbserial-1', build, 'lamp.ino'], /is not a simulated board/], [['rfc2217://127.0.0.1:9', build, 'lamp.ino'], /The port of the simulated board is closed/], [[b.port.address, build, 'other.ino'], /The file other\.ino\.bootloader\.bin is missing/]]) {
    const bad = start('upload.mjs', ...args); assert.equal(await bad.over, 1); assert.match(bad.text(), says);
  }
});

test('removing the package takes only our folder away, and a folder that cannot be written is told', async () => {
  const { there, trouble } = await platform.remove(); assert.deepEqual([there, trouble], [false, '']); assert.deepEqual(readdirSync(join(book, 'hardware')), ['another-package']);
  writeFileSync(join(book, 'hardware', 'tuts-esp32-simulator'), 'somebody has a file with this name');
  assert.match((await platform.add()).trouble, /The simulator cannot write into the folder/);
  rmSync(join(book, 'hardware'), { recursive: true }); await platform.add(); await platform.remove(); assert.ok(!existsSync(join(book, 'hardware')), 'also the empty folder around it goes');
});

test('the page asks for the port: only with real hardware mode, and never in a container', async t => {
  const server = await serve(0), ask = (action, more) => fetch(`http://127.0.0.1:${server.address().port}/api/do`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session: 'port-test', project: '01-blink', folder: 'examples', action, ...more }) }).then(async r => [r.status, await r.json()]);
  t.after(() => { server.close(); server.closeAllConnections(); });
  assert.match((await ask('port', { on: true }))[1].error, /Real hardware mode is not complete on this computer/); assert.equal((await ask('port', { on: false }))[0], 200);
  assert.deepEqual((await ask('ide'))[1].there, false); assert.deepEqual((await ask('ide', { do: 'add' }))[1].there, true); assert.ok(existsSync(join(mine, 'boards.txt'))); assert.deepEqual((await ask('ide', { do: 'remove' }))[1].there, false);
  const code = `import(${JSON.stringify(new URL('../server/http.mjs', import.meta.url).href)}).then(async ({ serve }) => { const s = await serve(0), r = await fetch('http://' + (s.address().family === 'IPv6' ? '[::1]:' : '127.0.0.1:') + s.address().port + '/api/do', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"session":"x","action":"port","on":true}' }); console.log(await r.text()); process.exit(); })`;
  const inside = spawn(process.execPath, ['-e', code], { cwd: fileURLToPath(new URL('..', import.meta.url)), env: { ...process.env, SIMULATOR_HOST: 'localhost' }, stdio: ['ignore', 'pipe', 'inherit'] }); let text = ''; inside.stdout.on('data', d => { text += d; });
  await new Promise(ok => inside.on('close', ok)); assert.match(text, /runs in a container/);
});
