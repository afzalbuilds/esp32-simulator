// Reads and writes ZIP files. Only what this program needs: names, folders, and files that are packed with "deflate" or not at all.
import { crc32, deflateRawSync, inflateRawSync } from 'node:zlib';

/** Returns [{ name, data() }]. The names use "/". Links and names that point out of the folder are refused. */
export function readZip(zip, { most = 20000, size = 400e6 } = {}) {
  let end = zip.length - 22;
  while (end >= 0 && end > zip.length - 65558 && zip.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0 || zip.readUInt32LE(end) !== 0x06054b50) throw new Error('This is not a ZIP file.');
  const count = zip.readUInt16LE(end + 10), out = [];
  let at = zip.readUInt32LE(end + 16), all = 0;
  if (count > most) throw new Error('This ZIP file has too many files.');
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) throw new Error('This ZIP file is damaged.');
    const method = zip.readUInt16LE(at + 10), sum = zip.readUInt32LE(at + 16), packed = zip.readUInt32LE(at + 20), real = zip.readUInt32LE(at + 24), long = zip.readUInt16LE(at + 28);
    const name = zip.toString('utf8', at + 46, at + 46 + long).replaceAll('\\', '/'), kind = zip.readUInt32LE(at + 38) >>> 28, local = zip.readUInt32LE(at + 42);
    at += 46 + long + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    if (name.endsWith('/') || kind === 10) continue;   // a folder, or a link
    if (name.startsWith('/') || /^[A-Za-z]:|\0/.test(name) || name.split('/').includes('..')) throw new Error('This ZIP file has a file name that is not allowed.');
    if (method !== 0 && method !== 8) throw new Error('This ZIP file is packed in a way that is not supported.');
    all += real;
    if (all > size) throw new Error('The files in this ZIP file are too big.');
    out.push({ name, data() {
      const from = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28), raw = zip.subarray(from, from + packed);
      const data = method ? inflateRawSync(raw, { maxOutputLength: Math.max(1, real) }) : Buffer.from(raw);
      if (data.length !== real || crc32(data) !== sum) throw new Error('This ZIP file is damaged.');
      return data;
    } });
  }
  return out;
}

/** files: { name: text or Buffer } */
export function writeZip(files) {
  const parts = [], list = [];
  let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(content), raw = deflateRawSync(data), n = Buffer.from(name), head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0); head.writeUInt16LE(0x0800, 2); head.writeUInt16LE(8, 4); head.writeUInt16LE(0, 6); head.writeUInt16LE(0x5C21, 8);   // names are UTF-8; the date is always the same
    head.writeUInt32LE(crc32(data), 10); head.writeUInt32LE(raw.length, 14); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(n.length, 22);
    parts.push(Buffer.from('PK\x03\x04'), head, n, raw);
    const tail = Buffer.alloc(14); tail.writeUInt32LE(at, 10);
    list.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), head, tail, n);
    at += 30 + n.length + raw.length;
  }
  const table = Buffer.concat(list), end = Buffer.alloc(22), count = Object.keys(files).length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(count, 8); end.writeUInt16LE(count, 10); end.writeUInt32LE(table.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, table, end]);
}
