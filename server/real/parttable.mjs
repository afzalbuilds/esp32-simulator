// Makes the partition table, the list of the areas in the flash memory, from a CSV file. The format is explained here:
// https://docs.espressif.com/projects/esp-idf/en/stable/esp32/api-guides/partition-tables.html
// The official package calls a Python program for that. With this one, real hardware mode needs no Python, for example in the Docker image.
//   node parttable.mjs partitions.csv partitions.bin
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const types = { app: 0, data: 1, bootloader: 2, partition_table: 3 };
const subtypes = {
  0: { factory: 0, test: 0x20, tee_0: 0x30, tee_1: 0x31, ...Object.fromEntries(Array.from({ length: 16 }, (_, i) => [`ota_${i}`, 0x10 + i])) },
  1: { ota: 0, phy: 1, nvs: 2, coredump: 3, nvs_keys: 4, efuse: 5, undefined: 6, esphttpd: 0x80, fat: 0x81, spiffs: 0x82, littlefs: 0x83, tee_ota: 0x90 },
  2: { primary: 0, ota: 1, recovery: 2 }, 3: { primary: 0, ota: 1 }
};
const flags = { encrypted: 1, readonly: 2 }, first = 0x9000, full = 0xC00;   // the table is at 0x8000, and the first area can start after it

/** 4096, 0x1000, 4K and 1M */
function number(text) {
  const [, digits, unit] = /^(0x[\da-f]+|\d+)([km]?)$/i.exec(text) || [];
  if (!digits) throw new Error(`"${text}" is not a number`);
  return Number(digits) * ({ k: 1024, m: 1024 * 1024 }[unit.toLowerCase()] || 1);
}
const word = (list, text, what) => { const t = text.toLowerCase(); if (Object.hasOwn(list || {}, t)) return list[t]; try { return number(t); } catch { throw new Error(`the ${what} "${text}" is not known`); } };

export function table(csv) {
  const rows = [];
  let end = first;
  for (const [i, line] of csv.split(/\r?\n/).entries()) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const [name, type_, subtype_, offset, size, more = ''] = line.replace(/#.*/, '').split(',').map(s => s.trim());
    try {
      if (!size) throw new Error('the size is missing');
      const type = word(types, type_, 'type'), subtype = subtype_ || type === 0 ? word(subtypes[type], subtype_, 'subtype') : type === 1 ? subtypes[1].undefined : 0, step = type === 0 ? 0x10000 : 0x1000;
      const at = offset ? number(offset) : Math.ceil(end / step) * step, long = number(size);
      if (Buffer.byteLength(name) > 16) throw new Error('a name has at most 16 letters');
      if (at < end) throw new Error('it starts inside of the area before it');
      if (at % step) throw new Error(`the start of an area is a multiple of 0x${step.toString(16)}`);
      const row = Buffer.alloc(32);
      row.writeUInt16LE(0x50AA, 0); row[2] = type; row[3] = subtype; row.writeUInt32LE(at, 4); row.writeUInt32LE(long, 8); row.write(name, 12);
      row.writeUInt32LE(more.split(':').filter(Boolean).reduce((sum, f) => sum | word(flags, f.trim(), 'flag'), 0), 28);
      rows.push(row); end = at + long;
    } catch (e) { throw new Error(`Line ${i + 1} of the partition table: ${e.message}.`); }
  }
  const all = Buffer.concat(rows), sum = Buffer.alloc(32, 0xFF);
  sum[0] = sum[1] = 0xEB; createHash('md5').update(all).digest().copy(sum, 16);
  if (all.length + sum.length > full) throw new Error('The partition table has too many areas.');
  return Buffer.concat([all, sum, Buffer.alloc(full - all.length - sum.length, 0xFF)]);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [from, to] = process.argv.slice(2).filter(a => !a.startsWith('-'));
  try { writeFileSync(to, table(readFileSync(from, 'utf8'))); } catch (e) { console.error(e.message); process.exit(1); }
}
