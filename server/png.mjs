// Pictures of simulated displays for the page, as data: addresses.
import { crc32, deflateSync } from 'node:zlib';

const chunk = (name, data) => { const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(name, 4, 'latin1'); data.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b; };
/** rows: a Buffer with the lines from top to bottom. palette: [[r, g, b] ...] for one bit per point, or null for three bytes per point. */
export function png(width, height, rows, palette = null) {
  const line = palette ? Math.ceil(width / 8) : width * 3, raw = Buffer.alloc((line + 1) * height), head = Buffer.alloc(13);
  for (let y = 0; y < height; y++) rows.copy(raw, y * (line + 1) + 1, y * line, (y + 1) * line);
  head.writeUInt32BE(width, 0); head.writeUInt32BE(height, 4); head[8] = palette ? 1 : 8; head[9] = palette ? 3 : 2;
  const all = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), ...(palette ? [chunk('PLTE', Buffer.from(palette.flat()))] : []), chunk('IDAT', deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))];
  return `data:image/png;base64,${Buffer.concat(all).toString('base64')}`;
}
