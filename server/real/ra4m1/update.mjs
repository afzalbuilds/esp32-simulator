// The file for an update of the Arduino Uno R4 WiFi over Wi-Fi: the library OTAUpdate downloads it. Its name ends with .ota. First come 20 bytes:
//   0 the number of bytes from place 8 on, 4 the CRC-32 of these bytes, 8 a number for the board, 12 eight bytes, and the bit 0x40 in the last one says that the rest is packed
// The rest is the .bin file, packed with LZSS (Haruhiko Okumura, 1989): a bit 1 and a byte, or a bit 0, a place in the last 2048 bytes (11 bits) and a length (4 bits).
// This is our own work, written from the description of the format.
import { crc32 } from 'node:zlib';

export const MAGIC = 0x23411002, HEAD = 20;
const SIZE = 2048, LONGEST = 17, FIRST = SIZE - LONGEST, PACKED = 0x40;   // FIRST: the first byte has this place, and before it are spaces

export function squeeze(data) {
  const out = []; let byte = 0, free = 8;
  const bits = (value, n) => { while (n--) { byte = byte << 1 | value >> n & 1; if (!--free) { out.push(byte); byte = 0; free = 8; } } };
  const last = new Map(), before = new Int32Array(data.length);   // where these two bytes were before, and where before that
  const note = i => { const key = data[i] << 8 | data[i + 1]; before[i] = last.get(key) ?? -1; last.set(key, i); };
  for (let at = 0; at < data.length;) {
    let from = -1, length = 1;
    const most = Math.min(LONGEST, data.length - at);
    if (most > 1) for (let i = last.get(data[at] << 8 | data[at + 1]) ?? -1; i >= 0 && at - i <= FIRST && length < most; i = before[i]) { let n = 2; while (n < most && data[i + n] === data[at + n]) n++; if (n > length) { from = i; length = n; } }
    if (from < 0) { bits(1, 1); bits(data[at], 8); } else { bits(0, 1); bits(from + FIRST & SIZE - 1, 11); bits(length - 2, 4); }
    for (const end = at + length; at < end; at++) if (at + 1 < data.length) note(at);
  }
  if (free < 8) out.push(byte << free);
  return Buffer.from(out);
}
export function unsqueeze(data, most = 1 << 20) {
  const ring = Buffer.alloc(SIZE, ' '), out = Buffer.alloc(most), all = data.length * 8; let at = 0, place = FIRST, size = 0;
  const bits = n => { let v = 0; while (n--) { v = v << 1 | data[at >> 3] >> 7 - (at & 7) & 1; at++; } return v; };
  const put = b => { if (size === most) throw new Error('too big'); out[size++] = ring[place] = b; place = place + 1 & SIZE - 1; };
  while (at < all) {
    if (bits(1)) { if (at + 8 > all) break; put(bits(8)); continue; }
    if (at + 15 > all) break;   // the last byte is filled up with 0
    const from = bits(11), length = bits(4) + 2;
    for (let i = 0; i < length; i++) put(ring[from + i & SIZE - 1]);
  }
  return Buffer.from(out.subarray(0, size));
}

/** Makes the .ota file from the .bin file. */
export function pack(program) {
  const file = Buffer.concat([Buffer.alloc(HEAD), squeeze(program)]);
  file.writeUInt32LE(file.length - 8, 0); file.writeUInt32LE(MAGIC, 8); file[19] = PACKED;
  file.writeUInt32LE(crc32(file.subarray(8)), 4);
  return file;
}
export const isForUs = file => file.length > HEAD && file.readUInt32LE(8) === MAGIC;
/** The .bin file again, or null when the file is not complete. */
export function unpack(file) {
  if (!isForUs(file) || file.readUInt32LE(0) !== file.length - 8 || file.readUInt32LE(4) !== crc32(file.subarray(8))) return null;
  const rest = file.subarray(HEAD);
  try { return file[19] & PACKED ? unsqueeze(rest) : Buffer.from(rest); } catch { return null; }
}
