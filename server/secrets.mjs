// Keys live in secrets/arduino_secrets.h, or in secrets/<project>.h for a second board.
// They go into the compiler and nowhere else: every text for the page is masked first.
import { existsSync } from 'node:fs';
import { chmod, copyFile, mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { home, root } from './build.mjs';

const folder = join(home, 'secrets');
export async function prepareSecrets() {
  await mkdir(folder, { recursive: true });
  const file = join(folder, 'arduino_secrets.h');
  if (!existsSync(file)) { await copyFile(join(root, 'secrets.example.h'), file); await chmod(file, 0o600); }
}
const keysIn = text => [...text.matchAll(/^\s*#define\s+(\w+)\s+"((?:[^"\\]|\\.)*)"/gm)].map(m => ({ name: m[1], value: m[2] }));
/** The keys of a project. all: also hide the keys of all other projects, for AI agents. */
export async function loadSecrets(project, all = false) {
  const own = join(folder, `${String(project).replace(/[^\w-]/g, '')}.h`), file = existsSync(own) ? own : join(folder, 'arduino_secrets.h');
  const text = await readFile(file, 'utf8').catch(() => ''), found = keysIn(text);
  const others = all ? (await Promise.all((await readdir(folder).catch(() => [])).filter(f => f.endsWith('.h')).map(f => readFile(join(folder, f), 'utf8').catch(() => '')))).flatMap(keysIn) : [];
  const example = await readFile(join(root, 'secrets.example.h'), 'utf8').catch(() => '');
  // The start values of the example file are not secret. Hiding them would only confuse. A key with \" or \\ in it looks different in the sketch, so both forms are hidden.
  const hidden = [...found, ...others].filter(s => s.value.length >= 4 && !example.includes(`"${s.value}"`)).flatMap(s => [s.value, s.value.replace(/\\(.)/g, '$1')]).filter((v, i, a) => a.indexOf(v) === i).sort((a, b) => b.length - a.length);
  const bytes = hidden.map(v => Buffer.from(v));
  /** For files, and for web pages that the sketch makes: stars in place of the key. The length stays the same. */
  const cover = data => { for (const key of bytes) for (let at = data.indexOf(key); at >= 0; at = data.indexOf(key, at)) data.fill('*', at, at + key.length); return data; };
  return {
    cover,
    /** The same for a stream. The end of a piece can be the start of a key, so it waits a moment for the next piece. */
    coverStream() {
      let held = Buffer.alloc(0), timer;
      return new Transform({
        transform(piece, _, done) {
          clearTimeout(timer);
          const all = cover(Buffer.concat([held, piece]));
          let open = 0;
          for (const key of bytes) for (let n = Math.min(key.length - 1, all.length); n > open; n--) if (all.subarray(-n).equals(key.subarray(0, n))) { open = n; break; }
          held = all.subarray(all.length - open);
          if (open) timer = setTimeout(() => { this.push(held); held = Buffer.alloc(0); }, 30);
          if (all.length > open) this.push(all.subarray(0, all.length - open));
          done();
        },
        flush(done) { clearTimeout(timer); if (held.length) this.push(held); done(); }
      });
    },
    text, file: file.slice(home.length + 1),
    mask: s => hidden.reduce((t, v) => t.split(v).join('••••••••'), String(s)),
    /** How many letters at the end of the text could be the beginning of a key. */
    openEnd: s => { for (let n = Math.min(s.length, (hidden[0] || '').length); n > 0; n--) if (hidden.some(v => v.length > n && v.startsWith(s.slice(-n)))) return n; return 0; },
    page: `// Your keys are in the file ${file.slice(home.length + 1)}\n// Change them there. This page shows only dots.\n\n${found.map(s => `#define ${s.name.padEnd(22)} "${hidden.includes(s.value) ? '••••••••' : s.value}"`).join('\n')}\n`,
    ready: found.some(s => /DEVICE_KEY/.test(s.name) && hidden.includes(s.value))
  };
}
