// Real hardware mode: LittleFS and SPIFFS are inside of the emulated flash memory. The page and the other mode have the same files in a
// folder, see server/files.mjs. The two small programs of the ESP32 package that make such a memory, mklittlefs and mkspiffs, bring the
// files from the folder into the flash and back.
//
// Both sides change: the sketch writes into the flash, and a person or the other mode changes the folder. So there is a note of what both
// sides had the last time, and what is different from the note is new. When both sides changed the same file, the sketch wins. The note is only
// right for one part of the flash. With another Partition Scheme the files are at another place, and there the folder wins.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { toDisk, walk } from '../files.mjs';

const noAnswer = kind => `the program mk${kind} of the ESP32 package gave no answer`;
/** good: the program ended without an error. broken: it says that there is no file system, or a damaged one (mklittlefs does not count that as an error).
 *  full: not enough room. When none of them is true, the program itself had a problem, and we know nothing about the files. */
const run = (tool, ...args) => { const [file, ...first] = [tool].flat(); return new Promise(ready => execFile(file, [...first, ...args], { windowsHide: true, timeout: 20000, maxBuffer: 8 << 20 }, (error, text, said) => ready({ good: !error, text, broken: /Corrupted dir pair|mount failed|failed to mount|unable to open directory/i.test(text + said), full: /is full|error\(-10010\)/.test(text + said) }))); };
const parts = path => path.split('/').filter(Boolean), sumOf = data => createHash('sha1').update(data).digest('hex');
const same = (a, b) => a.size === b.size && [...a].every(([path, sum]) => b.get(path) === sum);
/** The helper programs have trouble with other names on Windows: they do not write them in the way of the board. */
const usual = path => parts(path.replaceAll('%', '')).every(p => toDisk(p) === p);

/** The table that says how the flash memory is divided: lines of 32 bytes. */
export function partitions(table) {
  const out = [];
  for (let at = 0; at + 32 <= table.length && table.readUInt16LE(at) === 0x50aa; at += 32) out.push({ type: table[at + 2], kind: table[at + 3], offset: table.readUInt32LE(at + 4), size: table.readUInt32LE(at + 8), name: table.toString('latin1', at + 12, at + 28).replace(/\0.*$/, '') });
  return out;
}
/** Which files the sketch has written or deleted. All three are lists of path → checksum. */
export const written = (note, folder, flash) => [...new Set([...note.keys(), ...flash.keys()])].filter(path => flash.get(path) !== folder.get(path) && flash.get(path) !== note.get(path));

export class FlashFiles {
  /** flash: the file with the flash memory. fresh: our firmware goes into it now. place: the folder of the board. use: { kind: 'littlefs' or 'spiffs', tool }. hint: says something to the person at the page */
  constructor({ flash, firmware, fresh = false, place, use, hint, windows = process.platform === 'win32' }) { Object.assign(this, { flash, firmware, fresh, place, use, hint, windows, folder: join(place, use.kind), list: join(place, `real-${use.kind}.txt`), work: join(place, 'real'), waiting: null, busy: false }); }
  /** From here on, the flash and the folder stay as they are. */
  give(text) { this.part = null; this.hint(text); return []; }
  /** The part of the flash memory that has the files. An upload through the port can bring another table. Then the files are at another place, and nobody here touches them. */
  async find() {
    const table = await readFile(`${this.firmware}.partitions.bin`), there = this.fresh ? null : await this.piece(0x8000, table.length);
    this.part = (!there || there.equals(table)) && partitions(table).find(p => p.type === 1 && (p.name === 'spiffs' || p.kind === 0x83)) || null;
    return !!this.part;
  }
  async piece(offset, size) { const file = await open(this.flash).catch(() => null); if (!file) return null; try { const b = Buffer.alloc(size); return (await file.read(b, 0, size, offset)).bytesRead < size ? null : b; } finally { await file.close(); } }
  at(path) { return join(this.folder, ...parts(path).map(toDisk)); }

