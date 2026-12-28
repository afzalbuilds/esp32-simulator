// Real hardware mode: a memory card is a folder of this computer. The real firmware does not know folders, it reads and writes numbered
// blocks of 512 bytes. So this makes a FAT32 disk from the folder, and brings everything back that the sketch changed.
import { mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fromDisk, toDisk } from '../files.mjs';

const START = 8192, RESERVED = 32, END = 0x0fffffff, EMPTY = Buffer.alloc(512);   // START: the first block of the partition
const badInShort = /[^A-Z0-9!#$%&'()@^_`{}~-]/;

/** Everything in a folder, with the names as the sketch sees them. What this computer cannot read is not on the card, and skip() hears its path. */
function read(folder, skip, path = '') {
  return readdirSync(folder, { withFileTypes: true }).filter(e => (e.isFile() || e.isDirectory()) && fromDisk(e.name).length < 256).flatMap(e => {
    const at = join(folder, e.name), name = fromDisk(e.name), here = `${path}/${name}`;
    try { const item = { name, time: statSync(at).mtime }; return [e.isDirectory() ? { ...item, inside: read(at, skip, here) } : { ...item, data: readFileSync(at) }]; } catch { skip(here); return []; }
  });
}
/** The short name that every file has beside the long one: 8 letters, a dot, 3 letters. */
function shortName(name, used) {
  const dot = name.lastIndexOf('.'), base = dot > 0 ? name.slice(0, dot) : name, end = dot > 0 ? name.slice(dot + 1) : '', pack = (b, e) => b.padEnd(8) + e.padEnd(3);
  if (base.length <= 8 && end.length <= 3 && !badInShort.test(base) && !badInShort.test(end) && base && !used.has(pack(base, end))) { const s = pack(base, end); used.add(s); return { short: s, plain: true }; }
  const letters = s => s.toUpperCase().replace(new RegExp(badInShort, 'g'), '').slice(0, 8) || '_';
  for (let n = 1; ; n++) { const s = pack(`${letters(base).slice(0, 7 - String(n).length)}~${n}`, end ? letters(end).slice(0, 3) : ''); if (!used.has(s)) { used.add(s); return { short: s, plain: false }; } }
}
const sumOf = short => { let sum = 0; for (const c of short) sum = ((sum & 1) << 7) + (sum >> 1) + c & 255; return sum; };
const places = [1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30];   // where the 13 letters of a long name are in its entry

export class Disk {
  constructor(folder, gb, hint = () => {}) {
    this.folder = folder; this.hint = hint; this.again = false; this.hidden = new Set();   // again: something is not in the folder yet. hidden: what this computer cannot read
    this.blocks = new Map(); this.touched = new Set(); this.known = new Map();   // known: path → what the folder of this computer has
    this.size = Math.floor(gb * 1e9 / 524288) * 1024;   // in blocks
    const per = gb > 2 ? 64 : 16, room = this.size - START, fat = Math.ceil((room / per + 2) / 128), dataAt = START + RESERVED + 2 * fat, clusters = Math.floor((this.size - dataAt) / per);
    const table = [0x0ffffff8, END], day = t => Math.max(t.getFullYear() - 1980, 0) << 9 | t.getMonth() + 1 << 5 | t.getDate(), clock = t => t.getHours() << 11 | t.getMinutes() << 5 | t.getSeconds() >> 1;
    /** The next free place for so many bytes: the number of the first cluster. */
    const take = bytes => { const first = table.length, n = Math.ceil(bytes / (512 * per)); for (let i = 1; i <= n; i++) table.push(i < n ? first + i : END); return n ? first : 0; };
    const fill = (first, data) => { for (let at = 0; at < data.length; at += 512) { const b = Buffer.alloc(512); data.copy(b, 0, at, at + 512); this.blocks.set(dataAt + (first - 2) * per + at / 512, b); } };
    // First everything gets its place. Then the lists are written: a folder names the places of what is inside, and of the folder around it.
    const arrange = (dir, slots) => {
      const used = new Set();
      for (const i of dir.inside) { Object.assign(i, shortName(i.name, used)); i.parts = i.plain ? 0 : Math.ceil(i.name.length / 13); slots += 1 + i.parts; }
      dir.first = take(Math.max(slots, 1) * 32);
      for (const i of dir.inside) if (i.inside) arrange(i, 2); else i.first = take(i.data.length);
    };
    const entry = (short, kind, first, size, time) => {
      const b = Buffer.alloc(32);
      b.write(short, 'latin1'); b[11] = kind;
      for (const [at, v] of [[14, clock(time)], [16, day(time)], [18, day(time)], [20, first >>> 16], [22, clock(time)], [24, day(time)], [26, first & 0xffff]]) b.writeUInt16LE(v, at);
      b.writeUInt32LE(size, 28);
      return b;
    };
    const write = (dir, path, above) => {
      const out = path ? [entry('.          ', 0x10, dir.first, 0, dir.time), entry('..         ', 0x10, above, 0, dir.time)] : [];
      for (const i of dir.inside) {
        const text = Buffer.from(i.name, 'utf16le'), letters = text.length / 2, at = `${path}/${i.name}`;
        for (let n = i.parts; n > 0; n--) {   // the long name comes in pieces, the last piece first
          const b = Buffer.alloc(32); b[0] = n | (n === i.parts ? 0x40 : 0); b[11] = 15; b[13] = sumOf(Buffer.from(i.short, 'latin1'));
          places.forEach((to, k) => { k += (n - 1) * 13; b.writeUInt16LE(k < letters ? text.readUInt16LE(2 * k) : k === letters ? 0 : 0xffff, to); });
          out.push(b);
        }
        out.push(entry(i.short, i.inside ? 0x10 : 0x20, i.first, i.inside ? 0 : i.data.length, i.time));
        if (i.inside) { this.known.set(at, { folder: true }); write(i, at, path ? dir.first : 0); } else { this.known.set(at, { first: i.first, size: i.data.length }); fill(i.first, i.data); }
      }
      fill(dir.first, Buffer.concat(out));
    };
    let inside = [];
    const skip = path => { this.hidden.add(path); hint(`The computer cannot read "${path || folder}", so it is not on the memory card. Does another program use it?`); };
    try { inside = read(folder, skip); } catch (e) { if (e.code !== 'ENOENT') skip(''); }   // without a folder it is an empty card
    const root = { inside, time: new Date() };
    arrange(root, 0); write(root, '', 0);
    const map = Buffer.alloc(Math.ceil(table.length / 128) * 512);
    table.forEach((v, i) => map.writeUInt32LE(v, i * 4));
    for (let at = 0; at < map.length; at += 512) for (const copy of [0, fat]) this.blocks.set(START + RESERVED + copy + at / 512, Buffer.from(map.subarray(at, at + 512)));
    // The first block of the disk names the partition. The first block of the partition says how it is arranged, the next one how much is free.
    const boot = Buffer.alloc(512), info = Buffer.alloc(512), first = Buffer.alloc(512), put = (b, at, bytes, v) => bytes === 4 ? b.writeUInt32LE(v, at) : bytes === 2 ? b.writeUInt16LE(v, at) : b.writeUInt8(v, at);
    boot.write('\xeb\x58\x90SIMCARD ', 'latin1'); boot.write('NO NAME    FAT32   ', 71, 'latin1');
    for (const f of [[11, 2, 512], [13, 1, per], [14, 2, RESERVED], [16, 1, 2], [21, 1, 0xf8], [24, 2, 63], [26, 2, 255], [28, 4, START], [32, 4, room], [36, 4, fat], [44, 4, 2], [48, 2, 1], [50, 2, 6], [64, 1, 0x80], [66, 1, 0x29], [67, 4, 1], [510, 2, 0xaa55]]) put(boot, ...f);
    for (const f of [[0, 4, 0x41615252], [484, 4, 0x61417272], [488, 4, clusters - (table.length - 2)], [492, 4, table.length], [510, 2, 0xaa55]]) put(info, ...f);
    first.fill(0xff, 446 + 1, 446 + 8);
    for (const f of [[446 + 4, 1, 0x0c], [446 + 8, 4, START], [446 + 12, 4, room], [510, 2, 0xaa55]]) put(first, ...f);
    for (const [n, b] of [[0, first], [START, boot], [START + 1, info], [START + 6, boot], [START + 7, info]]) this.blocks.set(n, b);
  }
  read(n) { return this.blocks.get(n) || EMPTY; }
  write(n, data) { this.blocks.set(n, Buffer.from(data)); this.touched.add(n); }

  /** Reads the disk as every computer does it, and writes what is new into the folder. Files that somebody else put into the folder stay.
   *  Returns false when this computer could not write everything. Then the next try can do it. */
  save() {
    let half = false;   // a folder that the sketch is just changing
    const touched = this.touched, now = new Map(), later = () => { for (const n of touched) this.touched.add(n); };   // the sketch is still writing: look again next time
    if (!touched.size && !this.again) return true;
    this.touched = new Set();
    const mbr = this.read(0), type = mbr[446 + 4], start = mbr[0] !== 0xeb && mbr[0] !== 0xe9 && [1, 4, 6, 11, 12, 14].includes(type) ? mbr.readUInt32LE(446 + 8) : 0, boot = this.read(start);
    if (boot.readUInt16LE(510) !== 0xaa55 || boot.readUInt16LE(11) !== 512 || !boot[13]) return later(), true;
    const per = boot[13], fatAt = start + boot.readUInt16LE(14), size = boot.readUInt16LE(22) || boot.readUInt32LE(36), roots = boot.readUInt16LE(17), rootAt = fatAt + boot[16] * size, dataAt = rootAt + Math.ceil(roots * 32 / 512), clusters = Math.floor(((boot.readUInt16LE(19) || boot.readUInt32LE(32)) - (dataAt - start)) / per), wide = !boot.readUInt16LE(22);
    if (!wide && clusters < 4085) return true;   // FAT12: too small for a card
    const after = c => wide ? this.read(fatAt + (c >>> 7)).readUInt32LE((c & 127) * 4) & END : this.read(fatAt + (c >>> 8)).readUInt16LE((c & 255) * 2), last = wide ? 0x0ffffff8 : 0xfff8;
    const chain = first => { const out = []; for (let c = first; c < last; c = after(c)) { if (c < 2 || c >= clusters + 2 || out.length > clusters) return null; out.push(c); } return out; };   // null: not finished yet
    const blocksOf = list => list.flatMap(c => Array.from({ length: per }, (_, i) => dataAt + (c - 2) * per + i));
    const walk = (blocks, path, deep) => {
      let long = [], sum = -1;
      for (const n of blocks) for (let b = this.read(n), at = 0; at < 512; at += 32) {
        if (!b[at]) return;
        const e = b.subarray(at, at + 32);
        if (e[0] === 0xe5) { long = []; continue; }
        if (e[11] === 15) { if (e[0] & 0x40) long = []; long[(e[0] & 31) - 1] = places.map(p => e.readUInt16LE(p)); sum = e[13]; continue; }
        const letters = long.flat(), end = letters.indexOf(0), matches = letters.length && sum === sumOf(e.subarray(0, 11));
        long = [];
        if (e[11] & 8) continue;
        const part = (from, to, low) => { const s = e.toString('latin1', from, to).trimEnd(); return low ? s.toLowerCase() : s; }, tail = part(8, 11, e[12] & 16);
        const name = matches ? String.fromCharCode(...letters.slice(0, end < 0 ? letters.length : end)) : part(0, 8, e[12] & 8) + (tail && `.${tail}`);
        if (name === '.' || name === '..' || /[/\\]/.test(name)) continue;
        const at_ = `${path}/${name}`, first = (wide ? e.readUInt16LE(20) << 16 >>> 0 : 0) + e.readUInt16LE(26), list = first ? chain(first) : [];
        if (e[11] & 16) { now.set(at_, { folder: true }); if (!list) half = true; else if (deep < 16) walk(blocksOf(list), at_, deep + 1); }
        else now.set(at_, { first, size: e.readUInt32LE(28), list });
      }
    };
    if (wide) { const root = chain(boot.readUInt32LE(44)); if (!root) return later(), true; walk(blocksOf(root), '', 0); } else walk(Array.from({ length: dataAt - rootAt }, (_, i) => rootAt + i), '', 0);
    if (half) return later(), true;
    /** Its place on this computer. A file that the computer cannot read is still there, so nothing may take its name. */
    const place = path => {
      const h = [...this.hidden].find(h => `${path}/`.toLowerCase().startsWith(`${h}/`.toLowerCase()));   // a card does not see a difference between big and small letters
      if (h !== undefined) { this.hint(`The computer cannot read "${h}" in the folder of the memory card. What the sketch writes with this name is in "${h}.card".`); path = `${h}.card${path.slice(h.length)}`; }
      return join(this.folder, ...path.split('/').filter(Boolean).map(toDisk));
    };
    const attempt = (path, work) => { try { work(); return true; } catch (e) { this.again = true; this.hint(`The computer cannot write "${path}" of the memory card: ${e.code === 'ENOSPC' ? 'the disk is full' : 'another program uses the file, or the folder is protected'}. The simulator tries it again.`); return false; } };
    /** Deletes what is not on the card any more, first what is inside of a folder. A folder stays when somebody else has put a file into it. */
    const clear = paths => {
      const twins = new Map([...now.keys()].map(p => [p.toLowerCase(), p])), about = path => { try { const s = statSync(place(path), { bigint: true }); return `${s.dev} ${s.ino}`; } catch { return ''; } };
      for (const path of paths.sort((a, b) => b.split('/').length - a.split('/').length)) {
        const twin = twins.get(path.toLowerCase()), { folder } = this.known.get(path);
        if (twin && twin !== path && about(twin) && about(twin) === about(path)) this.known.delete(path);   // only big and small letters are different, and for this computer that is the same file
        else if (!folder || ![...this.known.keys()].some(p => p.startsWith(`${path}/`))) attempt(path, () => {
          if (folder) try { rmdirSync(place(path)); } catch (e) { if (!['ENOENT', 'ENOTEMPTY', 'EEXIST', 'ENOTDIR'].includes(e.code)) throw e; } else rmSync(place(path), { force: true });
          this.known.delete(path);
        });
      }
    };
    this.again = false;
    const changed = [...this.known].filter(([path, old]) => now.has(path) && now.get(path).folder !== old.folder).map(([path]) => path);   // a folder instead of a file, or the other way round
    clear([...this.known.keys()].filter(path => changed.some(c => path === c || path.startsWith(`${c}/`))));
    for (const [path, item] of now) {
      const old = this.known.get(path);
      if (item.folder) { if (!old) attempt(path, () => { mkdirSync(place(path), { recursive: true }); this.known.set(path, { folder: true }); }); continue; }
      if (!item.list || item.list.length * per * 512 < item.size) { later(); continue; }
      const blocks = blocksOf(item.list).slice(0, Math.ceil(item.size / 512));
      if (old && old.first === item.first && old.size === item.size && !blocks.some(n => touched.has(n))) continue;
      if (!attempt(path, () => {
        const fresh = `${this.folder}.new`;   // so nobody finds half of a file
        mkdirSync(dirname(place(path)), { recursive: true });
        try { writeFileSync(fresh, Buffer.concat(blocks.map(n => this.read(n))).subarray(0, item.size)); renameSync(fresh, place(path)); } catch (e) { rmSync(fresh, { force: true }); throw e; }
        this.known.set(path, { first: item.first, size: item.size });
      })) for (const n of blocks) this.touched.add(n);
    }
    // At the end, when everything else is safe: the old file can be the only one with this text, because the sketch has given it another name.
    if (!this.again) clear([...this.known.keys()].filter(path => !now.has(path)));
    return !this.again;
  }
}
