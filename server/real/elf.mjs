// The compiler writes the names and addresses of all functions and variables into the .elf file. This finds some of them.
import { readFile } from 'node:fs/promises';

/** Returns { name: { at, size } } for the wanted names. A name that is not there is missing in the answer too. */
export async function symbols(file, wanted) {
  const b = await readFile(file), found = {}, names = new Set(wanted);
  if (b.readUInt32BE(0) !== 0x7f454c46 || b[4] !== 1) throw new Error('This is not a firmware file.');
  const table = b.readUInt32LE(32), size = b.readUInt16LE(46), section = i => { const at = table + i * size; return { type: b.readUInt32LE(at + 4), offset: b.readUInt32LE(at + 16), length: b.readUInt32LE(at + 20), link: b.readUInt32LE(at + 24) }; };
  const list = Array.from({ length: b.readUInt16LE(48) }, (_, i) => section(i)).find(s => s.type === 2);
  if (!list) return found;
  const text = section(list.link).offset;
  for (let at = list.offset; at < list.offset + list.length; at += 16) {
    if (!b.readUInt16LE(at + 14)) continue;   // only used here, not defined
    const from = text + b.readUInt32LE(at), name = b.toString('latin1', from, b.indexOf(0, from));
    if (names.has(name)) found[name] = { at: b.readUInt32LE(at + 4), size: b.readUInt32LE(at + 8) };
  }
  return found;
}