  /** What is in the folder: path → checksum. A file that nobody can read now is an error. It is not the same as a file that somebody has deleted. */
  async look() { const out = new Map(); for (const { path } of await walk(this.folder, '', true)) try { out.set(path, sumOf(await readFile(this.at(path)))); } catch (e) { if (e.code !== 'ENOENT') throw e; } return out; }
  /** What both sides had the last time. null: it was another part of the flash, so what is in this one is old. */
  async note() { try { const { part, files } = JSON.parse(await readFile(this.list, 'utf8')); return part === this.where() ? new Map(Object.entries(files)) : null; } catch { return new Map(); } }
  where() { return `${this.part.offset} ${this.part.size}`; }
  asNote(files) { return JSON.stringify({ part: this.where(), files: Object.fromEntries(files) }); }
  async remember(files) { await writeFile(`${this.list}.new`, this.asNote(files)); await rename(`${this.list}.new`, this.list); }
  /** The bytes of our part. The chip can write in this moment, so they are only right when they are the same two times. */
  async bytes() {
    const { offset, size } = this.part, file = await open(this.flash).catch(() => null), read = async () => { const b = Buffer.alloc(size); return (await file.read(b, 0, size, offset)).bytesRead < size ? null : b; };
    if (!file) return null;
    try { let now = await read(), before = null; for (let n = 0; now && n < 10 && !before?.equals(now); n++) { before = now; now = await read(); } return now; } finally { await file.close(); }
  }
  /** What is in the flash: path → bytes. null: the sketch has no files yet. "damaged": some of them can be missing. "odd": the name of a file
   *  that this computer cannot copy, and then nothing is copied. The sketch can rename it, so it is worth looking again. */
  async unpack() {
    const bytes = await this.bytes(), image = join(this.work, 'now.bin'), to = join(this.work, 'out'), out = new Map(), stop = () => { throw new Error(noAnswer(this.use.kind)); };
    if (!bytes || (this.use.kind === 'littlefs' && ![0, 4096].some(at => bytes.toString('latin1', at + 8, at + 16) === 'littlefs'))) return null;
    await rm(to, { recursive: true, force: true });
    await mkdir(to, { recursive: true });
    await writeFile(image, bytes);
    const about = ['-b', '4096', '-p', '256', '-s', String(this.part.size), image], list = await run(this.use.tool, '-l', ...about), names = [...list.text.matchAll(/^\d+\t(\/[^\t\r\n]+)/gm)].map(m => m[1]);
    if (!list.good && list.broken) return bytes.every(b => b === 0xff) ? null : Object.assign(out, { damaged: true });
    if (!list.good) stop();
    let odd = names.find(n => n.includes('\ufffd') || (this.windows && !usual(n))), damaged = list.broken;   // a sketch can cut a name in the middle of a letter
    if (!odd) { const all = await run(this.use.tool, '-u', to.replaceAll(sep, '/'), ...about); damaged ||= all.broken; if (!all.good) stop(); }   // a folder without any "/" gets "./" in front, also D:\folder
    for (const n of odd ? [] : names) try { out.set(n, await readFile(join(to, ...parts(n)))); } catch { if (!damaged) odd = n; }
    if (odd) this.hint(`The board has a file with the name "${odd}", and this computer cannot copy such a name. As long as it is there, the tab Files does not show what the sketch writes, and the board does not get new files from there. Use only the letters a to z, numbers, - and _ for the names of files.`);
    return Object.assign(out, { damaged, odd });
  }
  /** The folder gets what the sketch has written. Returns false when it does not have all of it. */
  async bring(flash) {
    const note = await this.note() || new Map(), folder = await this.look(), now = new Map([...flash].map(([path, data]) => [path, sumOf(data)])), fresh = join(this.work, 'fresh');
    let good = true;
    for (const path of written(note, folder, now)) try {
      if (!flash.has(path)) { if (!flash.damaged) await rm(this.at(path), { force: true }); continue; }
      await mkdir(dirname(this.at(path)), { recursive: true });
      await writeFile(fresh, flash.get(path)); await rename(fresh, this.at(path));   // so nobody finds half of a file
    } catch { good = false; if (note.has(path)) now.set(path, note.get(path)); else now.delete(path); }   // another program uses it now: the next time it is still new
    await mkdir(this.folder, { recursive: true });
    await this.remember(now);
    return good;
  }

