// A new program over Wi-Fi in the usual way: what the Arduino IDE calls "Export Compiled Binary". In real hardware mode this file is the real
// firmware. In the usual way a sketch is a program for this computer, and nobody may bring a program for this computer from outside. So the file has only
// a number: it stands for a program that this computer has built itself, and that is kept in .cache/programs. A file from another computer does not work.
// The file begins like a real one, with E9 and the number of the chip. The rest is empty, so that a sketch can show how it comes in, piece by piece.
import { createHash } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { cache } from './build.mjs';

// sign: the name of the simulator until version 0.2. It stays, because a file that somebody saved before must still work.
const places = join(cache, 'programs'), sign = 'Tuts ESP32 Simulator', length = 512 * 1024, most = 30;   // most: so many programs stay
const real = join(cache, 'programs-real'), mostReal = 8;   // the same for the Raspberry Pi Pico boards and the Uno R4 WiFi, with the real program
const chips = { esp32: ['ESP32', 0], esp32s3: ['ESP32-S3', 9], esp32c3: ['ESP32-C3', 5], esp32c6: ['ESP32-C6', 13] };   // the numbers that esptool writes at place 12

/** Keeps this program and returns its file. chip: "esp32c3". name: the project. */
export function pack(binary, { chip, name }) {
  const data = readFileSync(binary), id = createHash('sha1').update(data).digest('hex'), folder = join(places, id), file = join(folder, basename(binary)), now = new Date();
  mkdirSync(folder, { recursive: true });
  if (!existsSync(file)) {
    const fresh = `${file}.${process.pid}.new`;   // a second simulator may store the same program at this moment
    copyFileSync(binary, fresh); chmodSync(fresh, 0o755);
    try { renameSync(fresh, file); } catch (e) { rmSync(fresh, { force: true }); if (!existsSync(file)) throw e; }
  }
  writeFileSync(join(folder, 'program.json'), JSON.stringify({ file: basename(binary), chip, name }));
  utimesSync(folder, now, now);
  for (const old of readdirSync(places).map(f => [join(places, f), statSync(join(places, f)).mtimeMs]).sort((a, b) => b[1] - a[1]).slice(most)) try { rmSync(old[0], { recursive: true, force: true }); } catch { /* it runs at the moment */ }
  const image = Buffer.alloc(length, 0);
  image[0] = 0xE9; image[1] = 1; image.writeUInt16LE(chips[chip][1], 12); image.write(`${sign}\0${id}\0`, 32, 'latin1');
  return image;
}

/** A sketch has written a new program. head: the first 128 bytes. size: all bytes. Returns { binary, name }, or { why } for a hint. */
export function take(head, size, chip) {
  const [text, id = ''] = head.subarray(32).toString('latin1').split('\0');
  if (text !== sign) return { why: head[0] === 0xE9 && head.readUInt32LE(32) === 0xABCD5432   // the mark of ESP-IDF
    ? 'This .bin file is a firmware for a real board. It runs only in real hardware mode. For the usual way, open the new sketch here and press …, then Save the program (.bin).'
    : 'This file is not a program for this board. Open the new sketch here and press …, then Save the program (.bin).' };
  const number = head.readUInt16LE(12), made = Object.values(chips).find(c => c[1] === number);
  if (number !== chips[chip][1]) return { why: `This program was made for a board with the chip ${made?.[0] || '?'}, and this board has the ${chips[chip][0]}. A real board refuses it, too.` };
  if (size !== length) return { why: `The new program is not complete: ${size} of ${length} bytes came. A real board refuses it, too.` };
  const folder = /^[0-9a-f]{40}$/.test(id) && join(places, id);
  try { const info = JSON.parse(readFileSync(join(folder, 'program.json'), 'utf8')), binary = join(folder, basename(info.file)); if (existsSync(binary)) return { binary, name: String(info.name) }; } catch { /* it is not here */ }
  return { why: 'This .bin file was made by a simulator on another computer, or long ago. Make it again here: open the new sketch and press …, then Save the program (.bin).' };
}

// ---------- the real programs of the boards with Wi-Fi and a chip of another family ----------
// Such a board gets the real program and writes it into its flash memory itself. But the emulated chip has to know the places of some functions in it,
// for example for the Wi-Fi of a Pico W. They are in the .elf file, and that does not go over Wi-Fi. So the simulator keeps both, and finds them again.
/** Keeps the program of this job, see jobFor() in real/firmware.mjs. Returns the program. */
export function keep(job, chip) {
  const data = readFileSync(`${job.firmware}.bin`), folder = join(real, createHash('sha1').update(data).digest('hex')), now = new Date(), { firmware, ...about } = job;
  mkdirSync(folder, { recursive: true });
  for (const end of ['.bin', '.elf']) { const file = join(folder, `sketch.ino${end}`), fresh = `${file}.${process.pid}.new`; if (existsSync(file)) continue; copyFileSync(`${firmware}${end}`, fresh); renameSync(fresh, file); }
  writeFileSync(join(folder, 'job.json'), JSON.stringify({ chip, size: data.length, job: about }));
  utimesSync(folder, now, now);
  for (const old of kept().slice(mostReal)) try { rmSync(old, { recursive: true, force: true }); } catch { /* somebody reads it at the moment */ }
  return data;
}
const kept = () => { try { return readdirSync(real).map(f => [join(real, f), statSync(join(real, f)).mtimeMs]).sort((a, b) => b[1] - a[1]).map(([f]) => f); } catch { return []; } };
/** Which kept program begins at the start of this memory? Returns its job, or null. */
export function keptIn(memory, chip) {
  let best = null, longest = 0;
  for (const folder of kept()) try {
    const { chip: its, size, job } = JSON.parse(readFileSync(join(folder, 'job.json'), 'utf8'));
    if (its !== chip || size <= longest || size > memory.length || !readFileSync(join(folder, 'sketch.ino.bin')).equals(memory.subarray(0, size))) continue;
    best = { ...job, firmware: join(folder, 'sketch.ino') }; longest = size;
  } catch { /* another simulator deletes it at the moment */ }
  return best;
}
