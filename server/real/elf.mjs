// The compiler writes the names and addresses of all functions and variables into the .elf file. This finds some of them.
import { readFile } from 'node:fs/promises';

const sections = b => {
  const table = b.readUInt32LE(32), size = b.readUInt16LE(46);
  return Array.from({ length: b.readUInt16LE(48) }, (_, i) => { const at = table + i * size; return { type: b.readUInt32LE(at + 4), offset: b.readUInt32LE(at + 16), length: b.readUInt32LE(at + 20), link: b.readUInt32LE(at + 24) }; });
};
/** All names: { name, at, size, code } */
function* entries(b) {
  const all = sections(b), list = all.find(s => s.type === 2);
  if (!list) return;
  const text = all[list.link].offset;
  for (let at = list.offset; at < list.offset + list.length; at += 16) {
    if (!b.readUInt16LE(at + 14)) continue;   // only used here, not defined
    const from = text + b.readUInt32LE(at);
    yield { from, at: b.readUInt32LE(at + 4), size: b.readUInt32LE(at + 8), code: (b[at + 12] & 15) === 2 };
  }
}
const read = async file => {
  const b = await readFile(file);
  if (b.readUInt32BE(0) !== 0x7f454c46 || b[4] !== 1) throw new Error('This is not a firmware file.');
  return b;
};

/** Returns { name: { at, size } } for the wanted names. A name that is not there is missing in the answer too. */
export async function symbols(file, wanted) {
  const b = await read(file), found = {}, names = new Set(wanted);
  for (const { from, at, size } of entries(b)) { const name = b.toString('latin1', from, b.indexOf(0, from)); if (names.has(name)) found[name] = { at, size }; }
  return found;
}

/** What one instruction of a RISC-V chip does with the stack: { bytes, move, keep }. move: the stack pointer goes up or down so far. keep: here goes the address to return to. */
function stackWork(b, at) {
  const h = b.readUInt16LE(at), w = h | b.readUInt16LE(at + 2) << 16, bit = (from, to) => (h >> from & 1) << to;
  if ((h & 3) === 3) {
    if ((w & 0xfffff) === 0x10113) return { bytes: 4, move: w >> 20 };                                    // addi sp,sp,n
    if ((w & 0x01fff07f) === 0x00112023) return { bytes: 4, keep: (w >> 25) * 32 + (w >> 7 & 31) };        // sw ra,n(sp)
    return { bytes: 4 };
  }
  if ((h & 0xef83) === 0x0101) return { bytes: 2, move: (h & 0x7c) / 4 - bit(12, 5) };                     // c.addi sp,n
  if ((h & 0xef83) === 0x6101) return { bytes: 2, move: bit(6, 4) + bit(2, 5) + bit(5, 6) + bit(3, 7) + bit(4, 8) - bit(12, 9) };   // c.addi16sp n
  if ((h & 0xe07f) === 0xc006) return { bytes: 2, keep: (h >> 9 & 15) * 4 + (h >> 7 & 3) * 64 };           // c.swsp ra,n
  return { bytes: 2 };
}
/**
 * Who called whom, on a RISC-V chip: its crash text has the registers and a piece of the stack, but no list of calls. The first lines of each
 * function say how much of the stack it takes and where it keeps the address to return to. word(address): a word of the stack, or undefined.
 * files: the firmware, and the ROM of the chip. The ESP32-C6, for example, has snprintf() in its ROM.
 * Returns places in the code, the place of the crash first. The list ends where something is not clear.
 */
export async function callers(files, { pc, ra, sp, word }) {
  const functions = [];
  for (const b of await Promise.all(files.map(read))) {
    const loads = [];
    for (let i = 0, at = b.readUInt32LE(28); i < b.readUInt16LE(44); i++, at += b.readUInt16LE(42)) if (b.readUInt32LE(at) === 1) loads.push({ offset: b.readUInt32LE(at + 4), at: b.readUInt32LE(at + 8), length: b.readUInt32LE(at + 16) });
    for (const e of entries(b)) if (e.code && e.size) functions.push({ ...e, b, load: loads.find(l => e.at >= l.at && e.at + e.size <= l.at + l.length) });
  }
  const list = [pc];
  for (let first = true; list.length < 40; first = false) {
    const f = functions.find(e => pc >= e.at && pc < e.at + e.size), load = f?.load, b = f?.b;
    let size = 0, kept = -1, over = false;
    // Outside of both is nothing. A call with an empty function pointer goes there, and then the register has the address to return to.
    if (!load && !first) break;
    for (let at = f?.at; load && at < pc;) {
      const { bytes, move = 0, keep } = stackWork(b, load.offset + at - load.at);
      if (move < 0) { if (over) { size = 0; kept = -1; over = false; } size -= move; } else if (move > 0) over = true;
      if (keep !== undefined) kept = keep - size;
      at += bytes;
    }
    const next = kept < 0 && kept !== -1 ? word(sp + size + kept) : first ? ra : undefined;
    if (!next || next === pc) break;
    sp += size;
    pc = next - 1;   // the call is before the address to return to
    list.push(pc);
  }
  return list;
}