  /** Before the start. When somebody changed the folder since the last time, the flash gets everything from the folder. Returns what core.mjs
   *  must write into the flash, and the note that is right after that. Not before: Stop can come at any time. */
  async before() {
    if (!await this.find()) return [];
    if (!(await run(this.use.tool, '--version')).good) return this.give(`The sketch can use its files, but the tab Files cannot show them: the program mk${this.use.kind} of the ESP32 package does not run on this computer.${this.use.kind === 'spiffs' ? ' With LittleFS it works.' : ''}`);   // for ARM Linux there is only a mkspiffs for 32 bits
    const from = join(this.work, 'in'), image = join(this.work, 'files.bin');
    await rm(this.work, { recursive: true, force: true });
    await mkdir(from, { recursive: true });
    const known = await this.note(), flash = known && await this.unpack();
    if (flash && (flash.odd || !await this.bring(flash))) return [];
    const folder = await this.look(), there = new Map(), left = [], result = () => [{ offset: this.part.offset, file: image, note: { file: this.list, text: this.asNote(there) } }];
    if (flash && !flash.damaged ? same(folder, await this.note()) : known && !folder.size) return [];
    if (flash?.damaged && folder.size) this.hint('The board could not read its files any more. It gets them again from the tab Files.');
    if (!folder.size) { await writeFile(image, Buffer.alloc(this.part.size, 0xff)); return result(); }   // no files, as on a new board
    for (const [path, sum] of folder) {
      const to = join(from, ...parts(path));
      if (this.use.kind === 'spiffs' && Buffer.byteLength(path) > 31) { this.hint(`SPIFFS: the name "${path}" is longer than 31 characters. The board does not get this file.`); continue; }
      if (this.windows && !usual(path)) { left.push(path); continue; }
      try { await mkdir(dirname(to), { recursive: true }); await writeFile(to, await readFile(this.at(path))); there.set(path, sum); } catch { left.push(path); }
    }
    if (left.length) this.hint(`The board does not get ${left.length > 1 ? `${left.length} files` : 'the file'} "${left[0]}"${left.length > 1 ? ' and others' : ''}, because this computer cannot copy the name. Use only the letters a to z, numbers, - and _ for the names of files.`);
    const packed = await run(this.use.tool, '-c', from, '-a', '-b', '4096', '-p', '256', '-s', String(this.part.size), image);
    if (!packed.good && !packed.full) throw new Error(noAnswer(this.use.kind));
    if (!packed.good) return this.give(`The files in the tab Files do not fit into the flash memory: it has ${Math.round(this.part.size / 1024)} KB for them. The sketch runs without them.`);   // they stay in their folder
    return result();
  }
  /** After the end, in the program of the server: the folder gets what the sketch has written in its last moment. From here on, only a person changes it. */
  async after() {
    const age = file => stat(file).then(s => s.mtimeMs, () => 0);
    if (await age(this.flash) < await age(this.list) || !await this.find() || !await this.note()) return;
    const flash = await this.unpack();
    if (flash && !flash.damaged && !flash.odd) await this.bring(flash);
  }
  /** The sketch wrote into the flash. A moment later the page can show the files. */
  changed(from, to) { if (this.part && from < this.part.offset + this.part.size && to > this.part.offset) this.soon(); }
  soon(wait = 150) {
    const at = Date.now() + wait;
    if (this.waiting && this.next <= at) return;
    clearTimeout(this.waiting);
    this.next = at; this.waiting = setTimeout(() => { this.waiting = null; this.sync(); }, wait);
  }
  async sync() {
    if (this.busy) return this.soon();
    if (!this.part) return;
    this.busy = true;
    let good = false;
    try { const flash = await this.unpack(); good = !flash || (!flash.damaged && !flash.odd && await this.bring(flash)); } catch { /* the folder was erased in this moment, or another program uses a file */ } finally { this.busy = false; }
    this.pause = good ? 1000 : Math.min(2 * (this.pause || 1000), 60000);
    if (!good) this.soon(this.pause);
  }
}
